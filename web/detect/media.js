import { analyzePhoto } from './batch.js';
import { element } from '../studio/ui.js?v=3';
import { createDetector, focusRegion, mergeRegion } from './detector.js?v=3';
import { groupQuality, inspectFace, isBetterFrame } from './quality.js';
import { ensureVideoDuration, sampleFrame, scanVideo, summarize } from './timeline.js';

export const coast = { name: 'Coast trip', demo: './detect/assets/coast' };
export const group = { name: 'City friends', demo: './detect/assets/friends' };
export const sampleVideo = { name: 'Sample clip', type: 'video/mp4', clip: './detect/assets/sample.mp4' };
export const portrait = { name: 'Studio portrait', demo: './studio/assets/demo' };

function surface(source, limit) {
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.min(1, limit / Math.max(width, height));
  const canvas = element('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d', { alpha: false }).drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function report(canvas, faces, time = 0) {
  const quality = faces.map(face => inspectFace(canvas, face));
  return { canvas, faces, time, quality, score: groupQuality(quality), count: faces.length };
}

function ready(video, signal) {
  if (video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    function finish(error) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      video.removeEventListener('error', failed);
      video.removeEventListener('loadeddata', success);
      if (error) reject(error);
      else resolve();
    }
    const timer = setTimeout(() => finish(new Error('Video took too long to open. Try a different file.')), 15000);
    const success = () => finish();
    const failed = () => finish(new Error('This video format cannot be played in your browser.'));
    const cancel = () => finish(signal.reason);
    video.addEventListener('loadeddata', success);
    video.addEventListener('error', failed);
    signal.addEventListener('abort', cancel);
  });
}

