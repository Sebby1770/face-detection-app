// Capture heuristics for comparing frames from the same scene. These numbers
// describe image and pose conditions, never the detector's confidence.
const side = 80;
const percent = value => Math.round(100 * Math.max(0, Math.min(1, value)));
let sampler;

function sample(canvas, x, y, width, height) {
  if (!sampler) {
    const patch = canvas.ownerDocument?.createElement("canvas") ?? new OffscreenCanvas(side, side);
    patch.width = patch.height = side;
    sampler = patch.getContext("2d", { willReadFrequently: true });
    sampler.imageSmoothingQuality = "high";
  }
  // Only read a small normalized patch, even for high-resolution photos.
  sampler.drawImage(canvas, x, y, width, height, 0, 0, side, side);
  const { data } = sampler.getImageData(0, 0, side, side);
  sampler.clearRect(0, 0, side, side);
  const gray = new Uint8ClampedArray(side * side);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = .213 * data[p] + .715 * data[p + 1] + .072 * data[p + 2];
  }
  // Ignore corners containing hair/background. Cap each Laplacian response
  // so a single strong edge (e.g. a glasses rim) cannot dominate the score.
  let total = 0, clipped = 0, detail = 0, count = 0;
  for (let j = 1; j < side - 1; j++) {
    for (let i = 1; i < side - 1; i++) {
      if ((i - side / 2) ** 2 + (j - side / 2) ** 2 > (.45 * side) ** 2) continue;
      const k = j * side + i;
      const luma = gray[k];
      total += luma;
      if (luma <= 6 || luma >= 249) clipped++;
      const edge = 4 * luma - gray[k - 1] - gray[k + 1] - gray[k - side] - gray[k + side];
      detail += Math.min(48, Math.abs(edge));
      count++;
    }
  }
  const light = percent(total / (count * 255));
  // Brightness alone is ambiguous. Leave a generous midrange and penalize
  // crushed shadows and blown highlights that actually discard detail.
  const exposure = percent(Math.min(light / 18, (100 - light) / 16, 1.1 - 2 * clipped / count));
  const sharpness = percent(1 - Math.exp(-detail / count / 7));
  return { light, exposure, sharpness };
}

/** Inspect a normalized MediaPipe face on the raw, unmirrored frame.
 * All fields run from 0 to 100. Light is mean luma (black to white).
 */
export function inspectFace(canvas, face) {
  const { x, y, width, height, yaw, pitch, roll, blinkLeft, blinkRight } = face;
  const left = Math.max(0, x - width / 2), top = Math.max(0, y - height / 2);
  const w = (Math.min(1, x + width / 2) - left) * canvas.width;
  const h = (Math.min(1, y + height / 2) - top) * canvas.height;
  if (!(w >= 1 && h >= 1)) {
    return { score: 0, light: 0, sharpness: 0, framing: 0, eyes: 0, pose: 0, tip: "Move into frame." };
  }
  const { light, exposure, sharpness } = sample(canvas, left * canvas.width, top * canvas.height, w, h);
  // Measure clearance in face widths/heights. Off-center people in group
  // shots are fine as long as they fit and there is enough source detail.
  const margin = Math.min(Math.min(x, 1 - x) / width, Math.min(y, 1 - y) / height) - .5;
  const framing = percent(Math.min((margin + .04) / .19, Math.min(w, h) / side));
  // A smile or squint can raise the blink coefficients even with eyes open.
  // Ease in the penalty and only suggest waiting on a stronger closure.
  const blink = Math.max(0, Math.min(1, (Math.max(blinkLeft, blinkRight) - .25) / .65));
  const eyes = percent(1 - blink * blink * (3 - 2 * blink));
  const angle = Math.max(Math.abs(yaw), Math.abs(pitch) * 1.2, Math.abs(roll));
  const pose = percent((55 - angle) / 45);
  const average = .25 * sharpness + .25 * eyes + .2 * exposure + .15 * framing + .15 * pose;
  // A blink or clipped frame should matter even when the other signals are good.
  const weakest = Math.min(exposure, sharpness, eyes, framing, pose);
  const score = Math.round(.72 * average + .28 * weakest);
  let tip = "Ready to capture.";
  if (margin < .01) tip = "Leave more room around the face.";
  else if (Math.min(w, h) < 48) tip = "Move closer for more detail.";
  else if (exposure < 70) tip = light < 50 ? "Add light from the front." : "Reduce glare on the face.";
  else if (eyes < 50) tip = "Try a frame between blinks.";
  else if (pose < 65) tip = "Face the camera more directly.";
  else if (sharpness < 55) tip = "Hold still or refocus.";
  return { score, light, sharpness, framing, eyes, pose, tip };
}

// Weight the lowest score to keep one blink from disappearing in a crowd.
export function groupQuality(reports) {
  if (!reports.length) return 0;
  const scores = reports.map(report => report.score);
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return Math.round(.6 * average + .4 * Math.min(...scores));
}

// Rank {count, score} pairs by visible faces first. Keep the earliest frame on ties.
export function isBetterFrame(candidate, best) {
  if (candidate.count <= 0) return false;
  return !best || candidate.count > best.count ||
    (candidate.count === best.count && candidate.score > best.score);
}
