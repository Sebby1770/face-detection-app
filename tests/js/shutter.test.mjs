import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCountdown } from '../../web/detect/shutter.js';

const friends = JSON.parse(readFileSync(new URL('../../web/detect/assets/friends.json', import.meta.url)));
const frame = (time, ...faces) => ({ time, faces });
const [one, two, three] = friends;

test('a stable group from the demo passes all checks and triggers just once', () => {
  const update = createCountdown({ count: 3, smile: true, seconds: 2 });
  for (let i = 0; i < 20; i++) {
    const step = update(frame(i / 10, ...friends));
    assert.equal(step.progress, i / 20);
    assert.equal(step.capture, false);
    assert.equal(step.seconds, i < 10 ? 2 : 1);
  }
  assert.equal(update(frame(2, ...friends)).capture, true);
  assert.equal(update(frame(2.1, ...friends)), undefined);
});

test('exact count, cropping, winks and smiles give distinct cues and interrupt the timer', () => {
  const cases = [
    [[], /step into view/i],
    [[one], /everyone/i],
    [[...friends], /extra face/i],
    [[one, { ...two, x: .01 }], /Face 02.*move/i],
    [[one, { ...two, y: .99 }], /Face 02.*move/i],
    [[{ ...one, blinkLeft: .8 }, two], /Face 01.*eyes/i],
    [[one, { ...two, blinkRight: .95 }], /Face 02.*eyes/i],
    [[one, { ...two, smile: .1 }], /Face 02.*smile/i],
  ];
  for (const [people, message] of cases) {
    const update = createCountdown({ count: 2, smile: true });
    update(frame(0, one, two));
    update(frame(.5, one, two));
    const bad = update(frame(.9, ...people));
    assert.match(bad.cue, message);
    assert.equal(bad.progress, 0);
    assert.equal(update(frame(1, one, two)).progress, 0);
    assert.equal(update(frame(1.5, one, two)).capture, false);
    assert.equal(update(frame(2, one, two)).capture, true);
  }
});

test('a track replacement resets the countdown but reordering and small jitter are fine', () => {
  const update = createCountdown({ count: 2 });
  update(frame(0, one, two));
  assert.equal(update(frame(.5, two, { ...one, x: one.x + .002 })).progress, .5);
  assert.equal(update(frame(1, two, three)).progress, 0);
  update(frame(1.5, two, three));
  assert.equal(update(frame(2, three, two)).capture, true);
});

test('steady mode checks drift across the whole hold and changes in face size', () => {
  const update = createCountdown();
  const drift = distance => ({ ...one, x: one.x + distance * one.width });
  update(frame(0, one));
  assert.equal(update(frame(.5, drift(.1))).progress, .5);
  assert.equal(update(frame(1, drift(.2))).progress, 0);
  assert.equal(update(frame(1.5, { ...drift(.2), width: one.width * 1.3 })).progress, 0);
});

test('relaxed settings let someone take a photo without holding still, smiling or opening both eyes', () => {
  const update = createCountdown({ steady: false, eyes: false });
  const blink = { ...one, smile: 0, blinkLeft: 1 };
  update(frame(0, blink));
  update(frame(.5, { ...blink, x: .45 }));
  assert.equal(update(frame(1, { ...blink, x: .6 })).capture, true);
});

test('duplicate timestamps, gaps and clock resets cannot finish an interrupted hold', () => {
  const update = createCountdown();
  update(frame(1, one));
  for (let i = 0; i < 10; i++) assert.equal(update(frame(1, one)).progress, 0);
  assert.equal(update(frame(2, one)).progress, 0);
  assert.equal(update(frame(NaN, one)).progress, 0);
  assert.equal(update(frame(2, one)).progress, 0);
  assert.equal(update(frame(2.5, one)).progress, .5);
  assert.equal(update(frame(.25, one)).progress, 0);
  assert.equal(update(frame(.75, one)).capture, false);
  assert.equal(update(frame(1.25, one)).capture, true);
});
