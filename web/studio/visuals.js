// Creator tools operate on the same local, unmirrored pixels as the face tracker.
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
const frames = { none: "None", round: "Round", square: "Square", cat: "Cat-eye", aviator: "Aviator" };
const cuts = { none: "Original", fringe: "Side fringe", bob: "Bob", waves: "Waves" };
const metals = { "#25232b": "Black", "#eeb96d": "Gold", "#c5d4df": "Silver", "#b5644c": "Copper", "#6c9ee2": "Blue", "#e69ab3": "Pink" };
const hairColors = { "#241e25": "Black", "#593728": "Brown", "#99422a": "Auburn", "#dbaf75": "Blonde", "#b0aab4": "Silver", "#c47798": "Pink" };
const lips = { none: "None", "#bb4365": "Rose", "#e35f4b": "Coral", "#7d204d": "Berry", "#bd1228": "Red", "#ac6553": "Nude" };
const lights = {
  natural: null, golden: ["#ffb755", "#fa9068"], arctic: ["#77f3ec", "#8db1ff"], club: ["#65bdff", "#f253c9"],
};

const initialLook = {
  tab: "frames", frame: "round", metal: "#eeb96d", size: 100, tinted: false,
  cut: "none", hair: "#593728", lip: "none", strength: 55, blush: 0,
};

function colorFor(palette, text) {
  const words = text.split(" ");
  return Object.keys(palette).find(hex => words.includes(palette[hex].toLowerCase()));
}

