import assert from "node:assert/strict";
import { test } from "node:test";
import { createTracks, distinctFaces, fromRegion, MAX_FACES, regions } from "../../web/detect/detector.js";

function box(x, y = .5, width = .2, height = .25) {
  return { x, y, width, height };
}

test("IDs are assigned by initial horizontal position and follow motion when the largest face changes", () => {
  const update = createTracks();
  const first = update([box(.8), box(.4), box(.1)], 0);
  assert.deepEqual(first.map(f => [f.id, f.x]), [[1, .1], [2, .4], [3, .8]]);
  const next = update([box(.42, .5, .25), box(.12), box(.78)], 60);
  assert.deepEqual(next.map(f => [f.id, f.x]), [[1, .12], [2, .42], [3, .78]]);
  // Track updates never mutate previous observations.
  assert.equal(first[0].x, .1);
});

test("neighboring detections cannot share a track or steal a much closer match", () => {
  const update = createTracks();
  update([box(.4), box(.8)], 0);
  const result = update([box(.30), box(.41), box(.68), box(.79)], 200);
  assert.deepEqual(result.map(f => [f.id, f.x]), [[1, .41], [2, .79], [3, .3], [4, .68]]);
});

test("velocity keeps labels moving through a crossing", () => {
  const update = createTracks();
  update([box(.2), box(.8)], 0);
  update([box(.3), box(.7)], 100);
  update([box(.4), box(.6)], 200);
  const result = update([box(.4), box(.6)], 400);
  assert.deepEqual(result.map(f => [f.id, f.x]), [[1, .6], [2, .4]]);
});

test("dropped detections are hidden immediately and only short gaps can recover an ID", () => {
  const update = createTracks();
  const face = box(.55);
  assert.equal(update([face], 0)[0].id, 1);
  assert.deepEqual(update([], 200), []);
  assert.equal(update([face], 400)[0].id, 1);
  assert.equal(update([face], 1800)[0].id, 2);
  assert.equal(update([face], 100)[0].id, 3);
  assert.equal(createTracks()([face], 10)[0].id, 1);
});

test("a sudden jump or scale change starts a new track", () => {
  const update = createTracks();
  update([box(.2)], 0);
  assert.equal(update([box(.7)], 40)[0].id, 2);
  assert.equal(update([box(.7, .5, .08, .08)], 80)[0].id, 3);
});

test("overlapping crops collapse duplicate and nested boxes and retain distinct faces", () => {
  const a = box(.3), b = box(.46);
  const duplicates = [box(.31, .5, .19), box(.29, .5, .08, .1)];
  assert.deepEqual(distinctFaces([a, ...duplicates, b, box(.6, .5, 0), box(NaN)]), [a, b]);
  const group = Array.from({ length: 14 }, (_, i) => box((i + .5) / 14, .5, .04));
  assert.equal(distinctFaces(group).length, MAX_FACES);
});

test("projecting crop landmarks back to image space preserves depth, pose, and metrics", () => {
  const tile = { x: 100, y: 50, side: 200 };
  const face = { ...box(.5, .5, .5, .25), roll: 10, smile: .6, points: [{ x: .75, y: .25, z: -.125 }] };
  const result = fromRegion(face, tile, 800, 400);
  assert.deepEqual(result, {
    ...box(.25, .375, .125, .125), roll: 10, smile: .6,
    points: [{ x: .3125, y: .25, z: -.03125 }],
  });
  assert.equal(face.points[0].z, -.125);
});

test("portrait, landscape and square grids cover edges without gaps", () => {
  for (const [w, h] of [[1600, 900], [900, 1600], [800, 800], [900, 2700], [2000, 160]]) {
    const tiles = regions(w, h);
    for (const { x, y, side } of tiles) {
      assert.ok(x >= 0 && y >= 0 && x + side <= w && y + side <= h);
    }
    for (let x = 0; x <= w; x += w / 20) {
      for (let y = 0; y <= h; y += h / 20) {
        assert.ok(tiles.some(t => x >= t.x && x <= t.x + t.side && y >= t.y && y <= t.y + t.side));
      }
    }
  }
});

test("a targeted scan is square at an edge and appends only new faces centered inside the selection", async () => {
  const { focusRegion, mergeRegion } = await import("../../web/detect/detector.js");
  const selection = box(.95, .5, .1, .4);
  const region = focusRegion(selection, 1000, 500);
  assert.deepEqual(region, { x: 750, y: 125, side: 250 });
  const previous = [{ ...box(.12), id: 1 }];
  const detection = { ...box(.8, .5, .2, .3), points: [{ x: .8, y: .5, z: -.2 }] };
  const nearby = { ...detection, x: .3 };
  const merged = mergeRegion(previous, [nearby, detection, detection], selection, region, 1000, 500);
  assert.equal(merged.length, 2);
  assert.equal(merged[0], previous[0]);
  assert.equal(merged[1].id, 2);
  assert.deepEqual(merged[1].points, [{ x: .95, y: .5, z: -.05 }]);
  assert.deepEqual(mergeRegion(merged, [detection], selection, region, 1000, 500), merged);
});
