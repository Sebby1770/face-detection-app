import { $, clamp } from './ui.js';
import { EDGES, CONTOURS } from './tracker.js';

const palette = {
  '#78ffd6': 'Mint', '#7fb9ff': 'Sky', '#c29cff': 'Lilac', '#ffaa8c': 'Coral', '#ffffff': 'White',
};

export function drawFace(ctx, face, style) {
  const { width, height } = ctx.canvas;
  const points = face.points.map(p => [p.x * width, p.y * height]);
  const unit = clamp(width * face.width / 290, .75, 3);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = style.color;
  if (style.view !== 'points') {
    const lines = style.view === 'mesh' ? EDGES : CONTOURS;
    ctx.globalAlpha = style.opacity * (style.view === 'mesh' ? .0063 : .01);
    ctx.lineWidth = unit * (style.view === 'mesh' ? .86 : 1.85);
    ctx.beginPath();
    for (const [a, b] of lines) {
      ctx.moveTo(...points[a]);
      ctx.lineTo(...points[b]);
    }
    ctx.stroke();
  }
  if (style.dots || style.view === 'points') {
    const radius = unit * (style.view === 'points' ? 2.1 : 1.76);
    ctx.globalAlpha = style.opacity / 100;
    ctx.beginPath();
    for (const [x, y] of points) {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  if (style.bounds) {
    ctx.globalAlpha = .88;
    ctx.lineWidth = unit * 1.4;
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const a = (face.x + x * .6 * face.width) * width;
      const b = (face.y + y * .58 * face.height) * height;
      ctx.beginPath();
      ctx.moveTo(a, b - y * unit * 20);
      ctx.lineTo(a, b);
      ctx.lineTo(a - x * unit * 20, b);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function createMesh() {
  const style = { view: 'mesh', color: Object.keys(palette)[0], opacity: 80, dots: true, bounds: false };
  return {
    mount(mode, ui) {
      const update = () => { dots.hidden = style.view === 'points'; };
      ui.segments('Overlay style', style.view, { mesh: 'Mesh', points: 'Points', contours: 'Contours' },
        value => { style.view = value; update(); });
      ui.range('Opacity', style.opacity, 0, 100, 1, '%', value => { style.opacity = value; });
      ui.swatches('Color', style.color, palette, value => { style.color = value; });
      const dots = ui.toggle('Landmark dots', style.dots, value => { style.dots = value; });
      ui.toggle('Bounding box', style.bounds, value => { style.bounds = value; });
      update();
    },
    frame(ctx, source, face, now, mirrored, faces) {
      ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height);
      for (const detected of faces) drawFace(ctx, detected, style);
    },
  };
}

// Oblique view of the three rotation planes. The same transformation drives
// both the rings and the signed degree readouts in mirrored preview space.
export function showPose(face, mirrored) {
  const ctx = $('gimbal').getContext('2d');
  ctx.clearRect(0, 0, 360, 284);
  const [yaw, pitch, roll] = ['yaw', 'pitch', 'roll'].map(key => {
    const angle = (face?.[key] || 0) * (mirrored && key !== 'pitch' ? -1 : 1);
    $(key).textContent = face ? angle.toFixed(1) + '°' : '—';
    return angle * Math.PI / 180;
  });
  function rotate(a, b, angle) {
    return [a * Math.cos(angle) - b * Math.sin(angle), b * Math.cos(angle) + a * Math.sin(angle)];
  }
  function project(x, y, z) {
    [y, z] = rotate(y, z, -pitch);
    [x, z] = rotate(x, z, -yaw);
    [x, y] = rotate(x, y, roll);
    [x, z] = rotate(x, z, -.54);
    [y, z] = rotate(y, z, -.32);
    return [180 + x * 120, 142 + y * 120, z];
  }
  // Latitude lines make the orientation visible even when a ring is edge-on.
  ctx.globalAlpha = face ? 1 : .3;
  const globe = ctx.createRadialGradient(140, 88, 1, 180, 142, 120);
  globe.addColorStop(0, '#b4f6ff13');
  globe.addColorStop(.8, '#4ba9ef05');
  globe.addColorStop(1, '#76e1f915');
  ctx.fillStyle = globe;
  ctx.beginPath();
  ctx.arc(180, 142, 120, 0, 2 * Math.PI);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#9fd4f228';
  ctx.stroke();
  for (let lat = -3; lat <= 3; lat++) {
    const angle = lat * Math.PI / 8;
    const radius = Math.cos(angle);
    ctx.beginPath();
    for (let n = 0; n <= 84; n++) {
      const t = n * Math.PI / 42;
      const [x, y, z] = project(radius * Math.cos(t), Math.sin(angle), radius * Math.sin(t));
      if (z > 0) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  for (const front of [false, true]) {
    for (const [axis, color] of ['#79f5ce', '#85baff', '#c7a4ff'].entries()) {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = front ? 3 : 2.1;
      ctx.globalAlpha = !face ? .17 : front ? .92 : .35;
      const plane = angle => {
        const a = Math.cos(angle), b = Math.sin(angle);
        return [project(a, 0, b), project(0, a, b), project(a, b, 0)][axis];
      };
      ctx.beginPath();
      for (let n = 0; n <= 120; n++) {
        const [x, y, z] = plane(n * Math.PI / 60);
        if ((z >= 0) === front) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
      if (!front) continue;
      const [x, y] = plane([.43, 2.62, 3.93][axis]);
      ctx.shadowBlur = 16;
      ctx.shadowColor = color;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, 2 * Math.PI);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}