// A small, deterministic vocabulary. Edits compound across prompts, including
// abbreviated follow-ups like "smaller" and "make them silver".
export function editLook(prompt, current = initialLook) {
  const look = { ...current };
  let applied = false;
  const phrases = prompt.toLowerCase().split(/[,;.+]|\b(?:with|and|plus|then)\b/);
  for (let text of phrases) {
    text = text.replace(/[-–—]/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
    if (!text) continue;
    if (/^(?:undo all|reset|clear|remove|start over)( all| everything)?$/.test(text)) {
      Object.assign(look, initialLook, { frame: "none" });
      applied = true;
      continue;
    }
    const remove = /\b(?:no|without|off|remove|clear|delete|original)\b/.test(text);
    const frame = /\bcat ?eye/.test(text) ? "cat" : /\b(?:rectang|square|boxy)/.test(text) ? "square"
      : /\baviator/.test(text) ? "aviator" : /\b(?:circle|circular|round|oval)/.test(text) ? "round" : null;
    const cut = /\b(?:bangs?|fringe)\b/.test(text) ? "fringe" : /\b(?:bob|short|shorter)\b/.test(text) ? "bob"
      : /\b(?:long|longer|waves|wavy|curls?|curly)\b/.test(text) ? "waves" : null;
    const hair = colorFor(hairColors, text.replace(/\b(?:ginger|red|copper)\b/, "auburn").replace("brunette", "brown").replace(/\bblond\b/, "blonde"));
    const metal = colorFor(metals, text.replace(/\b(?:bronze|brown|red)\b/, "copper").replace("golden", "gold"));
    const lip = colorFor(lips, text.replace(/\b(?:pink|rosy)\b/, "rose").replace(/\b(?:plum|purple|burgundy)\b/, "berry"));
    const smaller = /\b(?:small|smaller|narrower|shrink|reduce)\b/.test(text);
    const larger = /\b(?:big|bigger|oversized|large|larger|wider|enlarge)\b/.test(text);
    const tint = /\b(?:sunglasses|shades|tint(?:ed)?)\b/.test(text);
    const clearTint = /\b(?:clear lenses|no tint|without tint|remove tint|untinted)\b/.test(text);
    const subtle = /\b(?:light|lighter|subtle|less|softer|soft|faint|natural)\b/.test(text);
    const bold = /\b(?:strong|stronger|bold|more|darker|intense)\b/.test(text);
    const makeup = /\b(?:lipstick|lips?|makeup|blush|rouge|gloss)\b/.test(text);
    const style = cut || /\bhair/.test(text);
    const eyewear = frame || tint || clearTint || smaller || larger || /\b(?:eyeglasses|glasses|eyewear|specs|frames?|lenses)\b/.test(text);
    const hairFollowup = look.tab === "hair" && (hair || subtle || bold);
    const makeupFollowup = look.tab === "makeup" && (lip || subtle || bold);
    if (style || (!makeup && !eyewear && (hairFollowup || hair && !lip && !metal))) {
      look.tab = "hair";
      look.cut = remove ? "none" : cut || (look.cut === "none" ? "bob" : look.cut);
      if (hair) look.hair = hair;
      else if (subtle) look.hair = look.hair === "#241e25" ? "#593728" : "#dbaf75";
      else if (bold || /\bdark\b/.test(text)) look.hair = ["#593728", "#241e25"].includes(look.hair) ? "#241e25" : "#593728";
    } else if (makeup || (!eyewear && (makeupFollowup || lip && !metal))) {
      look.tab = "makeup";
      if (/\b(?:blush|rouge|makeup)\b/.test(text)) look.blush = remove ? 0 : subtle ? 20 : bold ? 80 : 45;
      if (!/\b(?:blush|rouge)\b/.test(text) || /\blip/.test(text)) {
        look.lip = remove ? "none" : lip || (look.lip === "none" ? "#bb4365" : look.lip);
        if (bold || subtle) look.strength = bold ? 85 : 30;
      }
    } else if (eyewear || metal) {
      look.tab = "frames";
      look.frame = remove && !clearTint ? "none" : frame || (look.frame === "none" ? "round" : look.frame);
      if (tint || clearTint) look.tinted = !clearTint;
      if (metal) look.metal = metal;
      if (smaller || larger) look.size = clamp(look.size + (smaller ? -10 : 10), 80, 120);
    } else continue;
    applied = true;
  }
  return applied ? look : null;
}

function lookPanel(ui, state) {
  const form = document.createElement("form");
  form.className = "look-prompt";
  form.innerHTML = `<label for="look-edit">Describe a change</label>
    <div><input id="look-edit" type="text" maxlength="160" autocomplete="off" placeholder="Gold aviators, red lipstick">
    <button aria-label="Apply change" title="Apply change"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M13 5l7 7-7 7"/></svg></button></div>
    <small role="status"></small>`;
  ui.root.append(form);
  const input = form.querySelector("input");
  const status = form.querySelector("small");
  input.oninput = () => { status.textContent = ""; };
  form.onsubmit = event => {
    event.preventDefault();
    const result = editLook(input.value, state);
    if (!result) {
      status.classList.remove("applied");
      status.textContent = "Try “pink cat-eye frames”, “blonde bob” or “soft blush”.";
      return;
    }
    Object.assign(state, result);
    status.classList.add("applied");
    status.textContent = "Applied";
    input.value = "";
    input.focus();
    render();
  };

  let tabs;
  const set = key => value => {
    state[key] = value;
    status.textContent = "";
  };
  // A color or intensity change should be visible even if the layer was off.
  function layer(label, key, options, fallback) {
    const row = ui.select(label, state[key], options, set(key));
    return property => value => {
      if (state[key] === "none") {
        state[key] = fallback;
        row.querySelector("select").value = fallback;
      }
      set(property)(value);
    };
  }
  function render() {
    while (form.nextSibling) form.nextSibling.remove();
    tabs = ui.segments("Adjust", state.tab, { frames: "Frames", hair: "Hair", makeup: "Makeup" }, tab => {
      state.tab = tab;
      controls();
    });
    controls();
  }
  function controls() {
    while (tabs.nextSibling) tabs.nextSibling.remove();
    if (state.tab === "frames") {
      const updateFrame = layer("Shape", "frame", frames, "round");
      ui.swatches("Color", state.metal, metals, updateFrame("metal"));
      ui.range("Size", state.size, 80, 120, 1, "%", updateFrame("size"));
      ui.toggle("Tint lenses", state.tinted, updateFrame("tinted"));
    } else if (state.tab === "hair") {
      const updateHair = layer("Hairstyle", "cut", cuts, "bob");
      ui.swatches("Color", state.hair, hairColors, updateHair("hair"));
      ui.note("These illustrated styles sit over your hair. Tie it back for a closer preview.");
    } else {
      const updateLips = layer("Lip color", "lip", lips, "#bb4365");
      ui.range("Lip intensity", state.strength, 0, 100, 1, "%", updateLips("strength"));
      ui.range("Blush", state.blush, 0, 100, 1, "%", set("blush"));
    }
    ui.button("Clear look", () => {
      Object.assign(state, initialLook, { frame: "none", tab: state.tab });
      input.value = "";
      status.textContent = "";
      input.focus();
      controls();
    });
  }
  render();
}

function halo(ctx, x, y, radius, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

const outerLip = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
const innerLip = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];

function makeup(ctx, p, width, look) {
  ctx.save();
  if (look.blush) {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = look.blush / 125;
    for (const i of [50, 280]) halo(ctx, p[i].x, p[i].y, width * 0.17, "#f3476b");
  }
  if (look.lip !== "none") {
    ctx.beginPath();
    for (const ring of [outerLip, innerLip]) {
      ctx.moveTo(p[ring[0]].x, p[ring[0]].y);
      for (const i of ring) ctx.lineTo(p[i].x, p[i].y);
      ctx.closePath();
    }
    ctx.fillStyle = look.lip;
    ctx.globalAlpha = look.strength / 100;
    ctx.globalCompositeOperation = "soft-light";
    ctx.fill("evenodd");
    ctx.globalAlpha *= 0.65;
    ctx.globalCompositeOperation = "source-over";
    ctx.fill("evenodd");
  }
  ctx.restore();
}

const lensOutlines = {
  round: "M-.4 0a.4 .395 0 1 0 .8 0a.4 .395 0 1 0 -.8 0Z",
  square: "M-.36-.29 Q-.43-.28-.42-.17 L-.38.16 Q-.36.30-.22.31 Q.06.34 .26.29 Q.39.26.41.13 L.44-.2 Q.45-.3.34-.31 Q0-.34-.36-.29Z",
  cat: "M-.40-.14 C-.32-.32.27-.31.50-.40 C.48.05.34.29.1.31 C-.2.33-.39.14-.4-.14Z",
  aviator: "M-.41-.08 C-.43-.29-.2-.31.15-.32 C.38-.33.43-.20.44.02 C.47.4.21.47-.06.36 Q-.35.22-.41-.08Z",
};

function eyewear(ctx, p, look) {
  // Place each lens over its own eye, so the far side naturally narrows in profile.
  const left = p[33], right = p[263];
  const span = Math.hypot(right.x - left.x, right.y - left.y);
  if (span < 5) return;
  const angle = Math.atan2(right.y - left.y, right.x - left.x);
  const unit = span / 1.48;
  const rim = look.metal === "#25232b" ? 0.045 : 0.024;
  const outline = new Path2D(lensOutlines[look.frame]);
  ctx.save();
  ctx.translate((p[133].x + p[362].x) / 2, (p[133].y + p[362].y) / 2);
  ctx.rotate(angle);
  ctx.scale(unit, unit);
  const chrome = ctx.createLinearGradient(0, -0.38, 0, 0.38);
  for (const [at, color] of [[0, "#fff8e2"], [.09, look.metal], [.34, "#302231"], [.49, look.metal], [.61, "#fffcf4"], [1, look.metal]]) {
    chrome.addColorStop(at, color);
  }
  const finish = rim > .03 ? look.metal : chrome;
  const line = (d, width = rim) => {
    ctx.strokeStyle = finish;
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(d));
  };
  ctx.lineCap = "round";
  const gap = 0.5 - 0.40 * look.size / 100;
  line(`M-${gap} .01 Q0 -.11 ${gap} .01`);
  if (look.frame === "aviator") line("M-.22-.21 Q0-.25.22-.21", .019);
  for (const side of [-1, 1]) {
    ctx.save();
    const inner = side < 0 ? p[133] : p[362], outer = side < 0 ? left : right;
    const scaleX = clamp(Math.hypot(inner.x - outer.x, inner.y - outer.y) / (unit * .48), .55, 1.22);
    ctx.scale(side * scaleX, 1);
    ctx.translate(.5, .035);
    ctx.scale(look.size / 100, look.size / 100);
    line("M.39-.11 L.56-.17", .032);
    ctx.shadowColor = "#20122065";
    ctx.shadowBlur = unit * .035;
    ctx.shadowOffsetY = unit * .032;
    const glass = ctx.createLinearGradient(-.1, -.3, .12, .4);
    glass.addColorStop(0, look.tinted ? "#211931ef" : "#e0f9ff44");
    glass.addColorStop(.6, look.tinted ? "#352739d9" : "#78b6ad0b");
    glass.addColorStop(1, look.tinted ? "#71444398" : "#efd7c21a");
    ctx.fillStyle = glass;
    ctx.fill(outline);
    ctx.lineWidth = rim * 1.55;
    ctx.strokeStyle = "#120d1b90";
    ctx.stroke(outline);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = finish;
    ctx.lineWidth = rim;
    ctx.stroke(outline);
    ctx.clip(outline);
    ctx.fillStyle = "#ffffff17";
    ctx.fill(new Path2D("M.15-.4H.31L-.06.4H-.22Z M.35-.4H.39L.02.4H-.02Z"));
    ctx.restore();
  }
  ctx.restore();
}

