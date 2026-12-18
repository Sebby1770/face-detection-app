import { EDGES, CONTOURS } from '../studio/tracker.js?v=2';
import { clamp, element, icon } from '../studio/ui.js?v=3';
import { label, color, number } from './preview.js?v=3';
import { download } from './files.js?v=3';

// MediaPipe depth uses frame-width units, even on a tall portrait. Convert
// to right-handed XYZ (Y up, positive Z toward camera) in a unit-sized box.
export function geometry(points, width, height) {
  if (!points?.length || !(width > 0 && height > 0)) return [];
  const positions = points.map(p => [p.x * width, -p.y * height, -p.z * width]);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const point of positions) {
    for (let i = 0; i < 3; i++) {
      if (!Number.isFinite(point[i])) return [];
      low[i] = Math.min(low[i], point[i]);
      high[i] = Math.max(high[i], point[i]);
    }
  }
  const size = Math.max(...high.map((n, i) => n - low[i]));
  if (!size) return [];
  const middle = low.map((n, i) => (n + high[i]) / 2);
  return positions.map(p => p.map((n, i) => (n - middle[i]) / size));
}

export function rotate(points, yaw, pitch, mirror = false) {
  const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  return points.map(([x, y, z]) => {
    if (mirror) x = -x;
    const depth = z * ca - x * sa;
    return [x * ca + z * sa, y * cb - depth * sb, y * sb + depth * cb];
  });
}

// Preserve original vertex order and include only edges with both endpoints.
// Rotation, zoom and camera mirroring are display settings, never baked in.
export function wireframeOBJ(points) {
  const lines = ['# Faces | relative landmark positions, Y up, Z toward camera', 'o landmarks'];
  for (const p of points) lines.push('v ' + p.map(n => n.toFixed(7)).join(' '));
  for (const [a, b] of EDGES) {
    if (points[a] && points[b]) lines.push('l ' + (a + 1) + ' ' + (b + 1));
  }
  return lines.join('\n') + '\n';
}

