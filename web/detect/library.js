import { $, element, icon } from '../studio/ui.js?v=3';
import { coast, group, portrait, sampleVideo } from './media.js?v=3';
import { composite } from './preview.js?v=3';

export const samples = [coast, group, portrait, sampleVideo];

export function createLibrary({ media, viewer, notice, onClear, enabled }) {
  const files = [];
  const previews = new Map();
  const strip = $('files');
  let append = false, epoch = 0, shot = 0, masked;

  function reset() {
    epoch++;
    files.length = 0;
    for (const url of previews.values()) URL.revokeObjectURL(url);
    previews.clear();
  }
  function show() {
    masked = viewer.view === 'blur' && !viewer.hidden;
    $('clear').hidden = files.length === 0;
    const items = files.length ? files : samples;
    strip.replaceChildren(...items.map(item => {
      const button = element('button');
      const video = item.type?.startsWith('video/');
      button.title = item.name;
      button.setAttribute('aria-label', 'Open ' + item.name);
      button.setAttribute('aria-pressed', item === media.current?.item);
      if (masked || (video && !item.clip)) {
        button.innerHTML = icon(masked ? 'shield-check' : 'film');
        button.append(element('span', 'filename', item.name));
      } else {
        const image = element('img');
        image.alt = '';
        if (item.demo) image.src = item.demo + '.webp';
        else if (item.clip) image.src = './detect/assets/clip.jpg';
        else {
          if (!previews.has(item)) previews.set(item, URL.createObjectURL(item));
          image.src = previews.get(item);
          image.loading = 'lazy';
          image.onerror = () => { button.replaceChildren(element('span', 'filename', item.name)); };
        }
        button.append(image);
        if (video) {
          const duration = element('span', 'clip-length');
          duration.innerHTML = icon('play') + '0:09';
          button.append(duration);
        }
      }
      button.onclick = () => media.open(item);
      return button;
    }));
    const active = strip.querySelector('[aria-pressed=true]');
    if (active) strip.scrollLeft += active.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - active.clientWidth) / 2;
  }

  function add(input, keep = true) {
    if (!enabled()) return;
    const valid = [...input].filter(file => /^(image|video)\//.test(file.type) && file.type !== 'image/svg+xml');
    if (!valid.length) return notice('Choose a photo or video supported by your browser.');
    if (!keep) {
      reset();
      onClear();
    }
    files.push(...valid);
    show();
    media.open(valid[0]);
  }
  function choose(keep = false) {
    append = keep;
    $('pick').click();
  }

  // Copy the live frame immediately. The next video tick reuses its canvas.
  function capture(frame) {
    const token = epoch;
    const output = composite(element('canvas'), frame, masked ? 'blur' : 'clean', viewer.settings);
    const filename = 'Capture ' + String(++shot).padStart(2, '0') + '.png';
    const wasMasked = masked;
    output.toBlob(blob => {
      if (token !== epoch) return;
      if (!blob) return notice('Could not capture this frame.');
      const file = new File([blob], filename, { type: 'image/png' });
      files.push(file);
      show();
      strip.scrollLeft = strip.scrollWidth;
      notice((wasMasked ? 'Masked photo' : 'Photo') + ' added to the media tray.');
    });
  }
  $('open').onclick = () => choose();
  $('add').onclick = () => choose(true);
  $('clear').onclick = () => { reset(); onClear(); media.open(coast); };
  $('pick').onchange = event => {
    if (event.target.files.length) add(event.target.files, append);
    event.target.value = '';
  };
  window.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (enabled()) $('drop').hidden = false;
  });
  window.addEventListener('dragleave', event => { if (!event.relatedTarget) $('drop').hidden = true; });
  window.addEventListener('drop', event => {
    event.preventDefault();
    $('drop').hidden = true;
    add(event.dataTransfer.files);
  });
  window.addEventListener('paste', event => {
    if (event.clipboardData.files.length) add(event.clipboardData.files);
  });
  window.addEventListener('pagehide', reset);
  return {
    choose, show, capture,
    get photos() { return (files.length ? files : samples).filter(item => item.demo || item.type.startsWith('image/')); },
    addPhotos(photos) { files.push(...photos); show(); },
    update(masking) { if (masked !== masking) show(); },
  };
}