// Paint a deterministic set of curved locks once per style. In live mode only
// the texture's head-relative transform changes, avoiding per-frame hair jitter.
function hairstyle(look) {
  const texture = document.createElement("canvas");
  texture.width = 1200;
  texture.height = 1440;
  const g = texture.getContext("2d");
  g.setTransform(600, 0, 0, 600, 600, 360);
  const fringe = look.cut === "fringe";
  const waves = look.cut === "waves";
  const root = fringe ? -.23 : -.08;
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const jitter = size => (random() - .5) * size;
  const tints = [look.hair, "#100609", "#ffdba6"];
  for (const side of [-1, 1]) {
    // The outer layer has a wider silhouette and darker roots. Each lock
    // has its own bend, shine band and tapered ends.
    for (let i = 35; i >= 0; i--) {
      const t = i / 35, sweep = side === 1 && fringe;
      const temple = .46 + .27 * t + jitter(.045);
      const bend = jitter(.12);
      const end = jitter(.14);
      const length = waves ? 1.39 + random() * .39 : fringe ? .51 + .06 * t : 1 + jitter(.035);
      const gradient = g.createLinearGradient(jitter(.28), -.44, -.28, 1.5 + jitter(.5));
      const gleam = .28 + jitter(.055);
      for (const [at, color] of [[0, 1], [.15, 0], [gleam, 2], [.38, 0], [.52, 1], [.66, 0], [.74, 1], [.86, 0], [1, 1]]) {
        gradient.addColorStop(at, tints[color]);
      }
      for (let strand = 0; strand < 80; strand++) {
        const u = t + jitter(.085);
        const x = side * (temple + jitter(.04));
        const y = .3 + jitter(.06);
        const top = -.09 - .34 * u;
        g.beginPath();
        g.moveTo(root + jitter(.04) + .09 * t, top + jitter(.048));
        g.bezierCurveTo(root + side * .2, (sweep ? .26 : -.05) * (1 - u) - .53 * u + jitter(.045),
          x + bend, (sweep ? .05 : -.09) - .31 * u + jitter(.072), x, y);
        if (waves) {
          g.bezierCurveTo(x - bend, .62, x + side * .19, .5 + u * .17, x + side * .06, .79 + bend);
          g.bezierCurveTo(x - side * (.21 + bend), 1.12, x + side * .42, 1.19, x + end + jitter(.08), length + jitter(.16));
        } else if (fringe) {
          g.quadraticCurveTo(x, .46, side * (.52 + .06 * t) + end * .5, length + jitter(.09));
        } else {
          g.bezierCurveTo(x - bend, .61, x + side * (.11 + end), .93, x - side * .11 + end * .48, length + jitter(.029));
        }
        if (strand < 18) {
          g.strokeStyle = look.hair;
          g.lineWidth = .015;
          g.globalAlpha = .84;
          g.stroke();
          g.strokeStyle = gradient;
          g.globalAlpha = .2;
        } else {
          g.lineWidth = .0008 + random() * .002;
          g.globalAlpha = .048 + random() * .104;
          g.strokeStyle = random() < .86 ? tints[1] : tints[2];
        }
        g.stroke();
      }
    }
  }

  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 1;
  const depth = g.createLinearGradient(-.8, -.4, .9, 1.54);
  depth.addColorStop(0, "#00000985");
  depth.addColorStop(.2, "#ffd88f16");
  depth.addColorStop(.44, "#1e080b65");
  depth.addColorStop(.57, "#c6fffa0d");
  depth.addColorStop(.75, "#1e080b79");
  depth.addColorStop(1, "#12050b99");
  g.fillStyle = depth;
  g.fillRect(-1, -.6, 2, 2.4);
  halo(g, root, -.17, .26, "#12050b8d");
  halo(g, -.48, -.17, .32, "#ffce981e");
  halo(g, .66, .19, .32, "#96fff929");
  return texture;
}

