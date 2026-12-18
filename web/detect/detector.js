import { createTracker } from "../studio/tracker.js?v=2";

export const MAX_FACES = 12;
const MAX_GAP = 1250;
const byPosition = (a, b) => a.x - b.x || a.y - b.y;
const area = box => box.width * box.height;

function intersection(a, b) {
  const width = Math.min(a.width, b.width, (a.width + b.width) / 2 - Math.abs(a.x - b.x));
  const height = Math.min(a.height, b.height, (a.height + b.height) / 2 - Math.abs(a.y - b.y));
  return Math.max(0, width) * Math.max(0, height);
}

// Reject duplicate detections across overlapping crops, including when a
// near-edge detection bounds only a central portion of the same face.
export function distinctFaces(candidates) {
  const kept = [];
  for (const face of candidates) {
    if (!(face.width > 0 && face.height > 0) || !Number.isFinite(face.x + face.y + area(face))) continue;
    const duplicate = kept.some(other => {
      const common = intersection(face, other);
      return common / (area(face) + area(other) - common) > .4 ||
        common / Math.min(area(face), area(other)) > .78;
    });
    if (!duplicate) kept.push(face);
    if (kept.length === MAX_FACES) break;
  }
  return kept;
}

// The short-range detector can miss a whole row of small faces in one pass.
// Overlap adjacent crops so faces crossing a seam have a complete view.
export function regions(width, height) {
  const side = Math.min(width, height, Math.round(Math.max(width, height) * .46));
  const offsets = length => {
    // Bound work even for extreme panoramas.
    const steps = Math.min(24, Math.ceil((length - side) / (side * .67)));
    return Array.from({ length: steps + 1 }, (_, index) =>
      Math.round((length - side) * index / (steps || 1)));
  };
  return offsets(width).flatMap(x => offsets(height).map(y => ({ x, y, side })));
}

export function fromRegion(face, { x, y, side }, width, height) {
  const sx = side / width, sy = side / height;
  return {
    ...face,
    x: x / width + face.x * sx,
    y: y / height + face.y * sy,
    width: face.width * sx,
    height: face.height * sy,
    // MediaPipe z values are expressed in units of the input image width.
    points: face.points.map(p => ({
      x: x / width + p.x * sx,
      y: y / height + p.y * sy,
      z: p.z * sx,
    })),
  };
}

function complete(face, tile, width, height) {
  return (tile.x === 0 || face.x > face.width * .55) &&
    (tile.y === 0 || face.y > face.height * .55) &&
    (tile.x + tile.side === width || 1 - face.x > face.width * .55) &&
    (tile.y + tile.side === height || 1 - face.y > face.height * .55);
}

function distance(track, face, now) {
  const elapsed = now - track.time;
  const horizon = Math.min(elapsed, 400);
  const predicted = {
    x: track.x + track.vx * horizon,
    y: track.y + track.vy * horizon,
    width: track.width,
    height: track.height,
  };
  const sizeChange = Math.abs(Math.log(area(track) / area(face))) / 2;
  const displacement = Math.hypot(
    (predicted.x - face.x) * 2 / (track.width + face.width),
    (predicted.y - face.y) * 2 / (track.height + face.height),
  );
  const radius = .65 + Math.min(elapsed / 500, .75);
  if (sizeChange > .63 || displacement > radius) return Infinity;
  const common = intersection(predicted, face);
  const iou = common / (area(track) + area(face) - common);
  return .5 * displacement / radius + .3 * (1 - iou) + .25 * sizeChange + .1 * elapsed / MAX_GAP;
}

