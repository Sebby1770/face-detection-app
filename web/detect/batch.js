import { createArchive } from './archive.js';
import { composite, crop, number } from './preview.js?v=3';
import { groupQuality, inspectFace } from './quality.js';

function surface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function scaled(image, limit) {
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  const scale = Math.min(1, limit / Math.max(w, h));
  const canvas = surface(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Use the same size, browser orientation and first frame for review and export. */
export async function decodePhoto(item, signal) {
  signal?.throwIfAborted();
  if (!item.demo && (!item.type.startsWith('image/') || item.type === 'image/svg+xml')) {
    throw new Error('Choose a photo supported by this browser.');
  }
  const image = new Image();
  const url = item.demo ? item.demo + '.webp' : URL.createObjectURL(item);
  const cancel = () => image.removeAttribute('src');
  signal?.addEventListener('abort', cancel);
  try {
    image.src = url;
    await image.decode();
    signal?.throwIfAborted();
    return scaled(image, 2880);
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (!item.demo) URL.revokeObjectURL(url);
  }
}

async function detect(item, canvas, { detector, signal, deep = true }) {
  if (item.demo) {
    const response = await fetch(item.demo + '.json', { signal });
    if (!response.ok) throw new Error('Sample unavailable.');
    const data = await response.json();
    return Array.isArray(data) ? data : [{ ...data, id: 1 }];
  }
  const engine = typeof detector === 'function' ? await detector() : detector;
  signal?.throwIfAborted();
  const cancel = () => engine.reset();
  signal?.addEventListener('abort', cancel);
  try {
    return await engine.scan(canvas, { deep });
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

/** Provide a detector or an async factory. The samples need neither. */
export async function analyzePhoto(item, options = {}) {
  const canvas = await decodePhoto(item, options.signal);
  try {
    const faces = options.areaResults?.get(item) ?? await detect(item, canvas, options);
    options.signal?.throwIfAborted();
    const quality = faces.map(face => inspectFace(canvas, face));
    return { canvas, faces, quality, count: faces.length, score: groupQuality(quality), time: 0, demo: !!item.demo };
  } catch (error) {
    canvas.width = 0;
    throw error;
  }
}

/** Sequentially analyze stills. Only small JPEGs and measurements survive each iteration. */
export async function analyzeBatch(items, { detector, deep, areaResults, signal, onProgress } = {}) {
  const records = [];
  let engine;
  const getEngine = () => engine ??= typeof detector === 'function' ? detector() : detector;
  signal?.throwIfAborted();
  for (const item of items) {
    let frame, record;
    try {
      frame = await analyzePhoto(item, { detector: getEngine, deep, areaResults, signal });
      const { canvas, faces, quality, count, score } = frame;
      const thumbnail = scaled(canvas, 600).toDataURL('image/jpeg', .91);
      record = { item, name: item.name, width: canvas.width, height: canvas.height,
        faces, quality, count, score, thumbnail, error: '' };
    } catch (error) {
      signal?.throwIfAborted();
      record = { item, name: item.name, width: 0, height: 0, faces: [], quality: [], count: 0, score: 0,
        thumbnail: '', error: error.name === 'EncodingError' ? 'Cannot decode this photo.' : error.message || 'Analysis failed.' };
    } finally {
      if (frame) frame.canvas.width = 0;
    }
    records.push(record);
    onProgress?.(records.length, items.length, record);
    signal?.throwIfAborted();
  }
  return records;
}

const blinkCount = record => record.quality.filter(q => q.eyes < 50).length;

/** Sort a copy. A failed decode is distinct from a valid photo with zero faces. */
export function reviewPhotos(records, { sort = 'best', filter = 'all' } = {}) {
  const matches = records.filter(record => {
    if (filter === 'all') return true;
    if (record.error) return filter === 'errors';
    switch (filter) {
      case 'faces': return record.count > 0;
      case 'group': return record.count >= 2;
      case 'empty': return record.count === 0;
      case 'blink': return blinkCount(record) > 0;
      default: return false;
    }
  });
  if (sort === 'original') return matches;
  return matches.sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, undefined, { numeric: true });
    if (!!a.error !== !!b.error) return a.error ? 1 : -1;
    if (sort === 'quality') return b.score - a.score || b.count - a.count;
    return b.count - a.count || b.score - a.score;
  });
}

function csvText(value) {
  // Quoting alone does not prevent formulas from executing in spreadsheets.
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ');
  const guard = /^\s*[=+\-@＝＋－＠]/u.test(text) ? "'" : '';
  return '"' + guard + text.replaceAll('"', '""') + '"';
}

export function batchCSV(records) {
  const rows = ['file,status,width_px,height_px,faces,shot_score,possible_blinks,lowest_face_score'];
  for (const record of records) {
    const { name, error, width, height, count, score, quality } = record;
    rows.push([csvText(name), error ? csvText(error) : 'ok',
      error ? '' : width, error ? '' : height, error ? '' : count, count ? score : '',
      count ? blinkCount(record) : '', count ? Math.min(...quality.map(q => q.score)) : ''].join(','));
  }
  return rows.join('\r\n') + '\r\n';
}

async function encode(canvas) {
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('This browser could not save the image.');
    return blob;
  } finally {
    canvas.width = 0;
  }
}

const pageSize = 12;

