import test from 'node:test';
import assert from 'node:assert/strict';
import { winkClick, aim, shieldGate } from '../../web/studio/interaction.js';

const neutral = {
  blinkLeft: .08, blinkRight: .08, gazeX: .1, gazeY: -.12, yaw: -2, pitch: 5,
};

test('a deliberate wink produces one click, never repeats or fires for a bilateral blink', () => {
  const click = winkClick();
  const wink = { ...neutral, blinkLeft: .8 };
  assert.equal(click(neutral, 0), false);
  assert.equal(click({ ...wink, blinkRight: .9 }, 100), false);
  assert.equal(click({ ...wink, blinkRight: .9 }, 260), false);
  assert.equal(click(neutral, 300), false);
  assert.equal(click(wink, 400), false);
  assert.equal(click(wink, 530), true);
  assert.equal(click(wink, 800), false);
  click(null, 820);
  assert.equal(click(wink, 1200), false);
  click(neutral, 1300);
  click({ ...neutral, blinkRight: .9 }, 1400);
  assert.equal(click({ ...neutral, blinkRight: .9 }, 1600), true);
});

test('aim centers on calibration and clamps gaze and head turns to the stage', () => {
  assert.deepEqual(aim(neutral, neutral, 100), { x: .5, y: .5 });
  assert.deepEqual(aim({ ...neutral, yaw: 55, pitch: 60 }, neutral, 100), { x: 0, y: 1 });
  assert.deepEqual(aim({ ...neutral, gazeX: -.6, gazeY: -.9 }, neutral, 150), { x: 1, y: 0 });
});

test('shield gates a single face on stability and closes immediately on loss or multiple faces', () => {
  const check = shieldGate();
  const withFaces = (faces, now) => check(faces, now, false, 30);
  assert.ok(withFaces([neutral], 0));
  assert.equal(withFaces([neutral], 850), '');
  assert.ok(withFaces([neutral, neutral], 860));
  assert.ok(withFaces([neutral], 880));
  assert.ok(withFaces([neutral], 1670));
  assert.equal(withFaces([neutral], 1680), '');
  assert.ok(withFaces([], 1681));
  assert.ok(withFaces([neutral], 1682));
});

test('manual lock, turning and gaze all block an otherwise visible feed', () => {
  const check = shieldGate();
  check([neutral], 0, false, 30);
  assert.equal(check([neutral], 1000, true, 30), 'Manual lock');
  for (const data of [{ yaw: -31 }, { pitch: 40 }, { gazeX: .9 }, { gazeY: -.8 }]) {
    assert.equal(check([{ ...neutral, ...data }], 2000, false, 30), 'Looking away');
  }
});
