import assert from "node:assert/strict";
import { test } from "node:test";
import { groupQuality, inspectFace, isBetterFrame } from "../../web/detect/quality.js";

const neutral = {
  x: .5, y: .5, width: .25, height: .4,
  yaw: 4, pitch: -2, roll: -3, blinkLeft: .12, blinkRight: .06,
};

// Stand in for a 2D canvas readback, returning a known gray-level pattern.
const sampler = {
  drawImage(source, x, y, w, h) {
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0);
    assert.ok(x + w <= source.width && y + h <= source.height);
    this.pattern = source.pattern;
  },
  getImageData(x, y, w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data.fill(this.pattern(i % w), i * 4, i * 4 + 3);
      data[i * 4 + 3] = 255;
    }
    return { data };
  },
  clearRect() { this.pattern = null; },
};
function report(fields = {}, pattern = x => x % 4 < 2 ? 75 : 175) {
  const canvas = {
    width: 960, height: 640, pattern,
    ownerDocument: { createElement: () => ({ getContext: () => sampler }) },
  };
  return inspectFace(canvas, { ...neutral, ...fields });
}

test("brightness reports luma, with both over- and underexposure reducing quality", () => {
  const dark = report({}, () => 0);
  const bright = report({}, () => 255);
  const flat = report({}, () => 128);
  assert.deepEqual([dark.light, flat.light, bright.light], [0, 50, 100]);
  assert.ok(dark.score < flat.score && bright.score < flat.score);
  assert.match(dark.tip, /light/);
  assert.match(bright.tip, /glare/);
  assert.equal(flat.sharpness, 0);
  assert.ok(report().sharpness > 80 && report().score > flat.score);
});

test("a real blink or turn counts more than a smile or small movement", () => {
  const squint = report({ blinkLeft: .4, blinkRight: .42 });
  const blink = report({ blinkRight: .92 });
  const turn = report({ yaw: -48 });
  assert.ok(squint.eyes > 75 && squint.score > blink.score);
  assert.doesNotMatch(squint.tip, /blink/);
  assert.equal(blink.eyes, 0);
  assert.match(blink.tip, /blink/);
  assert.ok(turn.pose < 20 && turn.score < squint.score);
  assert.equal(turn.score, report({ yaw: 48 }).score);
});

test("framing permits off-center faces but penalizes clipped and tiny ones", () => {
  assert.equal(report({ x: .24 }).framing, 100);
  assert.equal(report({ x: .92 }).framing, 0);
  assert.match(report({ width: .03 }).tip, /closer/);
  for (const box of [{ width: 0 }, { x: -1 }, { height: .001 }]) {
    const result = report(box);
    assert.equal(result.score, 0);
    assert.match(result.tip, /frame/);
  }
});

test("group quality gives extra weight to the weakest face", () => {
  assert.equal(groupQuality([]), 0);
  assert.equal(groupQuality([{ score: 74 }]), 74);
  const reports = [{ score: 95 }, { score: 60 }, { score: 97 }];
  assert.ok(groupQuality(reports) < 84 && groupQuality(reports) > 60);
  assert.equal(groupQuality(reports), groupQuality([...reports].reverse()));
});

test("best-frame selection favors full groups, then quality, with stable ties", () => {
  const crowd = { count: 3, score: 72 };
  const portrait = { count: 1, score: 94 };
  assert.ok(!isBetterFrame({ count: 0, score: 0 }, null));
  assert.ok(isBetterFrame(portrait, null));
  assert.ok(isBetterFrame(crowd, portrait));
  assert.ok(!isBetterFrame(portrait, crowd));
  assert.ok(!isBetterFrame(crowd, crowd));
  assert.ok(isBetterFrame({ ...crowd, score: 90 }, crowd));
});
