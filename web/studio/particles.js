// Project a sparse cloud at several depths. Keep the background cheap on high-DPI screens.
export function particles(canvas) {
  const ctx = canvas.getContext('2d');
  const dust = Array.from({ length: 750 }, () => ({
    x: Math.random() - .5, y: Math.random() - .5, z: .48 + Math.random(),
    phase: Math.random() * Math.PI * 2, radius: .28 + Math.random() * .86,
  }));
  let active = true, frame, last = 0;
  function draw(t) {
    if (active) frame = requestAnimationFrame(draw);
    if (t && t - last < 60) return;
    last = t;
    const ratio = Math.min(devicePixelRatio, 1.5);
    const w = innerWidth, h = innerHeight;
    if (Math.floor(w * ratio) !== canvas.width || Math.floor(h * ratio) !== canvas.height) {
      canvas.width = w * ratio;
      canvas.height = h * ratio;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const angle = t * .00005;
    for (const p of dust) {
      const z = p.z + .07 * Math.cos(angle + p.phase);
      const x = w * (.5 + (p.x + .035 * Math.sin(angle)) / z);
      const y = h * (.5 + (p.y + .045 * Math.cos(angle + p.phase)) / z);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      ctx.fillStyle = x < w * .6 ? '#9bffe1' : '#c0d1ff';
      ctx.globalAlpha = (.30 + .16 * Math.sin(angle * 4 + p.phase)) / z;
      ctx.beginPath();
      ctx.arc(x, y, p.radius / z, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return enabled => {
    cancelAnimationFrame(frame);
    canvas.hidden = !enabled;
    active = enabled && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (enabled) draw(0);
  };
}
