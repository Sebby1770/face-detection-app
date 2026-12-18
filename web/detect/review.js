import { $, element, icon } from '../studio/ui.js?v=3';
import { analyzeBatch, reviewPhotos, exportBatch } from './batch.js';
import { download } from './files.js?v=3';

const plural = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');

function card(record, comparing, open, change) {
  const { name, count, thumbnail, error, quality, score } = record;
  const tile = element('article', 'shot-card');
  const button = element('button', 'review-image');
  button.disabled = !!error;
  button.setAttribute('aria-label', 'Inspect ' + name);
  if (thumbnail) {
    const image = element('img');
    image.src = thumbnail;
    image.alt = '';
    button.append(image);
    button.onclick = () => open(record);
    const badge = element('span', 'quality-badge');
    badge.innerHTML = icon('aperture');
    badge.append(String(score));
    if (count) button.append(badge);
  } else button.append(element('span', 'error', error));
  const label = element('label');
  const box = element('input');
  box.type = 'checkbox';
  box.onchange = () => change(record, box.checked);
  const filename = element('strong', '', name);
  filename.title = name;
  label.append(box, filename);
  tile.append(button, label);
  if (!error) {
    const blinks = quality.filter(q => q.eyes < 50).length;
    let note = plural(count, 'face');
    if (blinks) note += ' · ' + plural(blinks, 'possible blink');
    else if (count) note += ' · Eyes open';
    tile.append(element('span', 'shot-info', note));
    if (comparing && count) {
      const details = element('dl');
      for (const [key, text] of [['eyes','Eyes open'],['sharpness','Sharpness'],['framing','Framing'],['light','Brightness']]) {
        const value = Math.round(quality.reduce((sum, q) => sum + q[key], 0) / count);
        const row = element('div');
        row.append(element('dt', '', text), element('dd', '', value + '%'));
        details.append(row);
      }
      tile.append(details);
    }
  }
  return tile;
}

