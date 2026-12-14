import { $, clamp, controls, element, icon } from './ui.js';
import { particles } from './particles.js';
import { createTracker } from './tracker.js';
import { createMesh, showPose } from './mesh.js';
import { createSpatial } from './spatial.js';
import { createVisuals } from './visuals.js';
import { createCoach } from './coaching.js';
import { createHands, createShield } from './interaction.js';
import { createCapture } from './capture.js';

function legacyLink() {
  if (['#redact', '#attendance'].includes(location.hash)) location.replace('./redact.html' + location.hash);
}
legacyLink();
window.addEventListener('hashchange', legacyLink);
for (const node of document.querySelectorAll('[data-icon]')) node.outerHTML = icon(node.dataset.icon);

const modes = {
  mesh: ['Mesh', 'Face mesh', 'scan-face', createMesh],
  effects: ['Effects', 'Creator effects', 'sparkles', createVisuals],
  tryon: ['Try-on', 'Virtual try-on', 'glasses', createVisuals],
  synth: ['Synth', 'Face synth', 'audio-lines', createSpatial],
  parallax: ['Parallax', '3D parallax', 'box', createSpatial],
  hands: ['Controls', 'Hands-free control', 'mouse-pointer-2', createHands],
  focus: ['Focus', 'Focus coach', 'heart-pulse', createCoach],
  trainer: ['Trainer', 'Poker trainer', 'spade', createCoach],
  shield: ['Shield', 'Privacy shield', 'shield-check', createShield],
  framing: ['Framing', 'Auto framing', 'focus', createVisuals],
};
const instances = new Map();
const canvas = $('output');
const ctx = canvas.getContext('2d', { alpha: false });
const video = $('video');
const frame = document.createElement('canvas');
const snapshot = frame.getContext('2d', { alpha: false });
const pointer = { x: .5, y: .5 };
const showParticles = particles($('particles'));
showParticles(true);
const capture = createCapture(canvas, toast);
const dialog = $('dialog');
let mode, active, source, faces = [], tracker, pendingStream;
let demo, demoFace, generation = 0, loading = false, lastVideoTime, lastPose = 0;
let lastFrameTime = 0;
let mirrored = true, dust = true, facing = 'user', toastTimer, lastDraw = 0;

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3800);
}

function banner(message) {
  if ($('banner').textContent !== message) $('banner').textContent = message;
  $('banner').hidden = !message;
}

for (const [id, [label, title, glyph]] of Object.entries(modes)) {
  const button = element('button');
  button.title = title;
  button.dataset.mode = id;
  button.innerHTML = icon(glyph) + label;
  button.onclick = () => {
    if (mode !== id) mount(id);
    if ($('modes').scrollWidth > $('modes').clientWidth) {
      $('modes').scrollLeft = button.offsetLeft - ($('modes').clientWidth - button.clientWidth) / 2;
    }
  };
  $('modes').append(button);
}

function mount(id, reset = false) {
  capture.stop();
  active?.dispose?.();
  banner('');
  mode = id;
  const [, title, glyph, create] = modes[mode];
  if (reset || !instances.has(mode)) instances.set(mode, create());
  active = instances.get(mode);
  for (const button of $('modes').children) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  $('mode-title').innerHTML = icon(glyph) + title;
  const root = $('options');
  root.className = mode;
  root.replaceChildren();
  $('controls').scrollTop = 0;
  $('pose').hidden = mode !== 'mesh';
  $('mirror').hidden = mode === 'parallax';
  active.mount(mode, controls(root, { demo: source !== frame, stage: $('stage'), pointer, toast, banner }));
  lastPose = -Infinity;
  draw(performance.now());
}

function draw(now) {
  if (!source || !active) return;
  const flip = mirrored && mode !== 'parallax';
  ctx.save();
  if (flip) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  try {
    active.frame(ctx, source, faces[0], now, flip, faces);
  } finally {
    ctx.restore();
  }
  if (now - lastPose > 100) {
    if (mode === 'mesh') showPose(faces[0], flip);
    const count = faces.length;
    $('face-count').textContent = count ? count + (count === 1 ? ' face' : ' faces') : 'No face';
    $('point-count').textContent = count && mode === 'mesh' ? faces[0].points.length * count + ' landmarks' : '';
    lastPose = now;
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!source || now - lastDraw < 1000 / 32) return;
  lastDraw = now;
  try {
    if (source === frame && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      // Track and composite the same pixels, including when the camera is faster than inference.
      lastVideoTime = video.currentTime;
      lastFrameTime = now;
      snapshot.drawImage(video, 0, 0);
      faces = tracker.detect(frame, now);
    }
    // Frozen cameras must not advance coaching, leave the shield open or hold a note.
    if (source === frame && now - lastFrameTime > 500) faces = [];
    if (source === frame || capture.recording || !['mesh', 'tryon'].includes(mode)) draw(now);
  } catch (error) {
    console.error(error);
    if (source === frame) {
      switchToDemo();
      toast('Camera stopped because tracking failed.');
    } else {
      mount('mesh');
      toast('This mode is unavailable in your browser.');
    }
  }
}