function drawLook(ctx, face, look, texture) {
  const { width, height } = ctx.canvas;
  const p = face.points.map(point => ({ x: point.x * width, y: point.y * height }));
  makeup(ctx, p, face.width * width, look);
  if (look.frame !== "none") eyewear(ctx, p, look);
  if (!texture) return;
  const forehead = p[10], chin = p[152];
  const h = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);
  const w = Math.hypot(p[234].x - p[454].x, p[234].y - p[454].y);
  ctx.save();
  ctx.translate(forehead.x, forehead.y);
  ctx.rotate(Math.atan2(p[263].y - p[33].y, p[263].x - p[33].x));
  ctx.shadowColor = "#18060795";
  ctx.shadowOffsetY = h * .026;
  ctx.shadowBlur = h * .042;
  ctx.drawImage(texture, -w, -.6 * h, w * 2, h * 2.4);
  ctx.restore();
}

function lighting(ctx, options, face) {
  const { width, height } = ctx.canvas;
  const x = (face?.x ?? .5) * width;
  const y = (face?.y ?? .5) * height;
  ctx.save();
  const pair = lights[options.light];
  if (pair) {
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = options.intensity / 120;
    halo(ctx, x - width * .4, y - height * .22, width * .65, pair[0]);
    halo(ctx, x + width * .42, y + height * .12, width * .60, pair[1]);
  }
  if (options.lens === "vignette") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const edge = ctx.createRadialGradient(x, y, 0, x, y, Math.hypot(width, height) * .55);
    edge.addColorStop(.24, "#04041200");
    edge.addColorStop(1, "#040412d4");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
  } else if (options.lens === "flare") {
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = .8;
    halo(ctx, x - width * .29, y - height * .29, width * .29, "#ffd6af");
    for (let i = 0; i < 5; i++) {
      halo(ctx, x + width * (.10 + i * .06), y + height * (.1 + i * .06), width * (.04 + i * .005), "#4f467b");
    }
  }
  ctx.restore();
}

