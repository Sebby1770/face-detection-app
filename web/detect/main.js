import { createExplorer } from './explorer.js';
import { createSelection } from './selection.js';
import { createLibrary } from './library.js';
import { createReview } from './review.js';
import { createProtection } from './protection.js';
import { createShutter } from './shutter.js';
import { $, controls, element, icon, timecode } from '../studio/ui.js?v=3';
import { particles } from '../studio/particles.js';
import { createInspector } from './inspector.js?v=3';
import { createMedia, coast, group, portrait, sampleVideo } from './media.js?v=3';
import { composite, createPreview, crop, number } from './preview.js?v=3';
import { createPlayback } from './playback.js?v=3';
import { saveImage, saveReport } from './files.js?v=3';

function legacyLink() {
  if (['#redact', '#attendance'].includes(location.hash)) location.replace('./redact.html' + location.hash);
}
legacyLink();
for (const node of document.querySelectorAll('[data-icon]')) node.outerHTML = icon(node.dataset.icon);
const dialog = $('dialog');
const live = { name: 'Live camera', live: true };
const showParticles = particles($('particles'));
let dust = true, timer, selected, pending = false;
let lastStatic = coast;
showParticles(dust);

function notice(message) {
  clearTimeout(timer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  timer = setTimeout(() => { $('toast').hidden = true; }, 3600);
}

function busy(message) {
  if (message) shutter.stop();
  pending = Boolean(message);
  $('progress').textContent = message;
  $('busy').hidden = !pending;
  for (const id of ['transport', 'timeline', 'results', 'inputs', 'live', 'preferences', 'queue', 'open', 'overlays', 'paper', 'peek', 'scan-area']) $(id).inert = pending;
  if (pending) $('state').textContent = message;
  else updateStatus();
}

const inspector = createInspector(select);
const viewer = createPreview(select, render);
const media = createMedia({
  onFrame: frame => { render(frame); shutter.update(frame); }, onSource, busy, notice,
  onTimeline: (samples, summary) => playback.timeline(samples, summary),
  onPlayback: () => { if (media.paused) shutter.stop(); playback.position(); updateStatus(); },
});
const playback = createPlayback(media);
$('explore').onclick = createExplorer({ media, viewer, getSelected: () => selected });
const selection = createSelection({ viewer, media, render, notice });
const protection = createProtection({ viewer, media, render, busy, notice });
const library = createLibrary({
  media, viewer, notice,
  enabled: () => !document.querySelector('dialog[open]') && !pending,
  onClear: () => { lastStatic = coast; },
});
const review = createReview({
  media, masks: protection.masks, maskPadding: () => viewer.settings.padding,
  addPhotos: library.addPhotos, onInspect: record => media.open(record.item),
});
const shutter = createShutter({ media, panel, onCapture: library.capture });
$('capture').onclick = () => { shutter.stop(); library.capture(media.frame); };
$('smart').onclick = shutter.setup;

async function openReview() {
  shutter.stop();
  if (media.current?.live) await media.open(lastStatic);
  else if (media.current?.moving && !media.paused) media.toggle();
  review(library.photos);
}
$('batch').onclick = () => {
  if (viewer.view === 'blur' && !viewer.hidden) {
    const ui = panel('Batch review', 'layout-grid');
    ui.note('The review shows original photos without masks. Batch exports have their own mask options.');
    ui.option('View original photos', 'images', openReview);
  } else openReview();
};

function setTheme(light) {
  document.body.classList.toggle('light', light);
  const name = light ? 'Switch to dark mode' : 'Switch to light mode';
  $('theme').title = name;
  $('theme').setAttribute('aria-label', name);
  $('theme').innerHTML = icon(light ? 'moon' : 'sun');
  document.querySelector('[name="theme-color"]').content = light ? '#f0f1fc' : '#101121';
}
try { setTheme(localStorage.getItem('faces-theme') === 'light'); }
catch { setTheme(false); }
$('theme').onclick = () => {
  const light = !document.body.classList.contains('light');
  setTheme(light);
  try { localStorage.setItem('faces-theme', light ? 'light' : 'dark'); } catch { /* Optional preference */ }
};
const reveal = element('button', 'action reveal');
$('analysis').before(reveal);
reveal.onclick = () => {
  const shown = viewer.settings.revealed;
  if (shown.has(selected)) shown.delete(selected);
  else shown.add(selected);
  render();
};

function updateStatus() {
  const { current, frame } = media;
  if (pending || !current || !frame) return;
  const n = frame.faces.length;
  const message = current.live ? (media.paused ? 'Frame frozen · Camera on' : 'Live tracking') :
    current.moving ? 'Video tracking' : 'Detection complete';
  $('state').textContent = viewer.view === 'blur' && !viewer.hidden ? 'Review all masks before sharing' :
    !n ? 'No face in frame' : message;
  $('size').textContent = frame.canvas.width + ' × ' + frame.canvas.height + ' px';
  $('landmarks').textContent = n ? frame.faces.reduce((sum, f) => sum + f.points.length, 0).toLocaleString() + ' landmarks' : '';
}

function render(next) {
  const frame = next || media.frame;
  if (!frame || !media.current) return;
  const { faces } = frame;
  if (!faces.some(face => face.id === selected)) selected = faces[0]?.id;
  viewer.render(frame, selected);
  const blur = viewer.view === 'blur' && !viewer.hidden;
  inspector.render(frame, selected, blur, !next);
  protection.update(blur);
  selection.update(blur);
  library.update(blur);
  reveal.hidden = !blur || media.current.moving || !faces.length;
  if (!reveal.hidden) reveal.textContent = (viewer.settings.revealed.has(selected) ? 'Cover' : 'Reveal') + ' face ' + number(selected);
  if (!next) updateStatus();
}
function select(id) {
  selected = id;
  render();
}

function onSource(source) {
  selected = undefined;
  const { item, name, live, moving } = source;
  if (!live) lastStatic = item;
  protection.reset();
  selection.cancel();
  viewer.resetZoom();
  if (viewer.hidden) viewer.setView(viewer.view);
  playback.configure(source);
  $('inputs').innerHTML = icon(live ? 'video' : moving ? 'film' : 'image') + '<span></span>' + icon('chevron-down');
  $('inputs').querySelector('span').textContent = name;
  $('live').classList.toggle('live', live);
  $('live').innerHTML = live ? icon('video-off') + 'Stop camera' : icon('video') + 'Start camera';
  library.show();
}

$('live').onclick = () => media.open(media.current?.live ? lastStatic : live);
$('cancel').onclick = () => { if (!protection.cancel()) media.cancel(); };

function panel(name, glyph) {
  shutter.stop();
  $('dialog-title').innerHTML = icon(glyph) + name;
  $('dialog-body').replaceChildren();
  dialog.showModal();
  const ui = controls($('dialog-body'));
  ui.option = (text, glyph, action) => {
    const button = ui.button(text, () => { dialog.close(); action(); });
    button.insertAdjacentHTML('afterbegin', icon(glyph));
    return button;
  };
  return ui;
}
$('close').onclick = () => dialog.close();
dialog.onclose = () => $('dialog-body').replaceChildren();
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
};

