import { $, clamp, element, icon } from '../studio/ui.js?v=2';
import { drawFace } from '../studio/mesh.js?v=2';

const colors = ['#70fac9', '#bea2ff', '#ffb479', '#85cdff', '#ff98bf', '#f3e16c'];
export const color = id => colors[(id - 1) % colors.length];
export const number = id => String(id).padStart(2, '0');
export const label = id => 'Face ' + number(id);

// All measurements and crops use source coordinates. Only the final display
// transform and its hit targets reflect the mirrored webcam preference.
export function bounds(face, pad = 0, mirror = false) {
  const x = mirror ? 1 - face.x : face.x;
  const w = face.width * (.5 + pad);
  const h = face.height * (.5 + pad);
  const left = clamp(x - w), top = clamp(face.y - h);
  return { x: left, y: top, w: clamp(x + w) - left, h: clamp(face.y + h) - top };
}

export function squareCrop(face, width, height) {
  const size = Math.min(width, height, Math.ceil(Math.max(face.width * width, face.height * height) * 1.48));
  return {
    x: clamp(Math.round(face.x * width - size / 2), 0, width - size),
    y: clamp(Math.round((face.y - face.height * .08) * height - size / 2), 0, height - size),
    size,
  };
}

export function drawCrop(dest, canvas, face, mirror) {
  const { x, y, size } = squareCrop(face, canvas.width, canvas.height);
  const ctx = dest.getContext('2d');
  ctx.save();
  if (mirror) {
    ctx.translate(dest.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(canvas, x, y, size, size, 0, 0, dest.width, dest.height);
  ctx.restore();
}

export function crop(frame, face) {
  const canvas = element('canvas');
  canvas.width = canvas.height = squareCrop(face, frame.canvas.width, frame.canvas.height).size;
  drawCrop(canvas, frame.canvas, face, frame.mirror);
  return canvas;
}

function paintBox(ctx, face) {
  const { width, height } = ctx.canvas;
  const box = bounds(face, .115);
  const x = box.x * width, y = box.y * height, w = box.w * width, h = box.h * height;
  const scale = Math.max(.65, Math.min(width, height) / 600);
  ctx.strokeStyle = ctx.fillStyle = color(face.id);
  ctx.lineWidth = scale * 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, scale * 7);
  ctx.stroke();
  ctx.font = 'bold ' + scale * 13 + 'px sans-serif';
  const labelWidth = ctx.measureText(number(face.id)).width + 17 * scale;
  const top = y >= 28 * scale ? y - 28 * scale : y + 3 * scale;
  ctx.beginPath();
  ctx.roundRect(x, top, labelWidth, 23 * scale, 6 * scale);
  ctx.fill();
  ctx.fillStyle = '#10181d';
  ctx.fillText(number(face.id), x + 8.5 * scale, top + 16 * scale);
}

export function composite(dest, frame, view, settings) {
  const { canvas, faces, mirror } = frame;
  const { width, height } = canvas;
  if (dest.width !== width || dest.height !== height) {
    dest.width = width;
    dest.height = height;
  }
  const ctx = dest.getContext('2d');
  ctx.save();
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(canvas, 0, 0);
  if (view === 'blur') {
    // Reduce detail *before* smoothing, so the exported pixels are obscured
    // even where canvas filter support is unavailable.
    const tiny = settings.tile;
    const masks = faces.length ? faces : [{ x: .5, y: .5, width: 1, height: 1 }];
    for (const face of masks) {
      if (settings.revealed.has(face.id)) continue;
      const { x, y, w, h } = bounds(face, settings.padding);
      const region = [x * width, y * height, w * width, h * height];
      tiny.getContext('2d').drawImage(canvas, ...region, 0, 0, tiny.width, tiny.height);
      ctx.drawImage(tiny, ...region);
    }
  } else if (view === 'points' || view === 'mesh') {
    for (const face of faces) drawFace(ctx, face, {
      view, color: color(face.id), opacity: settings.opacity, dots: true,
    });
  }
  ctx.restore();
  if (view === 'boxes') {
    for (const face of faces) paintBox(ctx, { ...face, x: mirror ? 1 - face.x : face.x });
  }
  return dest;
}

export function createPreview(select, update) {
  const viewport = $('viewport'), paper = $('paper'), markers = $('markers');
  const settings = { tile: element('canvas'), revealed: new Set(), padding: .28, opacity: 90 };
  settings.tile.width = settings.tile.height = 6;
  const nodes = new Map();
  let zoom = 1, offsetX = 0, offsetY = 0, drag;
  let frame, active, view = 'boxes', hidden = false;

  function resetZoom() {
    zoom = 1;
    offsetX = offsetY = 0;
    layout();
  }
  function layout() {
    if (!frame) return;
    const { width, height } = frame.canvas;
    const w = viewport.clientWidth, h = viewport.clientHeight;
    const scale = Math.min(w / width, h / height);
    const fill = Math.max(w / width, h / height);
    // The built-in samples have known margins. Keep every pixel of user files in view.
    const size = zoom * (frame.demo && !document.body.classList.contains('full') ? Math.min(fill, scale * 1.32) : scale);
    const dw = width * size, dh = height * size;
    const mx = Math.max(0, (dw - w) / 2), my = Math.max(0, (dh - h) / 2);
    offsetX = clamp(offsetX, -mx, mx);
    offsetY = clamp(offsetY, -my, my);
    Object.assign(paper.style, { width: dw + 'px', height: dh + 'px', transform: 'translate(' + offsetX + 'px,' + offsetY + 'px)' });
    paper.classList.toggle('pan', zoom > 1);
    $('fit').textContent = Math.round(zoom * 100) + '%';
    $('minus').disabled = zoom <= 1;
    $('plus').disabled = zoom >= 6;
    mark();
  }

  function mark() {
    if (!frame) return;
    for (const [id, node] of nodes) {
      if (hidden || !frame.faces.some(face => face.id === id)) {
        node.remove();
        nodes.delete(id);
      }
    }
    if (hidden) return;
    const paperRect = paper.getBoundingClientRect(), viewportRect = viewport.getBoundingClientRect();
    for (const face of frame.faces) {
      const { id } = face;
      if (!nodes.has(id)) {
        const button = element('button', 'face-box');
        button.setAttribute('aria-label', 'Select ' + label(id));
        button.style.setProperty('--color', color(id));
        for (let n = 0; n < 4; n++) button.append(element('span', 'edge'));
        button.append(element('span', 'face-label', number(id)));
        button.onclick = () => select(id);
        markers.append(button);
        nodes.set(id, button);
      }
      const box = bounds(face, .115, frame.mirror);
      const node = nodes.get(id);
      node.setAttribute('aria-pressed', active === id);
      node.classList.toggle('hit', view !== 'boxes');
      const y = paperRect.y - viewportRect.y + box.y * paperRect.height;
      const x = paperRect.x - viewportRect.x + box.x * paperRect.width;
      const underTools = x < $('inputs').offsetWidth + 24 || x > viewportRect.width - 146;
      const compact = viewportRect.width < 560;
      const clearY = compact ? 64 : innerHeight <= 790 ? 77 : 89;
      node.classList.toggle('inside', y < (underTools ? clearY : 32));
      Object.assign(node.style, { left: box.x * 100 + '%', top: box.y * 100 + '%', width: box.w * 100 + '%', height: box.h * 100 + '%' });
    }
  }

  function render(next, selected) {
    const changed = !frame || frame.canvas !== next.canvas;
    frame = next;
    active = selected;
    composite($('image'), frame, hidden || view === 'boxes' ? 'clean' : view, settings);
    if (changed) resetZoom();
    else mark();
  }

  function setView(value, hide = false) {
    if (view !== value) settings.revealed.clear();
    view = value;
    hidden = hide;
    for (const item of $('overlays').children) item.setAttribute('aria-pressed', item.dataset.view === view && !hidden);
    const name = hidden ? 'Show overlays' : 'Hide overlays';
    $('peek').innerHTML = icon(hidden ? 'eye-off' : 'eye');
    $('peek').setAttribute('aria-pressed', hidden);
    $('peek').setAttribute('aria-label', name);
    $('peek').title = name + ' (O)';
    if (frame) update();
  }
  for (const button of $('overlays').children) button.onclick = () => setView(button.dataset.view);
  $('peek').onclick = () => setView(view, !hidden);

  function adjust(factor) {
    const z = clamp(zoom * factor, 1, 6);
    offsetX *= z / zoom;
    offsetY *= z / zoom;
    zoom = z;
    layout();
  }
  $('fit').onclick = resetZoom;
  $('minus').onclick = () => adjust(.8);
  $('plus').onclick = () => adjust(1.25);
  $('isolate').onclick = () => {
    const face = frame?.faces.find(f => f.id === active);
    if (!face) return;
    if (zoom > 1) return resetZoom();
    zoom = clamp(.62 / face.height, 1, 6);
    offsetX = (.5 - face.x) * (frame.mirror ? -1 : 1) * paper.clientWidth * zoom;
    offsetY = (.5 - face.y) * paper.clientHeight * zoom;
    layout();
  };
  $('enlarge').onclick = () => {
    const on = document.body.classList.toggle('full');
    $('enlarge').innerHTML = icon(on ? 'minimize' : 'maximize');
    $('enlarge').setAttribute('aria-label', on ? 'Restore view' : 'Expand view');
    $('enlarge').title = (on ? 'Restore' : 'Expand') + ' view (F)';
    resetZoom();
  };
  paper.onpointerdown = event => {
    if (zoom <= 1) return;
    drag = { x: event.clientX, y: event.clientY, left: offsetX, top: offsetY };
  };
  paper.onpointermove = event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!paper.hasPointerCapture(event.pointerId) && Math.hypot(dx, dy) < 4) return;
    paper.setPointerCapture(event.pointerId);
    paper.classList.add('grabbing');
    offsetX = drag.left + dx;
    offsetY = drag.top + dy;
    layout();
  };
  window.addEventListener('pointerup', () => { drag = null; paper.classList.remove('grabbing'); });
  paper.onpointercancel = () => { drag = null; paper.classList.remove('grabbing'); };
  new ResizeObserver(layout).observe(viewport);
  return {
    render, settings, resetZoom, setView,
    get view() { return view; },
    get hidden() { return hidden; },
    exportCanvas() { return composite(element('canvas'), frame, hidden ? 'clean' : view, settings); },
  };
}