function burst(ctx, face, kind, age, still) {
  if (age < 0 || age > 1600) return;
  const { width, height } = ctx.canvas;
  const shape = new Path2D(kind === "hearts"
    ? "M0 1 C-2-.3-.7-1.5 0-.6 C.7-1.5 2-.3 0 1Z"
    : "M0-1 Q.13-.13 1 0 Q.13.13 0 1 Q-.13.13-1 0 Q-.13-.13 0-1Z");
  const palette = kind === "hearts" ? ["#ff6595", "#ffabb9", "#ff4064"] : ["#ffe691", "#ecfaff", "#99ffdf"];
  const t = still ? .52 : age / 1600;
  const origin = (face?.width ?? .25) * width * .53;
  for (let i = 0; i < 28; i++) {
    const speed = 1 + (i * 13 % 29) / 24;
    const side = i % 2 ? 1 : -1;
    const dx = origin + t * width * (.08 + .22 * ((i * 17 % 29) / 29));
    const dy = height * (.18 - speed * t + .95 * t * t);
    const size = height * (.01 + .015 * (i % 5) / 4);
    ctx.save();
    ctx.translate(width * (face?.x ?? .5) + side * dx, height * (face?.y ?? .5) + dy);
    ctx.rotate(side * Math.sin(5 * t + i) * .4);
    ctx.scale(size, size);
    ctx.globalAlpha = Math.min(1, t * 8, (1 - t) * 4);
    ctx.fillStyle = palette[i % 3];
    ctx.fill(shape);
    ctx.restore();
  }
}

