import { element } from '../studio/ui.js?v=3';
import { sampleFrame, summarize, toCSV } from './timeline.js';

export function download(blob, name) {
  const anchor = element('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}

export function saveImage(canvas, name) {
  canvas.toBlob(blob => {
    if (blob) download(blob, name + '.png');
  });
}

export function frameData(frame) {
  const { width, height } = frame.canvas;
  return {
    width, height, time: frame.time, mirroredPreview: !!frame.mirror,
    coordinates: 'Source before mirroring. Centers and sizes are fractions of frame width and height. Angles are in degrees.',
    faces: frame.faces.map((face, i) => ({
      ...face, quality: frame.quality[i],
      points: face.points.map(({ x, y, z }) => ({ x, y, z })),
    })),
  };
}

export function saveReport(media, name, format, full = false) {
  const frames = full ? media.samples : [sampleFrame(media.frame.faces, media.frame.time)];
  if (format === 'csv') {
    download(new Blob([toCSV(frames)], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    return;
  }
  const payload = full ? { summary: media.summary ?? summarize(frames), samples: frames } : frameData(media.frame);
  const json = JSON.stringify(payload, (_, v) => typeof v === 'number' ? Number(v.toFixed(6)) : v);
  download(new Blob([json], { type: 'application/json' }), name + '.json');
}
