import assert from "node:assert/strict";
import { test } from "node:test";
import { focusSession, pokerRound, trackingClock } from "../../web/studio/coaching.js";

const neutral = {
  x: .5, y: .5, width: .3, height: .45, pitch: 2, roll: 0,
  blinkLeft: .1, blinkRight: .1, browTension: .15, lipPress: .1, smile: .1, jawOpen: 0,
};
const blink = { ...neutral, blinkLeft: .9, blinkRight: .9 };

test("only complete bilateral blinks count, with no events spanning a tracking gap", () => {
  const clock = trackingClock();
  const frames = [neutral, blink, blink, neutral, { ...neutral, blinkRight: .9 }, neutral,
    blink, null, neutral, blink, blink, blink, blink, blink, blink, blink, neutral];
  frames.forEach((face, i) => clock.tick(face, 100 * i));
  assert.deepEqual(clock.blinks, [300]);
  clock.tick(blink, 1800);
  clock.tick(neutral, 10000);
  assert.deepEqual(clock.blinks, [300]);
  assert.equal(clock.elapsed, 1600);
});

test("blink rate waits for a sample window and ages out events after a minute", () => {
  const session = focusSession();
  let state;
  for (let t = 0; t <= 61000; t += 100) {
    state = session.tick(t === 500 ? blink : neutral, t, 0);
    if (t < 15000) assert.equal(state.rate, null);
    if (t === 15000) assert.equal(state.rate, 4);
    if (t === 60000) assert.equal(state.rate, 1);
  }
  assert.equal(state.rate, 0);
});

test("brief posture movements get no warning and resetting preserves elapsed time", () => {
  const session = focusSession();
  const shifted = { ...neutral, y: .8, pitch: 25 };
  session.tick(neutral, 0, 20);
  assert.equal(session.tick(shifted, 100, 20).moved, false);
  for (let t = 200; t <= 4000; t += 100) session.tick(shifted, t, 20);
  assert.equal(session.tick(shifted, 4100, 20).moved, true);
  session.recenter();
  const state = session.tick(shifted, 4200, 20);
  assert.equal(state.drift, 0);
  assert.equal(state.elapsed, 4200);
});

test("automatic and manual breaks pause tracked time, including time off camera", () => {
  const session = focusSession();
  let state;
  for (let t = 0; t <= 60000; t += 500) state = session.tick(neutral, t, 1);
  assert.equal(state.remaining, 20);
  assert.equal(session.tick(null, 70000, 1).remaining, 10);
  assert.equal(session.tick(neutral, 80000, 1).elapsed, 60000);
  session.takeBreak(80001);
  assert.equal(session.tick(neutral, 80100, 1).remaining, 20);
  session.resume();
  assert.equal(session.tick(neutral, 80200, 1).remaining, 0);
  assert.equal(session.tick(neutral, 80300, 1).elapsed, 60100);
});

test("trainer calibrates to the player's baseline and pauses on missing frames", () => {
  const step = pokerRound(15);
  assert.equal(step(null, 0).score, null);
  assert.equal(step(neutral, 200).calibrating, true);
  for (let t = 300; t <= 2200; t += 100) step(neutral, t);
  assert.equal(step(null, 5000).remaining, 14);
  assert.equal(step(neutral, 6000).remaining, 14);
  for (let t = 6100; t < 20000; t += 100) step(neutral, t);
  const result = step(neutral, 20000);
  assert.equal(result.done, true);
  assert.equal(result.score, 100);
  assert.deepEqual(step(blink, 20100), result);
});

test("trainer scores are time weighted and react to changes in brow or lip pressure", () => {
  for (const key of ["lipPress", "browTension"]) {
    for (const delta of [20, 100, 250]) {
      const step = pokerRound(2);
      for (let t = 0; t < 3000; t += delta) {
        step(t > 1000 && t <= 2000 ? { ...neutral, [key]: .9 } : neutral, t);
      }
      assert.equal(step(neutral, 3000).score, 50);
    }
  }
});

test("isolated blinks incur no penalty and a rapid pair counts as one burst", () => {
  const step = pokerRound(5);
  for (let t = 0; t < 6000; t += 100) step([1200, 3400, 3900].includes(t) ? blink : neutral, t);
  const result = step(neutral, 6000);
  assert.equal(result.bursts, 1);
  assert.equal(result.score, 97);
});