$('inputs').onclick = () => {
  const ui = panel('Choose media', 'images');
  for (const item of [coast, group, portrait]) {
    const button = ui.button(item.name, () => { dialog.close(); media.open(item); });
    const image = element('img', 'sample');
    image.src = item.demo + '.webp';
    image.alt = '';
    button.prepend(image);
  }
  ui.option('Sample clip · 9 seconds', 'film', () => media.open(sampleVideo));
  ui.option('Open photos or videos', 'upload', () => library.choose(true));
  if (!media.current?.live) ui.option('Start camera', 'video', () => media.open(live));
  ui.note('Try the sample clip to explore video scanning. You can also drop photos and videos here or paste a photo.');
};
$('privacy-info').onclick = () => {
  const ui = panel('On-device processing', 'shield-check');
  ui.note('Your files and camera frames stay in your browser. Faces loads its detection model from this site. No microphone access or account is needed.');
  ui.note('Numbers follow nearby faces using their position and motion. They can change when subjects overlap or leave the frame. Seeking starts a new set of tracks.');
  ui.note('Stop the camera to release it. Refresh the page to clear the current session. Any files you download remain on your device.');
};
$('guide').onclick = () => {
  const ui = panel('Detection guide', 'circle-help');
  ui.note('Open a photo, video or camera. Detect finds up to 12 visible faces. The sample photos use precomputed landmarks. Select a numbered box or thumbnail to inspect a face.');
  ui.note('Missed a face in a photo? Select the scan icon at the top right and draw around it. Batch review includes faces found this way.');
  ui.note('Open 3D view to rotate the selected face and export a wireframe as an OBJ file. The depth estimate is approximate.');
  ui.note('Signals estimate facial movement. Quality compares focus, lighting, framing and visible eyes. The shot score helps pick a frame and does not measure detection confidence.');
  ui.note('Scan video samples up to 300 moments. Click the graph to jump. Best frame favors more visible faces, then better group quality. Small faces and brief appearances may be missed.');
  ui.note('Use + and − to zoom, drag to pan, 0 to reset, arrows to select faces, F to expand and O to hide overlays. Space pauses playback or freezes the camera preview.');
  ui.note('Batch review compares the photos in your tray. Check two photos to compare them, or export a contact sheet, CSV or ZIP. Opening review stops a live camera.');
  ui.note('Capture adds a photo to the tray. Smart shutter waits for your group to hold a pose. Captures use the current masks when Mask is visible.');
  ui.note('Mask covers detected faces. Draw a fixed rectangle for missed areas. Check results before sharing. Hidden overlays produce clean exports.');
};
$('preferences').onclick = () => {
  const ui = panel('Detection settings', 'sliders-horizontal');
  const settings = viewer.settings;
  ui.toggle('Check photos for small faces', media.prefs.deep, on => { media.prefs.deep = on; });
  ui.select('Camera', media.prefs.facing, { user: 'Front', environment: 'Rear' }, value => { media.prefs.facing = value; });
  ui.toggle('Mirror camera view', media.prefs.mirror, on => { media.prefs.mirror = on; media.refresh(); });
  ui.range('Mesh opacity', settings.opacity, 10, 100, 5, '%', v => { settings.opacity = v; render(); });
  ui.toggle('Background particles', dust, on => showParticles(dust = on));
  ui.note('Photo scanning and camera choice apply the next time you open media. Front and rear cameras depend on the device.');
};

