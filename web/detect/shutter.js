import { $, element, icon } from '../studio/ui.js?v=3';
import { MAX_FACES } from './detector.js?v=3';

const defaults = { count: 1, seconds: 1, eyes: true, smile: false, steady: true };

// Wait for all requested conditions on the same frame. Using the more closed
// eye catches winks while allowing a little squint from a wide smile.
function checkGroup(faces, { count, eyes, smile }) {
  if (!faces.length) return 'Step into view';
  if (faces.length < count) return 'Bring everyone into view';
  if (faces.length > count) return 'Extra face in view';
  for (const f of faces) {
    const who = count > 1 ? 'Face ' + String(f.id).padStart(2, '0') + ' · ' : '';
    if (f.x < f.width / 2 || f.x > 1 - f.width / 2 || f.y < f.height / 2 || f.y > 1 - f.height / 2) {
      return who + 'Move into frame';
    }
    if (eyes && Math.max(f.blinkLeft, f.blinkRight) >= .62) return who + 'Open both eyes';
    if (smile && f.smile < .45) return who + 'Smile';
  }
}

// Compare positions in face widths and heights to the beginning of the hold.
// Frame-to-frame differences alone would miss slow drift.
function moved(face, anchor) {
  const dx = (face.x - anchor.x) / anchor.width;
  const dy = (face.y - anchor.y) / anchor.height;
  return Math.hypot(dx, dy) > .16 ||
    Math.abs(face.width / anchor.width - 1) > .18 ||
    Math.abs(face.height / anchor.height - 1) > .18;
}

// One countdown per explicit start. Only fresh observations in camera time
// can advance it, so a frozen stream cannot trigger a photo in the background.
export function createCountdown(options = {}) {
  const settings = { ...defaults, ...options };
  let anchor, start, previous, samples, done = false;
  return function observe({ faces, time }) {
    if (done) return;
    const cue = Number.isFinite(time) ? checkGroup(faces, settings) : 'Waiting for camera';
    if (cue) {
      anchor = null;
      return { cue, progress: 0 };
    }
    if (!anchor || time < previous || time - previous > .65 ||
        faces.some(f => !anchor.has(f.id) || (settings.steady && moved(f, anchor.get(f.id))))) {
      anchor = new Map(faces.map(({ id, x, y, width, height }) => [id, { x, y, width, height }]));
      start = time;
      samples = 1;
    } else if (time > previous) samples++;
    previous = time;
    const elapsed = time - start;
    const remaining = Math.ceil(settings.seconds - elapsed);
    done = samples >= 3 && remaining <= 0;
    return {
      cue: settings.steady ? 'Hold steady' : 'Get ready',
      progress: Math.min(1, elapsed / settings.seconds),
      seconds: Math.max(1, remaining),
      capture: done,
    };
  };
}

export function createShutter({ media, panel, onCapture }) {
  const overlay = $('shutter');
  overlay.setAttribute('aria-label', 'Smart shutter');
  const ring = element('span', 'shutter-ring');
  ring.setAttribute('aria-hidden', 'true');
  const status = element('div');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  const count = element('small');
  const cue = element('strong');
  const cancel = element('button', '', 'Stop');
  cancel.setAttribute('aria-label', 'Stop smart shutter');
  cancel.onclick = stop;
  status.append(count, cue);
  overlay.append(ring, status, cancel);

  let settings, observe, source, trigger;

  function stop() {
    if (!observe) return;
    observe = source = null;
    document.removeEventListener('visibilitychange', stop);
    window.removeEventListener('pagehide', stop);
    if (document.activeElement === cancel) trigger?.focus({ preventScroll: true });
    overlay.hidden = true;
  }

  function setup() {
    stop();
    if (!media.current?.live) return;
    const camera = media.current;
    const next = { ...defaults, count: Math.max(1, media.frame.faces.length), ...settings };
    trigger = document.activeElement;
    const ui = panel('Smart shutter', 'camera');
    ui.note('Add one photo to your media tray when everyone is ready. The timer restarts if a condition changes.');
    const sizes = Array.from({ length: MAX_FACES }, (_, i) => [i + 1, i + 1]);
    ui.select('People in frame', next.count, Object.fromEntries(sizes), value => { next.count = Number(value); });
    ui.toggle('Wait for open eyes', next.eyes, on => { next.eyes = on; });
    ui.toggle('Wait for smiles', next.smile, on => { next.smile = on; });
    ui.toggle('Wait for steady faces', next.steady, on => { next.steady = on; });
    ui.segments('Countdown', next.seconds, { 1: '1 s', 2: '2 s', 3: '3 s', 5: '5 s' },
      value => { next.seconds = Number(value); });
    ui.button(media.paused ? 'Resume and start shutter' : 'Start shutter', () => {
      $('dialog').close();
      if (camera !== media.current || document.hidden) return;
      if (media.paused) media.toggle();
      if (camera !== media.current) return;
      source = camera;
      settings = next;
      observe = createCountdown(settings);
      ring.innerHTML = icon('camera');
      ring.style.setProperty('--fill', '0%');
      count.textContent = 'Smart shutter';
      cue.textContent = 'Looking for faces';
      overlay.hidden = false;
      cancel.focus({ preventScroll: true });
      overlay.scrollIntoView({ block: 'nearest' });
      document.addEventListener('visibilitychange', stop);
      window.addEventListener('pagehide', stop);
    }, true).classList.add('shutter-start');
  }

  function update(frame) {
    if (!observe) return;
    if (source !== media.current || media.paused || document.hidden || document.querySelector('dialog[open]')) return stop();
    const result = observe(frame);
    if (result.capture) {
      stop();
      onCapture(frame);
      return;
    }
    // Keep the live region quiet between changes in guidance.
    const label = frame.faces.length + ' of ' + settings.count + ' in frame';
    const message = result.seconds ? result.cue + ' · ' + result.seconds + ' s' : result.cue;
    if (count.textContent !== label) count.textContent = label;
    if (cue.textContent !== message) cue.textContent = message;
    if (result.seconds) {
      if (ring.textContent !== String(result.seconds)) ring.textContent = result.seconds;
    } else if (!ring.firstElementChild) ring.innerHTML = icon('camera');
    ring.style.setProperty('--fill', Math.round(result.progress * 100) + '%');
  }
  return { setup, update, stop, get active() { return Boolean(observe); } };
}
