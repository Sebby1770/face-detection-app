import { createDetector } from './detector.js?v=3';
import { createMaskHistory, paintMasks } from './masks.js';
import { ensureVideoDuration } from './timeline.js';

export const MAX_MOVIE_SECONDS = 180;
const FPS = 24;
const hiddenMessage = 'Keep this tab visible while exporting video.';

export function movieSupported() {
  return typeof MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function movieSize(width, height) {
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) throw new Error('This file has no video frames.');
  const scale = Math.min(1, 1280 / Math.max(width, height));
  // Some hardware encoders require even dimensions.
  return [width, height].map(size => Math.max(2, Math.round(size * scale / 2) * 2));
}

function canvas(width, height) {
  const result = document.createElement('canvas');
  result.width = width;
  result.height = height;
  return result;
}

function load(video, url, signal) {
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      video.onloadeddata = video.onerror = null;
      if (error) reject(error);
      else resolve();
    }
    const cancel = () => finish(signal.reason);
    const timeout = setTimeout(() => finish(new Error('Video took too long to load.')), 15000);
    signal.addEventListener('abort', cancel);
    video.onloadeddata = () => finish();
    video.onerror = () => finish(new Error('Could not decode this video.'));
    video.src = url;
  });
}

// Only the output canvas is recorded. Neither the decoder nor the intermediate
// canvas is ever attached to the stream, including when detection fails.
function record(video, detector, settings, signal, onProgress) {
  const size = movieSize(video.videoWidth, video.videoHeight);
  const raw = canvas(...size), masked = canvas(...size), output = canvas(...size);
  const source = raw.getContext('2d', { alpha: false });
  const composite = masked.getContext('2d', { alpha: false });
  const safe = output.getContext('2d', { alpha: false });
  const history = createMaskHistory();
  const options = {
    maskStyle: settings.maskStyle, padding: settings.padding,
    manual: settings.manual?.map(box => ({ ...box })), tile: canvas(6, 6),
  };
  let previous = -Infinity;
  function render() {
    const time = video.currentTime;
    source.drawImage(video, 0, 0, ...size);
    const faces = history(detector.detect(raw, time * 1000), time);
    composite.drawImage(raw, 0, 0);
    paintMasks(composite, raw, faces, options);
    safe.drawImage(masked, 0, 0);
    previous = time;
    onProgress?.(Math.min(.99, time / video.duration));
  }

  render();
  signal.throwIfAborted();
  const stream = output.captureStream(FPS);
  const chunks = [];
  const listeners = new AbortController();
  let recorder, animation, watchdog, finishTimer;
  return new Promise((resolve, reject) => {
    recorder = new MediaRecorder(stream, { videoBitsPerSecond: 3_000_000 });
    let completed = false;
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => reject(new Error('The browser could not encode this video.'));
    recorder.onstop = () => {
      if (!completed || !chunks.length) return reject(new Error('Video export stopped early.'));
      const type = chunks[0].type || recorder.mimeType;
      resolve({ blob: new Blob(chunks, { type }), extension: type.includes('mp4') ? 'mp4' : 'webm' });
    };
    function tick() {
      try {
        if (video.readyState >= 2 && video.currentTime - previous >= 1 / FPS) render();
        animation = requestAnimationFrame(tick);
      } catch (error) { reject(error); }
    }
    video.onerror = () => reject(new Error('Could not decode a video frame.'));
    video.onended = () => {
      cancelAnimationFrame(animation);
      // Give the final composite a chance to reach the canvas stream.
      finishTimer = setTimeout(() => {
        if (recorder.state === 'inactive') return reject(new Error('Video recording stopped early.'));
        completed = true;
        recorder.stop();
      }, 1000 / FPS);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) reject(new Error(hiddenMessage));
    }, { signal: listeners.signal });
    signal.addEventListener('abort', () => reject(signal.reason), { signal: listeners.signal });
    watchdog = setTimeout(() => reject(new Error('Video export timed out. Try a shorter clip.')),
      (video.duration * 1.5 + 15) * 1000);
    recorder.start(1000);
    safe.drawImage(masked, 0, 0);
    video.play().catch(reject);
    animation = requestAnimationFrame(tick);
  }).finally(() => {
    listeners.abort();
    cancelAnimationFrame(animation);
    clearTimeout(watchdog);
    clearTimeout(finishTimer);
    video.onended = video.onerror = null;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach(track => track.stop());
    for (const c of [raw, masked, output]) c.width = c.height = 1;
  });
}

/** Render the entire file, with no audio or per-face reveals. Returns no
 * partial file on interruption. The preview playhead and detector stay intact. */
export async function exportMovie(item, { settings = {}, signal = new AbortController().signal, onProgress } = {}) {
  signal.throwIfAborted();
  if (!movieSupported()) throw new Error('This browser cannot record a masked video.');
  if (document.hidden) throw new Error(hiddenMessage);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = video.playsInline = true;
  let blob = item;
  if (item.clip) {
    const response = await fetch(item.clip, { signal, mode: 'same-origin' });
    if (!response.ok) throw new Error('Could not open the sample clip.');
    blob = await response.blob();
  }
  if (!(blob instanceof Blob)) throw new Error('Choose a video file first.');
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  let detector;
  try {
    await load(video, url, signal);
    const duration = await ensureVideoDuration(video, signal);
    if (duration > MAX_MOVIE_SECONDS) throw new Error('Choose a clip of three minutes or less.');
    signal.throwIfAborted();
    detector = await createDetector();
    signal.throwIfAborted();
    if (document.hidden) throw new Error(hiddenMessage);
    const result = await record(video, detector, settings, signal, onProgress);
    signal.throwIfAborted();
    onProgress?.(1);
    return result;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    detector?.close();
  }
}