function draw(canvas, points, tint, { yaw, pitch, zoom, mirror, mesh }) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const scale = Math.min(width, height) * .77 * zoom;
  const projected = rotate(points, yaw, pitch, mirror).map(([x, y, z]) => {
    const k = scale / (1 - z * .36);
    return [width / 2 + x * k, height / 2 - y * k, z];
  });

  // Group geometry into depth bands for a handful of canvas calls per frame.
  const bands = Array.from({ length: 14 }, () => ({ lines: new Path2D(), dots: new Path2D() }));
  const band = z => clamp(Math.round(z * 20 + 6.5), 0, bands.length - 1);
  function line([a, b], path) {
    if (!projected[a] || !projected[b]) return;
    const [x, y, z] = projected[a], [u, v, w] = projected[b];
    const target = path || bands[band((z + w) / 2)].lines;
    target.moveTo(x, y);
    target.lineTo(u, v);
  }
  if (mesh) for (const edge of EDGES) line(edge);
  for (const [x, y, z] of projected) {
    const index = band(z);
    const r = (mesh ? 1.15 : 2.2) * (.72 + index / 20) * Math.sqrt(zoom);
    const path = bands[index].dots;
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.strokeStyle = ctx.fillStyle = tint;
  ctx.lineWidth = .87;
  for (const [i, group] of bands.entries()) {
    ctx.globalAlpha = .1 + i * .045;
    if (mesh) ctx.stroke(group.lines);
    ctx.globalAlpha = .32 + i * .052;
    ctx.fill(group.dots);
  }
  if (mesh) {
    const outline = new Path2D();
    for (const edge of CONTOURS) line(edge, outline);
    ctx.lineWidth = 1.55;
    ctx.globalAlpha = .92;
    ctx.shadowColor = tint;
    ctx.shadowBlur = 6 * ratio;
    ctx.stroke(outline);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
}

export function createExplorer({ media, viewer, getSelected }) {
  const dialog = element('dialog', 'glass');
  dialog.id = 'explorer';
  dialog.setAttribute('aria-labelledby', 'explorer-label');
  dialog.innerHTML = '<div class="row"><h2 id="explorer-label">' + icon('box') + '3D landmarks</h2>' +
    '<button class="round" aria-label="Close 3D view">' + icon('x') + '</button></div>' +
    '<div class="model-stage"><canvas tabindex="0" aria-label="Rotate landmarks" aria-describedby="model-help"></canvas>' +
    '<span class="model-meta"></span><span class="model-angles"></span></div>' +
    '<div class="model-tools"><div class="switcher" role="group" aria-label="3D display">' +
    '<button data-tool="mesh">' + icon('waypoints') + 'Mesh</button><button data-tool="points">' + icon('grid-3x3') + 'Points</button></div>' +
    '<button class="spin" data-tool="spin">' + icon('refresh-cw') + 'Rotate</button>' +
    '<div class="inline"><button data-tool="out" aria-label="Zoom out">' + icon('minus') + '</button><span class="model-zoom"></span>' +
    '<button data-tool="in" aria-label="Zoom in">' + icon('plus') + '</button>' +
    '<button data-tool="reset" aria-label="Reset view" title="Reset view (0)">' + icon('rotate-ccw') + '</button></div></div>' +
    '<p id="model-help">Drag or use the arrow keys to rotate. Use + and − to zoom.</p>' +
    '<div class="model-export"><p>Approximate geometry. OBJ files contain unmirrored points and edges. Face data can be sensitive.</p>' +
    '<button class="action">' + icon('download') + 'Export OBJ</button></div>';
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const canvas = find('canvas');
  const tools = Object.fromEntries([...dialog.querySelectorAll('[data-tool]')].map(b => [b.dataset.tool, b]));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let points, id, view, drag, animation, last;
  function render() {
    if (!dialog.open || !points) return;
    draw(canvas, points, color(id), view);
    find('.model-angles').textContent = 'Yaw ' + Math.round(view.yaw) + '°    Pitch ' + Math.round(view.pitch) + '°';
    find('.model-zoom').textContent = Math.round(view.zoom * 100) + '%';
    tools.in.disabled = view.zoom >= 3;
    tools.out.disabled = view.zoom <= .5;
    tools.mesh.setAttribute('aria-pressed', view.mesh);
    tools.points.setAttribute('aria-pressed', !view.mesh);
  }
  function stop() {
    cancelAnimationFrame(animation);
    animation = 0;
    tools.spin.setAttribute('aria-pressed', false);
  }
  function turn(x, y) {
    view.yaw = ((view.yaw + x) % 360 + 540) % 360 - 180;
    view.pitch = clamp(view.pitch + y, -90, 90);
    render();
  }
  function spin(time) {
    if (!dialog.open || reduced.matches) return stop();
    turn(Math.min(60, time - last) * .019, 0);
    last = time;
    animation = requestAnimationFrame(spin);
  }
  function magnify(factor) {
    view.zoom = clamp(view.zoom * factor, .5, 3);
    render();
  }
  function reset() {
    stop();
    Object.assign(view, { yaw: 0, pitch: 0, zoom: 1 });
    render();
  }
  tools.mesh.onclick = () => { view.mesh = true; render(); };
  tools.points.onclick = () => { view.mesh = false; render(); };
  tools.spin.onclick = () => {
    if (animation) return stop();
    tools.spin.setAttribute('aria-pressed', true);
    last = performance.now();
    animation = requestAnimationFrame(spin);
  };
  const motion = () => { tools.spin.hidden = reduced.matches; if (reduced.matches) stop(); };
  reduced.addEventListener('change', motion);
  motion();
  tools.in.onclick = () => magnify(1.2);
  tools.out.onclick = () => magnify(1 / 1.2);
  tools.reset.onclick = reset;
  canvas.onwheel = e => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    magnify(Math.exp(-e.deltaY * .002));
  };
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    stop();
    drag = e;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (e.pointerId !== drag?.pointerId) return;
    const sensitivity = 180 / Math.min(canvas.clientWidth, canvas.clientHeight);
    turn((e.clientX - drag.clientX) * sensitivity, (e.clientY - drag.clientY) * sensitivity);
    drag = e;
  };
  canvas.onlostpointercapture = () => { drag = null; };
  dialog.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['+', '=', '-'].includes(e.key)) magnify(e.key === '-' ? 1 / 1.2 : 1.2);
    else if (e.key === '0') reset();
    else if (e.key.startsWith('Arrow')) {
      stop();
      const step = e.shiftKey ? 15 : 5;
      turn(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
        e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  find('.action').onclick = () =>
    download(new Blob([wireframeOBJ(points)], { type: 'text/plain' }), 'face-' + number(id) + '.obj');
  find('.round').onclick = () => dialog.close();
  dialog.onclose = () => {
    stop();
    drag = points = null;
    canvas.width = 0;
  };
  new ResizeObserver(render).observe(canvas);

  return function open() {
    const frame = media.frame;
    if (dialog.open || !frame || (viewer.view === 'blur' && !viewer.hidden)) return;
    const face = frame.faces.find(f => f.id === getSelected());
    if (!face) return;
    points = geometry(face.points, frame.canvas.width, frame.canvas.height);
    if (!points.length) return;
    if (media.current?.moving && !media.paused) media.toggle();
    id = face.id;
    view = { mirror: !!frame.mirror, mesh: true };
    dialog.style.setProperty('--model', color(id));
    find('.model-meta').textContent = label(id) + '  ·  ' + points.length + ' points' +
      (media.current?.live ? '  ·  Camera on' : '');
    dialog.showModal();
    reset();
  };
}
