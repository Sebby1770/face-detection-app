import { $, clamp, icon } from '../studio/ui.js?v=3';
import { MAX_FACES } from './detector.js?v=3';

export function rectangle(start, end, mirror) {
  const x = (start.x + end.x) / 2;
  return { x: mirror ? 1 - x : x, y: (start.y + end.y) / 2,
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
}

// Place the drawing surface in the transformed image so pan and zoom require
// no separate conversion. Stored rectangles always use source coordinates.
export function createSelection({ media, viewer, render, notice }) {
  const layer = $('draw-layer'), draft = $('draft'), draw = $('draw-mask'), scan = $('scan-area');
  let mode, start, pointer;
  const bounds = event => {
    const rect = layer.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.x) / rect.width), y: clamp((event.clientY - rect.y) / rect.height) };
  };
  function choose(next) {
    mode = next;
    start = pointer = null;
    draft.hidden = true;
    layer.hidden = !mode;
    draw.setAttribute('aria-pressed', mode === 'mask');
    draw.innerHTML = mode === 'mask' ? icon('x') + 'Cancel drawing' : icon('square-dashed') + 'Draw mask';
    scan.setAttribute('aria-pressed', mode === 'scan');
    scan.innerHTML = icon(mode === 'scan' ? 'x' : 'scan-line');
    scan.title = mode === 'scan' ? 'Cancel area scan' : 'Scan an area for missed faces';
    scan.setAttribute('aria-label', scan.title);
    if (next && media.current?.moving && !media.paused) media.toggle();
    if (next === 'scan') notice('Drag around a small face. Include some space around the head.');
    if (next === 'mask') notice('Drag a rectangle on the image to cover it.');
  }
  draw.onclick = () => choose(mode === 'mask' ? null : 'mask');
  scan.onclick = () => choose(mode === 'scan' ? null : 'scan');
  layer.onpointerdown = event => {
    if (start || event.button !== 0) return;
    event.stopPropagation();
    pointer = event.pointerId;
    layer.setPointerCapture(pointer);
    start = bounds(event);
  };
  layer.onpointermove = event => {
    if (!start || event.pointerId !== pointer) return;
    const end = bounds(event);
    const box = rectangle(start, end, false);
    draft.hidden = false;
    Object.assign(draft.style, {
      top: Math.min(start.y, end.y) * 100 + '%', left: Math.min(start.x, end.x) * 100 + '%',
      width: box.width * 100 + '%', height: box.height * 100 + '%',
    });
  };
  layer.onpointerup = event => {
    if (!start || event.pointerId !== pointer) return;
    const box = rectangle(start, bounds(event), media.frame.mirror);
    const action = mode;
    choose(null);
    if (box.width * layer.parentElement.clientWidth < 4 || box.height * layer.parentElement.clientHeight < 4) {
      notice('Drag a larger rectangle.');
    } else if (action === 'scan') {
      media.scanArea(box);
    } else {
      viewer.settings.manual.push(box);
      render();
    }
  };
  layer.onpointercancel = () => choose(null);
  return {
    update(masking) {
      scan.hidden = masking || media.current.moving || media.frame.faces.length >= MAX_FACES;
      if (mode && (masking !== (mode === 'mask') || (mode === 'scan' && scan.hidden))) choose(null);
    },
    cancel() {
      if (!mode) return false;
      choose(null);
      return true;
    },
  };
}
