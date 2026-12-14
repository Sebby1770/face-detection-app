import assert from "node:assert/strict";
import { test } from "node:test";
import { eyes, synthParams, viewpoint } from "../../web/studio/spatial.js";
import { pointCloud } from "../../web/studio/orrery.js";

const neutral = { browRaise: 0, jawOpen: 0, roll: 0 };

test("brows, jaw and head roll independently control pitch, low-pass and stereo pan", () => {
  const low = synthParams(neutral);
  const high = synthParams({ ...neutral, browRaise: 1 });
  assert.equal(high.pitch, 4 * low.pitch);
  assert.equal(high.cutoff, low.cutoff);
  assert.deepEqual(synthParams({ ...neutral, jawOpen: .65 }), { ...low, cutoff: 7280 });
  assert.deepEqual(synthParams({ ...neutral, roll: -42 }), { ...low, pan: 1 });
  assert.deepEqual(synthParams({ ...neutral, roll: 25 }), { ...low, pan: -1 });
});

test("pentatonic steps hold nearby brow values while glide tracks small changes", () => {
  const first = { ...neutral, browRaise: .425 };
  const second = { ...neutral, browRaise: .435 };
  assert.equal(synthParams(first).pitch, synthParams(second).pitch);
  assert.ok(synthParams(first, true).pitch < synthParams(second, true).pitch);
});

test("eye distance accounts for the aspect ratio when a head tilts", () => {
  const face = { points: { 468: { x: .45, y: .4 }, 473: { x: .55, y: .4 } } };
  const tilted = { points: { 468: { x: .5, y: .3 }, 473: { x: .5, y: .5 } } };
  const [x, y, distance] = eyes(face, 2);
  assert.equal(x, .5);
  assert.equal(y, .4);
  assert.ok(Math.abs(eyes(tilted, 2)[2] - distance) < 1e-6);
});

test("parallax follows the viewer in three axes relative to the calibrated position", () => {
  const center = [.58, .41, .15];
  assert.deepEqual(viewpoint(center, center, 1, 3.2), [0, 0, 3.2]);
  const leaning = [.51, .31, .18];
  const [x, y, z] = viewpoint(leaning, center, 1, 3.2);
  assert.ok(x > 0 && y > 0 && z < 3.2);
  assert.deepEqual(viewpoint(leaning, center, 0, 3.2), [0, 0, 3.2]);
  assert.equal(viewpoint([0, 0, .001], center, 1.8, 3.2)[2], 5.5);
});

test("the no-WebGL scene preserves depth-dependent motion", () => {
  const scene = pointCloud();
  function draw(eyeX) {
    const samples = [];
    scene.draw({
      canvas: { width: 960, height: 540 },
      save() {}, restore() {},
      fillRect(x, y, size) {
        if (size < 960) samples.push(x);
      },
    }, [eyeX, 0, 3.2], 0, [.18, .71, .74]);
    return samples;
  }
  const center = draw(0);
  const offsets = draw(.5).map((x, i) => x - center[i]);
  assert.ok(offsets.every(Number.isFinite));
  assert.ok(Math.max(...offsets) - Math.min(...offsets) > 30);
});