function faceCrop() {
  const frame = media.frame;
  const face = frame?.faces.find(f => f.id === selected);
  if (face) saveImage(crop(frame, face), 'face-' + number(selected));
}
$('save-face').onclick = faceCrop;
$('export').onclick = () => {
  if (!media.frame) return;
  if (media.current.moving && !media.paused) media.toggle();
  const ui = panel('Export results', 'download');
  const blur = viewer.view === 'blur' && !viewer.hidden;
  const name = 'faces-' + new Date().toISOString().replace(/[:.]/g, '-');
  const style = viewer.hidden ? 'clean' : blur ? viewer.settings.maskStyle : viewer.view;
  if (blur) protection.addExport(ui);
  ui.option((blur ? 'Masked' : viewer.hidden ? 'Clean' : 'Annotated') + ' image · PNG', 'file-image',
    () => saveImage(viewer.exportCanvas(), name + '-' + style));
  if (selected && !blur) ui.option('Face ' + number(selected) + ' crop · PNG', 'crop', faceCrop);
  ui.option('Frame and landmarks · JSON', 'file-json', () => saveReport(media, name, 'json'));
  ui.option('Face measurements · CSV', 'file-spreadsheet', () => saveReport(media, name, 'csv'));
  if (media.samples.length) {
    ui.section(media.current.live ? 'Recent camera samples' : 'Video scan');
    for (const format of ['json', 'csv']) ui.option('Timeline · ' + format.toUpperCase(), 'chart-column',
      () => saveReport(media, name + '-timeline', format, true));
  }
  ui.note('PNG includes the entire frame at the displayed resolution. JSON and CSV contain unmirrored coordinates. Measurements can be sensitive, even when the preview is blurred.');
};
$('best').onclick = () => {
  if (!media.best) return;
  if (!media.paused) media.toggle();
  const frame = media.best;
  const ui = panel('Best frame', 'sparkles');
  const canvas = element('canvas');
  const blur = viewer.view === 'blur' && !viewer.hidden;
  composite(canvas, { ...frame, mirror: media.current.live && media.prefs.mirror }, blur ? 'blur' : 'clean', viewer.settings);
  ui.root.append(canvas);
  ui.note(timecode(frame.time) + ' · ' + frame.count + (frame.count === 1 ? ' face' : ' faces') +
    ' · Group quality ' + frame.score + '/100. Compares the frames sampled so far.');
  ui.option(blur ? 'Save masked frame · PNG' : 'Save original frame · PNG', 'download', () => saveImage(canvas, 'faces-best-frame'));
  if (!media.current.live) ui.option('Jump to frame', 'step-forward', () => media.seek(frame.time));
};

document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') || event.altKey || event.metaKey || event.ctrlKey || event.target.matches('input, select, textarea')) return;
  if (event.key === 'Escape') {
    if (protection.cancel() || selection.cancel()) return;
    if (shutter.active) return shutter.stop();
    if (pending) media.cancel();
    else if (document.body.classList.contains('full')) $('enlarge').click();
    else viewer.resetZoom();
  }
  if (pending) return;
  const actions = { f: 'enlarge', o: 'peek', '+': 'plus', '=': 'plus', '-': 'minus', 0: 'fit', '?': 'guide' };
  const key = event.key.toLowerCase();
  if (actions[key]) $(actions[key]).click();
  if (key === 'arrowleft' || key === 'arrowright') {
    event.preventDefault();
    inspector.step(key === 'arrowleft' ? -1 : 1);
  }
  if (key === ' ' && media.current?.moving && !event.target.matches('button, a')) {
    event.preventDefault();
    media.toggle();
  }
});

window.addEventListener('hashchange', () => {
  legacyLink();
  if (document.querySelector('dialog[open]') || pending) return;
  if (location.hash === '#review') $('batch').click();
  if (location.hash === '#video' && media.current?.item !== sampleVideo) media.open(sampleVideo);
});
window.addEventListener('pagehide', () => media.destroy());
window.addEventListener('pageshow', e => { if (e.persisted) media.open(coast); });
media.open(location.hash === '#video' ? sampleVideo : coast).then(() => {
  if (location.hash === '#review') $('batch').click();
});