// A held expression fires once. Hysteresis keeps noisy scores near the
// threshold from repeatedly starting the animation.
export function expressionGate() {
  let armed = true;
  let last = -Infinity;
  return (strength, now) => {
    if (strength < .24) armed = true;
    if (armed && strength > .5 && now - last > 1800) {
      armed = false;
      last = now;
      return true;
    }
    return false;
  };
}

const fullFrame = { x: 0, y: 0, size: 1 };

export function targetCrop(face, faceHeight) {
  if (!face || face.height <= 0) return fullFrame;
  const size = clamp(face.height / (faceHeight / 100), .4, 1);
  return {
    x: clamp(face.x - size * .5, 0, 1 - size),
    y: clamp(face.y - size * .5, 0, 1 - size),
    size,
  };
}

function framing() {
  let crop, last, seen, layer;
  return (ctx, source, face, options, now, age) => {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const target = targetCrop(face, options.height);
    if (face) seen = now;
    if (!options.auto) crop = fullFrame;
    else if (!crop) crop = target;
    else if (face || now - seen > 350) {
      const blend = 1 - Math.exp(-(now - last) / (650 - options.speed * 6));
      crop = Object.fromEntries(Object.keys(crop).map(key => [key, crop[key] + (target[key] - crop[key]) * blend]));
    }
    last = now;
    const { x, y, size } = crop;
    ctx.drawImage(source, x * w, y * h, size * w, size * h, 0, 0, w, h);

    if (!face || !options.dolly || age < 0 || age >= 1800) return;
    // Hold face scale while pushing the surrounding image in. Feathered head
    // and shoulder masks approximate the foreground without a second model.
    layer ??= document.createElement("canvas");
    if (layer.width !== w || layer.height !== h) {
      layer.width = w;
      layer.height = h;
    }
    const fx = (face.x - x) * w / size, fy = (face.y - y) * h / size;
    const zoom = 1 + options.depth / 100 * Math.sin(Math.PI * age / 1800) ** 2;
    const bg = layer.getContext("2d");
    bg.save();
    bg.drawImage(source, x * w, y * h, size * w, size * h, fx * (1 - zoom), fy * (1 - zoom), w * zoom, h * zoom);
    bg.globalCompositeOperation = "destination-out";
    bg.translate(fx, fy);
    bg.scale(face.width * w / size, face.height * h / size);
    const hold = (y, inner, outer) => {
      const feather = bg.createRadialGradient(0, y, inner, 0, y, outer);
      feather.addColorStop(0, "black");
      feather.addColorStop(1, "transparent");
      bg.fillStyle = feather;
      bg.fillRect(-outer, y - outer, outer * 2, outer * 2);
    };
    hold(0, .65, 1.08);
    hold(1.25, .78, 1.1);
    bg.restore();
    ctx.drawImage(layer, 0, 0);
  };
}

