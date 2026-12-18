import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintMasks, createMaskHistory } from '../../web/detect/masks.js';
import { movieSize, exportMovie, movieSupported } from '../../web/detect/movie.js';

const source = { width: 800, height: 600 };
const face = { id: 1, x: .5, y: .5, width: .25, height: .25 };
const left = { ...face, id: 2, x: .125 };
function capture(faces, settings) {
  const paints = [];
  const scratch = { drawImage(...args) { paints.push(['sample', ...args]); } };
  const tile = { width: 6, height: 6, getContext: () => scratch };
  const ctx = {
    save() {}, restore() {},
    drawImage(image, ...args) {
      assert.equal(image, tile);
      paints.push([this.imageSmoothingEnabled ? 'soft' : 'sharp', ...args]);
    },
    fillRect(...args) { paints.push(['solid', ...args]); },
  };
  paintMasks(ctx, source, faces, { tile, ...settings });
  return paints;
}

test('manual regions keep their drawn size and cannot be revealed by a face id', () => {
  const paints = capture([face, left], {
    maskStyle: 'solid', padding: .25, revealed: new Set([1]), manual: [face],
  });
  assert.deepEqual(paints, [['solid', 0, 187, 250, 226], ['solid', 300, 225, 200, 150]]);
});

test('soft and pixelated masks reduce detail before re-scaling', () => {
  for (const [maskStyle, result] of [['blur', 'soft'], ['pixelate', 'sharp']]) {
    const draws = capture([face], { maskStyle, padding: 0 });
    assert.deepEqual(draws, [
      ['sample', source, 300, 225, 200, 150, 0, 0, 6, 6],
      [result, 300, 225, 200, 150],
    ]);
  }
});

test('small masks are opaque, invalid or missing detections cover the whole image', () => {
  const tiny = { ...face, width: .001 };
  assert.equal(capture([tiny], {})[0][0], 'solid');
  for (const faces of [[], [{ ...face, y: NaN }], [face, { ...left, x: -1 }]]) {
    assert.deepEqual(capture(faces, { maskStyle: 'solid', revealed: new Set([1]) }),
      [['solid', 0, 0, 800, 600]]);
  }
});

test('temporary tracking loss expands recent boxes, expires them and never overrides total loss', () => {
  const track = createMaskHistory();
  assert.deepEqual(track([face, left], 0), [face, left]);
  const missed = track([face], .2);
  assert.equal(missed.length, 2);
  assert.equal(missed[1].x, left.x);
  assert.ok(missed[1].width > left.width);
  assert.deepEqual(track([], .3), []);
  assert.deepEqual(track([face], .6), [face]);
  assert.deepEqual(track([left], 0), [left]);
});

test('video canvas dimensions are even, preserve orientation and cap the long side', () => {
  assert.deepEqual(movieSize(800, 600), [800, 600]);
  assert.deepEqual(movieSize(2160, 3840), [720, 1280]);
  assert.deepEqual(movieSize(1920, 1080), [1280, 720]);
  assert.equal(movieSize(593, 807).every(n => n % 2 === 0), true);
  assert.throws(() => movieSize(0, 0));
});

test('cancelled and unsupported requests never open media', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(exportMovie(null, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(movieSupported(), false);
  await assert.rejects(exportMovie(null), /cannot record/);
});