function stopInput() {
  generation++;
  capture.stop();
  pendingStream?.getTracks().forEach(track => track.stop());
  pendingStream = null;
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  tracker?.close();
  tracker = null;
  frame.width = 1;
  lastVideoTime = -1;
  faces = [];
  source = null;
  loading = false;
}

function setInput(next, detected, name) {
  source = next;
  faces = detected;
  canvas.classList.toggle('fit', next !== demo && (next.width < next.height || next.width > next.height * 2));
  canvas.width = source.width;
  canvas.height = source.height;
  loading = false;
  $('record').disabled = !(canvas.captureStream && window.MediaRecorder);
  $('capture').disabled = false;
  $('source-name').textContent = name;
  const live = source === frame;
  $('stage').classList.add('ready');
  $('camera').classList.toggle('live', live);
  $('camera').innerHTML = live ? icon('video-off') + 'Stop camera' : icon('video') + 'Start camera';
  mount(mode ?? 'mesh');
}

function switchToDemo() {
  stopInput();
  if (demoFace) setInput(demo, [demoFace], 'Demo image');
}

async function openInput(file) {
  if (loading || !demoFace) return;
  switchToDemo();
  const request = generation;
  loading = true;
  $('camera').innerHTML = icon('x') + 'Cancel';
  $('record').disabled = $('capture').disabled = true;
  $('source-name').textContent = file ? 'Opening image…' : 'Starting camera…';
  let stream, local;
  try {
    if (!file) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use HTTPS or localhost to start the camera.');
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
      });
      if (generation !== request) return;
      pendingStream = stream;
    }
    local = await createTracker();
    if (generation !== request) return;
    if (file) {
      const photo = new Image();
      photo.src = URL.createObjectURL(file);
      try { await photo.decode(); } finally { URL.revokeObjectURL(photo.src); }
      if (generation !== request) return;
      const input = document.createElement('canvas');
      const scale = Math.min(1, 1920 / Math.max(photo.naturalWidth, photo.naturalHeight));
      input.width = Math.max(1, Math.round(photo.naturalWidth * scale));
      input.height = Math.max(1, Math.round(photo.naturalHeight * scale));
      input.getContext('2d').drawImage(photo, 0, 0, input.width, input.height);
      const detected = local.detect(input);
      setInput(input, detected, 'Local image');
      if (!detected.length) toast('No face found. Try a clear, front-facing portrait.');
      return;
    }
    video.srcObject = stream;
    await video.play();
    if (generation !== request) return;
    frame.width = video.videoWidth;
    frame.height = video.videoHeight;
    snapshot.drawImage(video, 0, 0);
    const detected = local.detect(frame);
    lastFrameTime = performance.now();
    stream.getVideoTracks()[0].onended = () => {
      if (generation === request) { switchToDemo(); toast('Camera disconnected'); }
    };
    tracker = local;
    local = null;
    pendingStream = null;
    setInput(frame, detected, 'Live camera');
  } catch (error) {
    if (request !== generation) return;
    switchToDemo();
    if (error.name === 'NotAllowedError') toast('Camera blocked. Allow camera access in your browser, then try again.');
    else if (error.name === 'NotFoundError') toast('No camera found. Try opening an image instead.');
    else if (error.name === 'NotReadableError') toast('Camera unavailable. Close other camera apps and try again.');
    else if (error.name === 'EncodingError') toast('Choose a readable JPEG, PNG or WebP image.');
    else toast('Could not start tracking. ' + error.message);
  } finally {
    if (stream && video.srcObject !== stream) stream.getTracks().forEach(track => track.stop());
    local?.close();
  }
}

$('camera').onclick = () => loading || source === frame ? switchToDemo() : openInput();
$('file').onchange = event => {
  const [file] = event.target.files;
  if (file) openInput(file);
  event.target.value = '';
};
$('reset').onclick = () => { mount(mode, true); toast('Mode reset'); };
$('record').onclick = () => capture.toggle(active?.audioStream?.());
$('mirror').onclick = () => {
  mirrored = !mirrored;
  $('mirror').setAttribute('aria-pressed', mirrored);
  lastPose = -Infinity;
  draw(performance.now());
  toast(mirrored ? 'Mirror on' : 'Mirror off');
};
// Static portraits only need to be redrawn when an overlay setting changes.
for (const event of ['input', 'change', 'submit', 'click']) {
  $('options').addEventListener(event, () => {
    if (source !== frame && ['mesh', 'tryon'].includes(mode)) draw(performance.now());
  });
}