export function createVisuals() {
  const look = { ...initialLook };
  const effects = { light: "club", lens: "vignette", intensity: 55, trigger: "smile", reaction: "sparks" };
  const camera = { auto: true, height: 60, speed: 60, dolly: true, depth: 12 };
  let mode, gate, crop, start, texture, textureKey, still;
  const preview = () => { start = performance.now(); };
  const setting = (options, key) => value => { options[key] = value; };

  function mount(name, ui) {
    mode = name;
    gate = expressionGate();
    crop = framing();
    start = -Infinity;
    still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (mode === "tryon") {
      lookPanel(ui, look);
    } else if (mode === "effects") {
      ui.select("Lighting", effects.light, { natural: "Original", golden: "Golden hour", arctic: "Arctic", club: "Neon" }, setting(effects, "light"));
      ui.range("Intensity", effects.intensity, 0, 100, 1, "%", setting(effects, "intensity"));
      ui.select("Lens", effects.lens, { clear: "Clear", vignette: "Vignette", flare: "Flare" }, setting(effects, "lens"));
      ui.select("Trigger", effects.trigger, { smile: "Smile", wink: "Wink", browRaise: "Raised brows", jawOpen: "Open mouth", off: "Manual" }, value => {
        effects.trigger = value;
        gate = expressionGate();
      });
      ui.segments("Overlay", effects.reaction, { sparks: "Sparkles", hearts: "Hearts" }, value => {
        effects.reaction = value;
        preview();
      });
      ui.button("Test reaction", preview);
    } else if (mode === "framing") {
      ui.toggle("Auto framing", camera.auto, setting(camera, "auto"));
      ui.range("Target face height", camera.height, 30, 80, 1, "%", setting(camera, "height"));
      ui.range("Follow speed", camera.speed, 0, 100, 1, "%", setting(camera, "speed"));
      ui.toggle("Dolly zoom", camera.dolly, value => {
        camera.dolly = value;
        test.disabled = !value;
      });
      ui.range("Zoom depth", camera.depth, 5, 25, 1, "%", setting(camera, "depth"));
      const test = ui.button("Test dolly zoom", preview);
      test.disabled = !camera.dolly;
      ui.note("Raise your brows or open your mouth wide to zoom the background around your face.");
    }
  }

  function frame(ctx, source, face, now) {
    const { width, height } = ctx.canvas;
    if (mode === "framing") {
      if (camera.dolly && face && gate(Math.max(face.browRaise, face.jawOpen), now)) start = now;
      crop(ctx, source, face, camera, now, now - start);
      return;
    }
    ctx.drawImage(source, 0, 0, width, height);
    if (mode === "effects") {
      lighting(ctx, effects, face);
      if (face) {
        const signal = effects.trigger === "wink" ? Math.abs(face.blinkLeft - face.blinkRight) : face[effects.trigger];
        if (gate(signal ?? 0, now)) start = now;
      }
      burst(ctx, face, effects.reaction, now - start, still);
    } else if (mode === "tryon" && face) {
      if (textureKey !== look.cut + look.hair) {
        textureKey = look.cut + look.hair;
        texture = look.cut === "none" ? null : hairstyle(look);
      }
      drawLook(ctx, face, look, texture);
    }
  }

  return {
    mount, frame,
    dispose() {
      crop = texture = textureKey = null;
    },
  };
}
