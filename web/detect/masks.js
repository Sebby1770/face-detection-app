// Source-space boxes. Round outwards so the edge pixels never fall outside a mask.
function region({ x, y, width, height }, padding, source) {
  const dx = width * (.5 + padding), dy = height * (.5 + padding);
  const left = Math.max(0, Math.floor((x - dx) * source.width));
  const top = Math.max(0, Math.floor((y - dy) * source.height));
  const right = Math.min(source.width, Math.ceil((x + dx) * source.width));
  const bottom = Math.min(source.height, Math.ceil((y + dy) * source.height));
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : null;
}

/**
 * Draw over an already painted frame. The context may be mirrored. Hand-drawn
 * boxes use exact bounds and can never be removed by a per-face reveal.
 * Only supply a revealed set for still photos.
 */
export function paintMasks(ctx, source, faces, {
  maskStyle = 'blur', padding = .28, tile, manual = [], revealed,
} = {}) {
  const pad = Number.isFinite(padding) ? Math.max(0, padding) : .28;
  const boxes = faces.map(face => region(face, pad, source));
  const areas = !boxes.length || boxes.includes(null)
    ? [[0, 0, source.width, source.height]]
    : boxes.filter((_, i) => !revealed?.has(faces[i].id));
  for (const box of manual) {
    const area = region(box, 0, source);
    if (area) areas.push(area);
  }

  ctx.save();
  ctx.fillStyle = '#10141d';
  if (maskStyle !== 'solid' && !tile) {
    tile = document.createElement('canvas');
    tile.width = tile.height = 6;
  }
  for (const area of areas) {
    if (maskStyle === 'solid' || area[2] <= tile.width || area[3] <= tile.height) {
      ctx.fillRect(...area);
      continue;
    }
    // Remove fine detail before scaling back up. Smoothing the small grid
    // produces a soft mask even if the browser lacks canvas blur filters.
    const scratch = tile.getContext('2d');
    scratch.imageSmoothingEnabled = true;
    scratch.drawImage(source, ...area, 0, 0, tile.width, tile.height);
    ctx.imageSmoothingEnabled = maskStyle === 'blur';
    ctx.drawImage(tile, ...area);
  }
  ctx.restore();
}

// Keep recent boxes for a short time when one of several tracks drops out.
// Total tracking loss still returns [] to trigger the full-frame fallback.
export function createMaskHistory() {
  const recent = new Map();
  return (faces, seconds) => {
    for (const [id, box] of recent) {
      if (seconds < box.time || seconds - box.time > .5) recent.delete(id);
    }
    const current = new Set();
    for (const { id, x, y, width, height } of faces) {
      if (id == null) continue;
      current.add(id);
      recent.set(id, { x, y, width, height, time: seconds });
    }
    if (!faces.length) return [];
    const masks = [...faces];
    for (const [id, box] of recent) {
      if (!current.has(id)) {
        const growth = 1 + (seconds - box.time);
        masks.push({ x: box.x, y: box.y, width: box.width * growth, height: box.height * growth });
      }
    }
    return masks;
  };
}