// Minimum-cost bipartite matching. Each detection has a row; columns are
// old tracks plus one spare per detection for an unmatched/new track. Solve
// all pairs together so detection order cannot steal the best match.
function assignment(costs) {
  const rows = costs.length;
  const cols = costs[0].length + rows;
  const rowOffset = new Float64Array(rows + 1);
  const colOffset = new Float64Array(cols + 1);
  const owner = new Int32Array(cols + 1);
  const path = new Int32Array(cols + 1);
  for (let i = 1; i <= rows; i++) {
    owner[0] = i;
    let column = 0;
    const seen = new Uint8Array(cols + 1);
    const best = new Float64Array(cols + 1).fill(Infinity);
    do {
      seen[column] = 1;
      const row = owner[column];
      let next = 0, delta = Infinity;
      for (let j = 1; j <= cols; j++) {
        if (seen[j]) continue;
        const cost = (costs[row - 1][j - 1] ?? 1) - rowOffset[row] - colOffset[j];
        if (cost < best[j]) {
          best[j] = cost;
          path[j] = column;
        }
        if (best[j] < delta) {
          delta = best[j];
          next = j;
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (seen[j]) {
          rowOffset[owner[j]] += delta;
          colOffset[j] -= delta;
        } else best[j] -= delta;
      }
      column = next;
    } while (owner[column]);
    do {
      const previous = path[column];
      owner[column] = owner[previous];
      column = previous;
    } while (column);
  }
  const matches = [];
  for (let j = 1; j <= cols; j++) {
    if (owner[j]) matches[owner[j] - 1] = j - 1;
  }
  return matches;
}

export function createTracks() {
  let tracks = [], nextId = 1;
  return (faces, now) => {
    tracks = tracks.filter(t => now >= t.time && now - t.time <= MAX_GAP);
    const current = distinctFaces(faces).sort(byPosition);
    if (!current.length) return [];

    const previous = tracks.slice();
    const matches = assignment(current.map(face => previous.map(t => distance(t, face, now))));
    const detections = current.map((face, index) => {
      const { x, y, width, height } = face;
      let track = previous[matches[index]];
      if (!track) {
        track = { id: nextId++, vx: 0, vy: 0 };
        tracks.push(track);
      } else if (now > track.time) {
        const dt = now - track.time;
        const blend = 1 - Math.exp(-dt / 85);
        track.vx += ((x - track.x) / dt - track.vx) * blend;
        track.vy += ((y - track.y) / dt - track.vy) * blend;
      }
      // Retain only box geometry and velocity. No images, landmark histories
      // or identity templates are needed between frames.
      Object.assign(track, { x, y, width, height, time: now });
      return { ...face, id: track.id };
    });
    tracks.sort((a, b) => b.time - a.time);
    tracks.length = Math.min(tracks.length, MAX_FACES * 3);
    return detections.sort((a, b) => a.id - b.id);
  };
}

export async function createDetector() {
  // Independent image inference prevents stale model hints between tiles,
  // seeks and sources. Only our short-lived geometry tracks cross frames.
  const tracker = await createTracker({ numFaces: MAX_FACES, runningMode: "IMAGE" });
  let update = createTracks();
  let pending;
  function reset() {
    if (pending) pending.width = pending.height = 1;
    pending = null;
    update = createTracks();
  }
  return {
    async scan(canvas, { deep = true } = {}) {
      reset();
      const { width, height } = canvas;
      let faces = distinctFaces(tracker.detect(canvas));
      if (deep && Math.min(width, height) >= 160 && faces.length < MAX_FACES) {
        const tile = document.createElement("canvas");
        pending = tile;
        tile.width = tile.height = Math.min(768, width, height);
        const ctx = tile.getContext("2d", { alpha: false });
        try {
          for (const region of regions(width, height)) {
            // Yield to input, page paints and cancellation between tile scans.
            await new Promise(resolve => setTimeout(resolve, 0));
            if (pending !== tile) return [];
            const { x, y, side } = region;
            ctx.drawImage(canvas, x, y, side, side, 0, 0, tile.width, tile.height);
            const detections = tracker.detect(tile)
              .filter(face => complete(face, region, width, height))
              .map(face => fromRegion(face, region, width, height));
            faces = distinctFaces([...faces, ...detections]);
            if (faces.length === MAX_FACES) break;
          }
        } finally {
          if (pending === tile) reset();
        }
      }
      return faces.sort(byPosition).map((face, index) => ({ ...face, id: index + 1 }));
    },
    detect(canvas, nowMs = performance.now()) {
      // Switching to a moving source invalidates any yielded still scan.
      if (pending) reset();
      return update(tracker.detect(canvas), nowMs);
    },
    reset,
    close() {
      reset();
      tracker.close();
    },
  };
}

// Expand a hand-drawn selection into a square crop. Keep the crop inside
// the image so an edge selection never distorts its aspect ratio.
export function focusRegion(box, width, height) {
  const side = Math.min(width, height, Math.max(1, Math.ceil(1.25 * Math.max(box.width * width, box.height * height))));
  return {
    x: Math.max(0, Math.min(width - side, Math.round(box.x * width - side / 2))),
    y: Math.max(0, Math.min(height - side, Math.round(box.y * height - side / 2))),
    side,
  };
}

export function mergeRegion(faces, detections, box, tile, width, height) {
  const extra = detections
    .filter(f => complete(f, tile, width, height))
    .map(f => fromRegion(f, tile, width, height))
    .filter(f => Math.abs(f.x - box.x) <= box.width / 2 && Math.abs(f.y - box.y) <= box.height / 2);
  // Existing numbers must remain stable, including any explicitly revealed IDs.
  return distinctFaces([...faces, ...extra]).map((face, i) => i < faces.length ? face : { ...face, id: i + 1 });
}
