import assert from "node:assert/strict";
import { test } from "node:test";
import { editLook, expressionGate, targetCrop } from "../../web/studio/visuals.js";

test("local try-on edits combine layers and preserve prior choices", () => {
  const first = editLook("Try gold aviator sunglasses with a blonde bob and berry lipstick");
  assert.equal(first.frame, "aviator");
  assert.equal(first.tinted, true);
  assert.equal(first.cut, "bob");
  assert.equal(first.hair, "#dbaf75");
  assert.equal(first.lip, "#7d204d");
  const next = editLook("Make the frames smaller and silver, remove lipstick", first);
  assert.equal(next.frame, first.frame);
  assert.ok(next.size < first.size);
  assert.notEqual(next.metal, first.metal);
  assert.equal(next.lip, "none");
  assert.equal(next.cut, first.cut);
  assert.equal(next.hair, first.hair);
  assert.ok(first.tinted);
  assert.equal(editLook("clear lenses", next).tinted, false);
});

test("preview understands style synonyms and safely rejects unrelated text", () => {
  const look = editLook("Pink cat-eye glasses, wavy brunette hair, subtle blush");
  assert.equal(look.frame, "cat");
  assert.equal(look.metal, "#e69ab3");
  assert.equal(look.cut, "waves");
  assert.ok(look.blush > 0 && look.blush < 40);
  assert.equal(editLook("make me taller", look), null);
  const clear = editLook("clear all", look);
  assert.equal(clear.cut, "none");
  assert.equal(clear.frame, "none");
  assert.equal(clear.blush, 0);
});

test("face crop keeps aspect, centers the subject and clamps zoom and edges", () => {
  const centered = { x: .4, y: .6, height: .3 };
  const crop = targetCrop(centered, 60);
  assert.equal(crop.size, .5);
  assert.equal(crop.x + crop.size / 2, centered.x);
  assert.equal(crop.y + crop.size / 2, centered.y);
  assert.deepEqual(targetCrop({ x: .08, y: .95, height: .1 }, 70), { x: 0, y: .6, size: .4 });
  const fullFrame = { x: 0, y: 0, size: 1 };
  assert.deepEqual(targetCrop(null, 50), fullFrame);
  assert.deepEqual(targetCrop({ ...centered, height: .8 }, 50), fullFrame);
});

test("reaction requires a new expression after cooldown and tolerates small fluctuations", () => {
  const trigger = expressionGate();
  assert.equal(trigger(.3, 0), false);
  assert.equal(trigger(.8, 100), true);
  assert.equal(trigger(.38, 150), false);
  assert.equal(trigger(.82, 3000), false);
  assert.equal(trigger(.1, 3200), false);
  assert.equal(trigger(.7, 3300), true);
  assert.equal(trigger(.1, 3600), false);
  assert.equal(trigger(.7, 3800), false);
});
