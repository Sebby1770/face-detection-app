import { $, controls } from '../studio/ui.js?v=3';
import { download } from './files.js?v=3';
import { exportMovie, movieSupported, MAX_MOVIE_SECONDS } from './movie.js';

export function createProtection({ viewer, media, render, busy, notice }) {
  const { settings } = viewer;
  // Bind fixed masks to the source, never to the currently displayed track
  // number. Camera sessions always start with an empty list.
  const masks = new WeakMap();
  let recording;

  controls($('mask-padding')).range('Face padding', Math.round(settings.padding * 100),
    10, 60, 2, '%', value => { settings.padding = value / 100; render(); });
  for (const item of $('mask-styles').children) {
    item.onclick = () => {
      settings.maskStyle = item.dataset.style;
      for (const button of $('mask-styles').children) button.setAttribute('aria-pressed', item === button);
      render();
    };
  }

  $('undo-mask').onclick = () => {
    settings.manual.pop();
    render();
  };
  function update(masking) {
    $('mask-tools').hidden = !masking;
    $('face-tools').hidden = masking || !media.frame.faces.length;
    $('analysis').hidden = masking || !media.frame.faces.length;
    $('no-results').hidden = masking || !!media.frame.faces.length;
    if (!masking) return;
    $('undo-mask').disabled = !settings.manual.length;
    const hint = (!media.frame.faces.length ? 'No faces found. Covering the entire frame. ' : '') +
      (settings.manual.length ? settings.manual.length + ' fixed mask' + (settings.manual.length > 1 ? 's. ' : '. ') : '') +
      (media.current.moving ? 'Drawn masks stay fixed in the frame.' : media.frame.faces.length ? 'Select a face above to reveal or cover it.' : '');
    if ($('mask-hint').textContent !== hint) $('mask-hint').textContent = hint;
  }

  async function saveVideo() {
    const source = media.current;
    const task = recording = new AbortController();
    busy('Preparing masked video…');
    try {
      const { blob, extension } = await exportMovie(source.item, {
        settings, signal: task.signal,
        onProgress: fraction => busy('Masking video · ' + Math.round(fraction * 100) + '%'),
      });
      if (!task.signal.aborted) {
        download(blob, 'faces-masked.' + extension);
        notice('Silent video saved. Review the masks before sharing.');
      }
    } catch (error) {
      notice(task.signal.aborted ? 'Video export cancelled' : error.message);
    } finally {
      recording = null;
      busy('');
    }
  }
  function addExport(ui) {
    if (!media.current.moving || media.current.live) return;
    if (!movieSupported()) {
      ui.note('This browser can only export stills. Try a browser with canvas recording for video.');
    } else if (media.video.duration > MAX_MOVIE_SECONDS) {
      ui.note('Masked video export supports clips up to three minutes.');
    } else {
      ui.option('Masked video · Silent', 'file-video', saveVideo);
      ui.note('Keeps fixed masks and covers detected faces. Keep the tab visible during real-time export. Check the result for missed faces.');
    }
  }
  function cancel() {
    if (recording) recording.abort();
    else return false;
    return true;
  }
  window.addEventListener('pagehide', () => recording?.abort());
  return { update, addExport, cancel, masks, reset() {
    const { live, item } = media.current;
    settings.manual = live ? [] : masks.get(item) ?? [];
    if (!live) masks.set(item, settings.manual);
    settings.revealed.clear();
  } };
}