function shortName(ctx, name, width) {
  const parts = Array.from(name.replace(/[\p{Cc}\p{Cf}]/gu, ' '));
  if (ctx.measureText(parts.join('')).width <= width) return parts.join('');
  const tail = '…' + parts.splice(-7).join('');
  while (parts.length && ctx.measureText(parts.join('') + tail).width > width) parts.pop();
  return parts.join('') + tail;
}

// Three columns, up to four rows. Fit the whole source, including faces near the edges.
async function sheet(records, start, { signal, onProgress }) {
  const page = records.slice(start, start + pageSize);
  const canvas = surface(1920, 174 + Math.ceil(page.length / 3) * 507);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f5f7fa';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#172138';
  ctx.font = '700 49px sans-serif';
  ctx.fillText('Faces', 60, 88);
  ctx.fillStyle = '#47576e';
  ctx.font = '32px sans-serif';
  ctx.fillText('Contact sheet', 242, 87);
  ctx.textAlign = 'right';
  ctx.fillText('Page ' + (start / pageSize + 1) + ' of ' + Math.ceil(records.length / pageSize), 1860, 87);
  ctx.textAlign = 'left';
  for (const [i, record] of page.entries()) {
    signal?.throwIfAborted();
    const x = 60 + (i % 3) * 612, y = 144 + Math.floor(i / 3) * 507;
    ctx.fillStyle = '#e4e9f1';
    ctx.fillRect(x, y, 576, 384);
    if (!record.error) {
      const photo = new Image();
      photo.src = record.thumbnail;
      await photo.decode();
      const scale = Math.min(576 / photo.width, 384 / photo.height);
      const width = photo.width * scale, height = photo.height * scale;
      ctx.drawImage(photo, x + (576 - width) / 2, y + (384 - height) / 2, width, height);
    }
    ctx.fillStyle = '#172138';
    ctx.font = '600 26px sans-serif';
    ctx.fillText(shortName(ctx, record.name, 576), x, y + 424);
    ctx.fillStyle = record.error ? '#ac3131' : '#47576e';
    ctx.font = '24px sans-serif';
    const count = record.count + (record.count === 1 ? ' face' : ' faces');
    const score = record.count ? '    ·    Shot ' + record.score + '/100' : '';
    ctx.fillText(record.error ? 'Analysis failed' : count + score, x, y + 460);
    onProgress?.(start + i + 1, records.length);
  }
  signal?.throwIfAborted();
  return encode(canvas);
}

function exportLabel(kind, style) {
  return kind === 'blur' && ['solid', 'pixelate'].includes(style) ? style : kind;
}

async function imageFiles(archive, record, kind, index, { signal, masks, padding = .28, maskStyle = 'blur' }) {
  const canvas = await decodePhoto(record.item, signal);
  try {
    if (canvas.width !== record.width || canvas.height !== record.height) {
      throw new Error('Image size changed. Scan the photos again.');
    }
    const frame = { canvas, faces: record.faces };
    const stem = Array.from(record.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_.-]+/gu, '-')).slice(0, 48).join('');
    const prefix = String(index + 1).padStart(3, '0') + '-' + (stem || 'photo');
    if (kind === 'crops') {
      for (const face of record.faces) {
        signal?.throwIfAborted();
        await archive.add(prefix + '-face-' + number(face.id) + '.png', await encode(crop(frame, face)));
      }
    } else {
      // Never inherit reveals from a different photo. No detections masks the whole image.
      const dest = surface(canvas.width, canvas.height);
      composite(dest, frame, kind, { tile: surface(6, 6), padding, maskStyle, manual: masks?.get(record.item) ?? [], revealed: new Set() });
      await archive.add(prefix + '-' + exportLabel(kind, maskStyle) + '.png', await encode(dest));
    }
  } finally {
    canvas.width = 0;
  }
}

/** Export in display order. Returns {blob, name} for the caller's download action.
 * CSV and sheets retain failures. Image ZIPs skip them and never store the source file.
 */
export async function exportBatch(records, kind, options = {}) {
  const { signal, onProgress } = options;
  signal?.throwIfAborted();
  if (!records.length) throw new Error('Select photos to export.');
  if (kind === 'csv') {
    const blob = new Blob(['\uFEFF', batchCSV(records)], { type: 'text/csv;charset=utf-8' });
    return { blob, name: 'faces-review.csv' };
  }
  const archive = createArchive();
  if (kind === 'sheet') {
    for (let i = 0; i < records.length; i += pageSize) {
      const blob = await sheet(records, i, options);
      signal?.throwIfAborted();
      if (records.length <= pageSize) return { blob, name: 'faces-contact-sheet.png' };
      await archive.add('sheet-' + number(i / pageSize + 1) + '.png', blob);
    }
  } else {
    if (!['boxes', 'blur', 'crops'].includes(kind)) throw new Error('Unknown export type.');
    const valid = records.filter(r => !r.error && (kind !== 'crops' || r.count));
    if (!valid.length) throw new Error(kind === 'crops' ? 'No detected faces to crop.' : 'No readable photos to export.');
    for (const [i, record] of valid.entries()) {
      signal?.throwIfAborted();
      await imageFiles(archive, record, kind, i, options);
      onProgress?.(i + 1, valid.length);
    }
  }
  signal?.throwIfAborted();
  return { blob: archive.finish(), name: 'faces-' + exportLabel(kind, options.maskStyle) + '.zip' };
}
