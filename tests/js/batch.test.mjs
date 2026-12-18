import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { createArchive } from '../../web/detect/archive.js';
import { analyzeBatch, batchCSV, exportBatch, reviewPhotos } from '../../web/detect/batch.js';

const records = [
  { name: 'shot_10', count: 1, score: 95, quality: [{ score: 95, eyes: 90 }] },
  { name: 'shot_2', count: 2, score: 64, quality: [{ score: 90, eyes: 90 }, { score: 53, eyes: 35 }] },
  { name: 'shot_3', count: 0, score: 0, quality: [], error: 'Cannot decode this photo.' },
  { name: 'shot_4', count: 0, score: 0, quality: [] },
  { name: 'shot_5', count: 2, score: 82, quality: [{ score: 82, eyes: 95 }, { score: 82, eyes: 80 }] },
];
const names = options => reviewPhotos(records, options).map(r => r.name);

test('review preserves source order and can rank by group size or quality', () => {
  assert.deepEqual(names(), ['shot_5', 'shot_2', 'shot_10', 'shot_4', 'shot_3']);
  assert.deepEqual(names({ sort: 'name' }), ['shot_2', 'shot_3', 'shot_4', 'shot_5', 'shot_10']);
  assert.deepEqual(names({ sort: 'quality', filter: 'faces' }), ['shot_10', 'shot_5', 'shot_2']);
  assert.deepEqual(names({ sort: 'original' }), ['shot_10', 'shot_2', 'shot_3', 'shot_4', 'shot_5']);
});

test('review distinguishes failures, valid empty frames, groups and possible blinks', () => {
  assert.deepEqual(names({ filter: 'empty' }), ['shot_4']);
  assert.deepEqual(names({ filter: 'errors' }), ['shot_3']);
  assert.deepEqual(names({ filter: 'group' }), ['shot_5', 'shot_2']);
  assert.deepEqual(names({ filter: 'blink' }), ['shot_2']);
});

test('CSV neutralizes spreadsheet formulas and preserves one row per file', async () => {
  const dangerous = ['=1+1', '  @x', '\t+cmd', '\n-1', '\u200B＠bad'];
  for (const name of dangerous) {
    const csv = batchCSV([{ ...records[0], name }]);
    assert.ok(csv.split('\r\n')[1].startsWith('"\''));
  }
  const csv = batchCSV([{ ...records[1], name: '1,\r\n"two".jpg', width: 640, height: 480 }, records[2]]);
  assert.equal(csv.split('\r\n').length, 4);
  assert.match(csv, /"1,  ""two"".jpg",ok,640,480,2,64,1,53\r\n/);
  assert.match(csv, /"shot_3","Cannot decode this photo\.",,,,,,\r\n$/);
  const result = await exportBatch(records, 'csv');
  assert.equal(await result.blob.text(), batchCSV(records));
});

test('invalid sources do not stop a batch or get exported as empty photos', async () => {
  const items = [{ type: 'image/svg+xml', name: 'blocked.svg' }, { type: 'video/mp4', name: 'clip.mp4' }];
  const progress = [];
  const result = await analyzeBatch(items, { onProgress: (i, n, r) => progress.push([i, n, r.item]) });
  assert.ok(result.every(r => r.error && !r.thumbnail && !r.faces.length));
  assert.deepEqual(progress, [[1, 2, items[0]], [2, 2, items[1]]]);
  await assert.rejects(exportBatch(result, 'blur'), /No readable/);
  await assert.rejects(exportBatch([records[3]], 'crops'), /No detected/);
  await assert.rejects(exportBatch(records, 'unknown'), /Unknown export/);
});

test('analysis yields progress in order, releases frame pixels and stops on cancellation', async t => {
  const frames = [];
  let models = 0;
  const detector = async () => {
    models++;
    return {
      async scan(canvas, { deep }) {
        frames.push(canvas);
        assert.equal(deep, false);
        return [];
      },
      reset() {},
    };
  };
  // Simulate decoding an image larger than the analysis resolution.
  globalThis.Image = class {
    naturalWidth = 5760;
    naturalHeight = 2880;
    async decode() {}
  };
  globalThis.document = { createElement: () => ({
    getContext: () => ({ drawImage() {} }),
    toDataURL() { return this.width + 'x' + this.height; },
  }) };
  t.after(() => { delete globalThis.Image; delete globalThis.document; });
  const photo = new File(['demo'], 'group.jpg', { type: 'image/jpeg' });
  const result = await analyzeBatch([photo, photo], { detector, deep: false });
  assert.equal(models, 1);
  assert.equal(result.length, 2);
  assert.equal(result[0].width, 2880);
  assert.equal(result[0].height, 1440);
  assert.equal(result[0].thumbnail, '600x300');
  assert.ok(frames.every(frame => frame.width === 0));
  assert.ok(!('canvas' in result[0]));

  const controller = new AbortController();
  const options = { detector, deep: false, signal: controller.signal, onProgress: () => controller.abort() };
  await assert.rejects(analyzeBatch([photo, photo], options), { name: 'AbortError' });
  assert.equal(frames.length, 3);
  await assert.rejects(exportBatch(result, 'csv', options), { name: 'AbortError' });
});

test('ZIP directory, offsets, CRC and stored UTF-8 filenames match payloads', async () => {
  const archive = createArchive();
  const entries = [['001-été.png', Buffer.from([0, 255, 1, 2])], ['002-face.png', Buffer.from('123456789')]];
  for (const [name, data] of entries) await archive.add(name, new Blob([data]));
  const zip = Buffer.from(await archive.finish().arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), entries.length);
  let central = zip.readUInt32LE(end + 16);
  assert.equal(central + zip.readUInt32LE(end + 12), end);
  for (const [name, data] of entries) {
    assert.equal(zip.readUInt32LE(central), 0x02014b50);
    const offset = zip.readUInt32LE(central + 42);
    assert.equal(zip.readUInt32LE(offset), 0x04034b50);
    assert.equal(zip.readUInt16LE(offset + 6), 0x0800);
    assert.equal(zip.readUInt16LE(offset + 8), 0);
    assert.equal(zip.readUInt32LE(offset + 14), crc32(data));
    assert.equal(zip.readUInt32LE(central + 16), crc32(data));
    assert.equal(zip.readUInt32LE(offset + 18), data.length);
    const length = zip.readUInt16LE(central + 28);
    const start = offset + 30 + length;
    assert.equal(zip.toString('utf8', central + 46, central + 46 + length), name);
    assert.equal(zip.toString('utf8', offset + 30, start), name);
    assert.deepEqual(zip.subarray(start, start + data.length), data);
    central += 46 + length;
  }
  assert.equal(central, end);
});

test('ZIP refuses unsafe names, collisions and oversized archives before reading the payload', async () => {
  const archive = createArchive();
  await archive.add('a.png', new Blob());
  for (const name of ['', '../bad', '..\\bad', 'a/b', '.', '..', 'A.PNG', 'bad\0name']) {
    await assert.rejects(archive.add(name, new Blob()), /filename/);
  }
  await assert.rejects(archive.add('too-big.png', { size: 256 * 1024 * 1024 }), /limit/);
});