$('expand').onclick = () => {
  const on = document.body.classList.toggle('expanded');
  document.body.classList.remove('clean');
  $('expand').innerHTML = icon(on ? 'minimize' : 'maximize');
  $('expand').setAttribute('aria-label', on ? 'Restore preview' : 'Expand preview');
  $('expand').title = on ? 'Restore preview (F)' : 'Expand preview (F)';
  if (on) toast('Press H to hide controls and Esc to return');
};
$('stage').addEventListener('pointermove', event => {
  const box = $('stage').getBoundingClientRect();
  pointer.x = clamp((event.clientX - box.left) / box.width);
  pointer.y = clamp((event.clientY - box.top) / box.height);
});
$('stage').addEventListener('pointerdown', () => document.body.classList.remove('clean'));

function panel(title, glyph) {
  $('dialog-title').innerHTML = icon(glyph) + title;
  $('dialog-body').replaceChildren();
  dialog.showModal();
  return controls($('dialog-body'));
}
$('close').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  if (event.target === dialog) {
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  }
});

$('source').onclick = () => {
  const ui = panel('Choose input', 'video');
  const option = (name, glyph, action) => {
    const button = ui.button(name, () => { dialog.close(); action(); });
    button.insertAdjacentHTML('afterbegin', icon(glyph));
    return button;
  };
  option('Demo image', 'scan-face', switchToDemo);
  option('Open local image', 'image-up', () => $('file').click()).disabled = loading;
  option(source === frame ? 'Stop camera' : 'Start camera', 'video', () => $('camera').click()).disabled = loading;
  ui.note('Images and video are processed in this tab. Opening a new input stops the current recording.');
};
$('privacy-info').onclick = () => {
  const ui = panel('On-device processing', 'shield-check');
  ui.note('This studio loads a face model from this site when you start the camera or open your own image. Frames, landmarks and prompts stay in the tab.');
  ui.note('The demo uses a generated portrait. Your camera only starts when you choose it. Stop it at any time to return to the demo.');
  ui.note('Snapshots and recordings download to your device. Share only the studio window if you use Shield.');
};
$('preferences').onclick = () => {
  const ui = panel('Settings', 'settings');
  ui.select('Camera', facing, { user: 'Front', environment: 'Rear' }, value => {
    facing = value;
    if (source === frame) { dialog.close(); openInput(); }
  });
  ui.toggle('Mirror preview', mirrored, () => $('mirror').click());
  ui.toggle('Background particles', dust, value => showParticles(dust = value));
  ui.note('Camera preference applies where supported. Changing cameras stops recording.');
};
$('guide').onclick = () => {
  const ui = panel('Studio guide', 'circle-help');
  ui.note('Choose a mode from the dock. Explore the demo, open a photo from the input menu, or start your camera for live tracking. The largest visible face drives most modes.');
  ui.note('Save the processed frame with S or record up to five minutes with R. Enable sound in Synth before recording to include music. The microphone stays off.');
  ui.note('Changing modes or inputs, resetting or hiding the tab ends recording and downloads the clip.');
  ui.note('M mirrors the preview. F expands it. H hides controls in expanded view for screen sharing. Esc restores the workspace. Press ? to reopen this guide.');
};
document.addEventListener('keydown', event => {
  if (dialog.open || event.metaKey || event.ctrlKey || event.altKey || event.repeat ||
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
  const expanded = document.body.classList.contains('expanded');
  const key = event.key.toLowerCase();
  if (key === 'h' && expanded) document.body.classList.toggle('clean');
  if (key === 'escape' && expanded) $('expand').click();
  const action = { f: 'expand', m: 'mirror', s: 'capture', r: 'record', '?': 'guide' }[key];
  if (action && !$(action).hidden) $(action).click();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    capture.stop();
    if (mode === 'shield' && source === frame) {
      faces = [];
      draw(performance.now());
    }
  }
});
window.addEventListener('pagehide', () => { active?.dispose?.(); stopInput(); });
window.addEventListener('pageshow', event => { if (event.persisted) switchToDemo(); });

try {
  demo = new Image();
  demo.src = './studio/assets/demo.webp';
  const [sample] = await Promise.all([fetch('./studio/assets/demo.json').then(response => response.json()), demo.decode()]);
  demoFace = sample;
  switchToDemo();
  requestAnimationFrame(loop);
} catch (error) {
  console.error(error);
  banner('Could not load the studio. Reload to try again.');
}
