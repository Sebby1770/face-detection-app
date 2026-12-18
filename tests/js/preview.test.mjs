import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bounds, composite, squareCrop } from '../../web/detect/preview.js';
import { frameData } from '../../web/detect/files.js';

const faces = JSON.parse(readFileSync(new URL('../../web/detect/assets/friends.json', import.meta.url)));
const canvas = { width: 1536, height: 1024 };

test('the group preview contains three selectable faces ordered left to right', () => {
  assert.deepEqual(faces.map(f => f.id), [1, 2, 3]);
  for (const [i, face] of faces.entries()) {
    assert.equal(face.points.length, 478);
    assert.ok(!i || face.x > faces[i - 1].x);
    const { x, y, size } = squareCrop(face, canvas.width, canvas.height);
    assert.ok(x >= 0 && x + size <= canvas.width);
    assert.ok(y >= 0 && y + size <= canvas.height);
    assert.ok(size >= face.height * canvas.height);
  }
});

test('mirroring reflects display boxes and keeps padded bounds inside the image', () => {
  const face = { x: .125, y: .875, width: .25, height: .25 };
  assert.deepEqual(bounds(face, .5, true), { x: .625, y: .625, w: .375, h: .375 });
  assert.deepEqual(bounds(face, .5), { x: 0, y: .625, w: .375, h: .375 });
  assert.deepEqual(squareCrop(face, 800, 200), { x: 0, y: 0, size: 200 });
});

test('frame export preserves unmirrored positions, landmarks and per-face quality', () => {
  const quality = [{ score: 91 }, { score: 89 }, { score: 88 }];
  const data = frameData({ canvas, faces, time: 2, mirror: true, quality });
  assert.equal(data.mirroredPreview, true);
  assert.equal(data.faces[0].x, faces[0].x);
  assert.equal(data.faces[1].quality.score, 89);
  assert.deepEqual(Object.keys(data.faces[0].points[0]), ['x', 'y', 'z']);
  assert.equal(data.faces[2].points.length, 478);
  assert.equal(data.width, canvas.width);
  assert.equal(data.time, 2);
  assert.deepEqual(frameData({ canvas, faces: [], quality: [], time: 0 }).faces, []);
});

test('blur masks every face except explicit reveals and covers the frame if tracking drops', () => {
  const draws = [];
  const ctx = { save() {}, restore() {}, drawImage(...args) { draws.push(args); } };
  const dest = { getContext: () => ctx };
  const tile = { width: 6, height: 6, getContext: () => ({ drawImage() {} }) };
  const settings = { tile, padding: .28, revealed: new Set([2]) };
  composite(dest, { canvas, faces }, 'blur', settings);
  assert.equal(draws.filter(([image]) => image === tile).length, 2);
  draws.length = 0;
  composite(dest, { canvas, faces: [] }, 'blur', settings);
  assert.deepEqual(draws.at(-1), [tile, 0, 0, canvas.width, canvas.height]);
});

test('dragging in reverse and in a mirrored preview always stores unmirrored source regions', async () => {
  const { rectangle } = await import('../../web/detect/selection.js');
  const a = { x: .125, y: .25 }, b = { x: .375, y: .75 };
  assert.deepEqual(rectangle(b, a, false), { x: .25, y: .5, width: .25, height: .5 });
  assert.deepEqual(rectangle(a, b, true), { x: .75, y: .5, width: .25, height: .5 });
});

test('the four-person demo exposes complete, finite geometry for the inspector and 3D export', () => {
  const coast = JSON.parse(readFileSync(new URL('../../web/detect/assets/coast.json', import.meta.url)));
  assert.deepEqual(coast.map(f => f.id), [1, 2, 3, 4]);
  for (const f of coast) {
    assert.equal(f.points.length, 478);
    assert.ok(f.points.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
    assert.ok([f.smile, f.blinkLeft, f.blinkRight, f.browRaise, f.jawOpen].every(Number.isFinite));
  }
});