export function createReview({ media, masks, maskPadding, onInspect, addPhotos }) {
  const dialog = $('review'), grid = $('review-grid'), status = $('review-status');
  const selected = new Set();
  let records = [], visible = [], task, comparing = false;

  function update() {
    const all = selected.size === visible.length;
    $('select-all').textContent = all && visible.length ? 'Deselect all' : 'Select all';
    $('select-all').disabled = !visible.length || comparing;
    $('selection').textContent = selected.size + ' selected';
    $('batch-download').disabled = !selected.size || !!task;
    $('compare').disabled = !comparing && (selected.size !== 2 || [...selected].some(r => r.error));
    $('compare').setAttribute('aria-pressed', comparing);
    $('compare').lastChild.textContent = comparing ? 'Back to all' : 'Compare';
    $('sort').disabled = $('filter').disabled = comparing;
    const format = $('batch-format').value;
    const notes = {
      crops: 'Crops include all detected faces in the selected photos. Nearby people may also appear.',
      blur: 'Covers detected faces and hand-drawn regions, including revealed faces. Review coverage before sharing.',
      solid: 'Covers detected faces and hand-drawn regions, including revealed faces. Review coverage before sharing.',
      sheet: 'The contact sheet shows original photos, names and shot scores. Choose two photos to compare.',
      boxes: 'Original photos with numbered face boxes. People will be visible.',
      csv: 'Includes photo names, counts and quality measurements, including any errors.',
    };
    $('batch-note').textContent = comparing ? 'Measurements are averages across the faces in each photo. Click a photo to inspect it.' : notes[format];
    grid.querySelectorAll('input').forEach((box, index) => {
      box.checked = comparing || selected.has(visible[index]);
      box.disabled = comparing;
    });
  }

  function render() {
    visible = reviewPhotos(records, { sort: $('sort').value, filter: $('filter').value });
    const list = comparing ? visible.filter(r => selected.has(r)) : visible;
    grid.classList.toggle('compare-mode', comparing);
    const total = list.reduce((n, r) => n + r.count, 0);
    const errors = list.filter(r => r.error).length;
    status.textContent = plural(list.length, 'photo') + ' · ' + plural(total, 'detected face') +
      (errors ? ' · ' + errors + ' failed' : '') + (list.length ? ' · Select a photo to inspect it' : '');
    grid.replaceChildren(...list.map(record => card(record, comparing, r => {
      dialog.close();
      onInspect(r);
    }, (r, checked) => {
      if (checked) selected.add(r);
      else selected.delete(r);
      update();
    })));
    if (!list.length) grid.append(element('p', 'nothing', records.length ?
      'No photos match this filter.' : 'Add photos to compare shots and export results. Videos stay in the media tray.'));
    update();
  }

  function setBusy(working) {
    $('review-progress').hidden = $('cancel-batch').hidden = !working;
    $('review-controls').inert = grid.inert = $('select-all').inert = working;
    $('batch-download').hidden = working;
    $('batch-format').disabled = working;
  }

  async function run(message, action) {
    const controller = task = new AbortController();
    const { signal } = controller;
    setBusy(true);
    $('review-progress').value = 0;
    status.textContent = message + '…';
    const onProgress = (done, total) => {
      if (signal.aborted) return;
      $('review-progress').value = done / total;
      status.textContent = message + ' · ' + done + ' of ' + total;
    };
    let outcome;
    try {
      await action({ signal, onProgress });
    } catch (error) {
      outcome = signal.aborted ? 'Cancelled' : error.message;
    } finally {
      if (task === controller) {
        task = null;
        setBusy(false);
        render();
        if (outcome) status.textContent = outcome;
      }
    }
  }

  function scan(items) {
    comparing = false;
    $('filter').value = 'all';
    if (!items.length) return render();
    run('Checking photos', async options => {
      const more = await analyzeBatch(items, { ...options, detector: media.model, deep: media.prefs.deep, areaResults: media.areaResults });
      options.signal.throwIfAborted();
      records.push(...more);
      for (const r of more) if (!r.error) selected.add(r);
    });
  }

  $('batch-download').onclick = () => {
    const kind = $('batch-format').value;
    const items = visible.filter(r => selected.has(r));
    run('Preparing download', async options => {
      const solid = kind === 'solid';
      const { blob, name } = await exportBatch(items, solid ? 'blur' : kind, {
        ...options, masks, padding: maskPadding(), maskStyle: solid ? 'solid' : 'blur',
      });
      options.signal.throwIfAborted();
      download(blob, name);
    });
  };
  $('compare').title = 'Select exactly two readable photos to compare';
  $('batch-format').onchange = update;
  $('sort').onchange = render;
  $('filter').onchange = () => {
    selected.clear();
    render();
    for (const r of visible) if (!r.error) selected.add(r);
    update();
  };
  $('select-all').onclick = () => {
    const all = selected.size === visible.length;
    selected.clear();
    if (!all) for (const r of visible) selected.add(r);
    update();
  };
  $('compare').onclick = () => { comparing = !comparing; render(); };
  $('review-add').onclick = () => $('review-input').click();
  $('review-input').onchange = event => {
    const photos = [...event.target.files].filter(item => item.type.startsWith('image/') && item.type !== 'image/svg+xml');
    event.target.value = '';
    if (!photos.length) return;
    addPhotos(photos);
    if (records.some(r => r.item.demo)) {
      records = [];
      selected.clear();
      render();
    }
    scan(photos);
  };
  $('cancel-batch').onclick = () => task?.abort();
  $('exit-review').onclick = () => dialog.close();
  function reset() {
    task?.abort();
    task = null;
    records = visible = [];
    selected.clear();
    comparing = false;
    grid.replaceChildren();
  }
  dialog.onclose = reset;
  window.addEventListener('pagehide', reset);
  return items => {
    reset();
    setBusy(false);
    dialog.showModal();
    scan(items);
  };
}