export function createMedia({ onFrame, onSource, busy, notice, onTimeline, onPlayback }) {
  const video = element('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  let detector, loadingDetector, sourceTask, scanTask, url;
  let lastSample, lastDraw, lastTime, lastFresh, raf, started;
  let current, frame, best, samples = [], summary;
  // Keep targeted detections attached to this File object only, including in batch exports.
  const areaResults = new WeakMap();
  let pausedForReview = false;
  const prefs = { mirror: true, facing: 'user', deep: true };
  async function model() {
    if (detector) return detector;
    loadingDetector ??= createDetector();
    try { return detector = await loadingDetector; }
    finally { loadingDetector = null; }
  }

  function release() {
    sourceTask?.abort();
    scanTask?.abort();
    scanTask = sourceTask = null;
    cancelAnimationFrame(raf);
    detector?.reset();
    video.onseeked = video.onplay = video.onpause = video.onended = video.onerror = null;
    video.pause();
    if (video.srcObject) {
      for (const track of video.srcObject.getTracks()) {
        track.onended = null;
        track.stop();
      }
      video.srcObject = null;
    }
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    best = undefined;
    pausedForReview = false;
    samples = [];
    summary = null;
    current = frame = null;
  }

  function remember(next) {
    if (isBetterFrame(next, best)) {
      // Only one full-resolution candidate is retained, regardless of session length.
      best = { ...next, canvas: surface(next.canvas, Infinity) };
    }
  }

  function emit() {
    frame.mirror = Boolean(current.live && prefs.mirror);
    onFrame(frame);
    onPlayback();
  }

  function tick(now, force = false) {
    if (!current || scanTask || pausedForReview || !frame) return;
    if (!video.paused || current.live) raf = requestAnimationFrame(tick);
    if (video.seeking || (!force && document.hidden)) return;
    if (video.readyState < 2 || (!force && video.currentTime === lastTime)) {
      if (current.live && now - lastFresh > 700 && frame.faces.length) {
        frame.canvas.getContext('2d').clearRect(0, 0, frame.canvas.width, frame.canvas.height);
        frame = report(frame.canvas, [], (now - started) / 1000);
        emit();
      }
      return;
    }
    if (!force && now - lastDraw < 40) return;
    lastFresh = lastDraw = now;
    lastTime = video.currentTime;
    const time = current.live ? (now - started) / 1000 : lastTime;
    const { canvas } = frame;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const faces = detector.detect(canvas, time * 1000);
      const next = report(canvas, faces, time);
      if (force || now - lastSample >= 200) {
        lastSample = now;
        remember(next);
        if (current.live) {
          samples.push(sampleFrame(faces, time));
          if (samples.length > 1500) samples.shift();
          onTimeline(samples, null);
        }
      }
      frame = next;
      emit();
    } catch (error) {
      console.error(error);
      notice('Tracking stopped. Try reopening this source.');
      open(group);
    }
  }

  function restart() {
    cancelAnimationFrame(raf);
    tick(performance.now(), true);
  }

  async function begin(item, signal) {
    if (item.live) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use HTTPS or localhost for camera access.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: prefs.facing },
        audio: false,
      });
      if (signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        signal.throwIfAborted();
      }
      video.srcObject = stream;
      stream.getVideoTracks()[0].onended = () => {
        if (!signal.aborted) { notice('Camera disconnected.'); open(group); }
      };
      await video.play();
    } else {
      let blob = item;
      if (item.clip) {
        const response = await fetch(item.clip, { signal });
        if (!response.ok) throw new Error('Sample clip unavailable.');
        blob = await response.blob();
        signal.throwIfAborted();
      }
      video.src = url = URL.createObjectURL(blob);
    }
    signal.throwIfAborted();
    await ready(video, signal);
    if (!item.live) await ensureVideoDuration(video, signal);
    signal.throwIfAborted();
    const engine = await model();
    signal.throwIfAborted();
    engine.reset();
    started = lastFresh = performance.now();
    lastDraw = lastSample = lastTime = -1000;
    video.onseeked = () => {
      if (scanTask || signal.aborted) return;
      engine.reset();
      restart();
    };
    video.onplay = restart;
    video.onpause = video.onended = onPlayback;
    video.onerror = () => { notice('Unable to decode this video.'); open(group); };
    return { canvas: surface(video, 1600), faces: [], quality: [] };
  }

  async function open(item) {
    release();
    const task = sourceTask = new AbortController();
    const moving = Boolean(item.live || item.type?.startsWith('video/'));
    busy(item.live ? 'Starting camera…' : item.demo ? 'Opening sample…' : moving ? 'Opening clip…' : 'Detecting faces…');
    try {
      const loaded = moving ? await begin(item, task.signal) : await analyzePhoto(item, { detector: model, deep: prefs.deep, areaResults, signal: task.signal });
      task.signal.throwIfAborted();
      frame = loaded;
      current = { item, moving, live: Boolean(item.live), name: item.name };
      busy('');
      onSource(current);
      if (moving) restart();
      else emit();
    } catch (error) {
      if (task.signal.aborted) return;
      const messages = {
        NotAllowedError: 'Camera access blocked. Allow access in browser settings to try again.',
        NotReadableError: 'Camera unavailable. Close other camera apps and try again.',
        NotFoundError: 'No camera was found.',
        EncodingError: 'Could not decode this photo. Choose another image.',
      };
      notice(messages[error.name] || error.message || 'Could not open this media.');
      if (item !== group) return open(group);
      release();
      busy('');
    }
  }

  async function scanArea(box) {
    if (!current || current.moving || scanTask) return;
    const { canvas, faces } = frame;
    const { width, height } = canvas;
    const task = scanTask = new AbortController();
    const tile = focusRegion(box, width, height);
    const patch = element('canvas');
    patch.width = patch.height = Math.min(768, Math.max(tile.side, 240));
    busy('Searching area…');
    try {
      const engine = await model();
      task.signal.throwIfAborted();
      patch.getContext('2d').drawImage(canvas, tile.x, tile.y, tile.side, tile.side, 0, 0, patch.width, patch.height);
      const found = await engine.scan(patch, { deep: false });
      task.signal.throwIfAborted();
      const merged = mergeRegion(faces, found, box, tile, width, height);
      const added = merged.length - faces.length;
      if (added) {
        areaResults.set(current.item, merged);
        frame = { ...report(canvas, merged), demo: frame.demo };
        emit();
      }
      notice(added ? 'Added ' + added + (added === 1 ? ' face' : ' faces') + ' to this view.' : 'No additional faces found.');
    } catch (error) {
      if (!task.signal.aborted) notice(error.message || 'Could not scan that area.');
    } finally {
      patch.width = 0;
      if (scanTask === task) {
        scanTask = null;
        busy('');
      }
    }
  }

  async function scan() {
    if (!current?.moving || current.live || scanTask) return;
    const task = scanTask = new AbortController();
    const parent = sourceTask;
    const start = video.currentTime;
    const previousBest = best;
    const wasPlaying = !video.paused;
    video.pause();
    cancelAnimationFrame(raf);
    best = undefined;
    busy('Scanning video…');
    try {
      samples = await scanVideo(video, detector, {
        signal: task.signal,
        onProgress(fraction, sample, canvas, faces) {
          busy('Scanning ' + Math.round(fraction * 100) + '%');
          remember(report(canvas, faces, sample.time));
        },
      });
      task.signal.throwIfAborted();
      summary = summarize(samples);
      onTimeline(samples, summary);
    } catch (error) {
      if (parent.signal.aborted) return;
      best = previousBest;
      notice(task.signal.aborted ? 'Scan cancelled' : error.message);
    } finally {
      if (!parent.signal.aborted) {
        scanTask = null;
        detector.reset();
        video.currentTime = start;
        busy('');
        onPlayback();
        if (wasPlaying) video.play().catch(() => notice('Press play to continue.'));
      }
    }
  }

  return {
    open, prefs, scan, scanArea, model, areaResults,
    cancel() {
      if (!scanTask) return open(coast);
      scanTask.abort();
      if (!current?.moving) {
        scanTask = null;
        busy('');
      }
    },
    get current() { return current; },
    get frame() { return frame; },
    get best() { return best; },
    get video() { return video; },
    get samples() { return samples; },
    get summary() { return summary; },
    get paused() { return current?.live ? pausedForReview : video.paused; },
    seek(seconds) {
      if (!current?.moving || current.live || scanTask) return;
      video.currentTime = Math.max(0, Math.min(seconds, video.duration - .001));
    },
    toggle() {
      if (!current?.moving || scanTask) return;
      if (current.live) {
        pausedForReview = !pausedForReview;
        if (pausedForReview) cancelAnimationFrame(raf);
        else restart();
        onPlayback();
      } else if (video.paused) video.play().catch(() => notice('This clip could not play.'));
      else video.pause();
    },
    refresh() { if (current) emit(); },
    destroy() {
      release();
      detector?.close();
      detector = null;
    },
  };
}
