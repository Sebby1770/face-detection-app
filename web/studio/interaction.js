import { clamp, element, timecode } from './ui.js';

// Require a sustained, asymmetric closure. A wink issues one click and the
// gesture must return to neutral before it can fire again.
export function winkClick() {
  let since, armed = false;
  return (face, now) => {
    if (!face) {
      armed = false;
      since = undefined;
      return false;
    }
    const shut = Math.max(face.blinkLeft, face.blinkRight);
    const open = Math.min(face.blinkLeft, face.blinkRight);
    if (shut < .35) armed = true;
    if (shut < .62 || open > .27) since = undefined;
    else if (armed) {
      since ??= now;
      if (now - since >= 115) {
        armed = false;
        return true;
      }
    }
    return false;
  };
}

export function aim(face, base, sensitivity) {
  const factor = sensitivity / 100;
  return {
    x: clamp(.5 - factor * ((face.yaw - base.yaw) / 46 + (face.gazeX - base.gazeX) * .75)),
    y: clamp(.5 + factor * ((face.pitch - base.pitch) / 44 + (face.gazeY - base.gazeY) * .75)),
  };
}

const sampleScript = `Welcome to Faces Studio.

Use this teleprompter to rehearse a talk or record a short video.

Tilt your head to your right to scroll down. Tilt left to go back. Straighten up to hold your place.

Wink to start automatic scrolling, then wink again to pause.

Replace these words with your own script. Everything stays in this tab.`;

function reader(ui, overlay, settings) {
  const prompter = element('div', 'prompter', settings.script);
  prompter.tabIndex = 0;
  prompter.setAttribute('aria-label', 'Teleprompter');
  overlay.append(prompter);
  const script = element('textarea', 'script');
  script.value = settings.script;
  script.setAttribute('aria-label', 'Edit script');
  script.placeholder = 'Paste your script here';
  script.oninput = () => {
    prompter.textContent = settings.script = script.value;
    prompter.scrollTop = 0;
  };
  ui.root.append(script);
  let playing = false, fraction = 0;
  function setPlaying(on) {
    playing = on;
    play.textContent = on ? 'Pause scrolling' : 'Start scrolling';
    play.setAttribute('aria-pressed', on);
  }
  const play = ui.button('Start scrolling', () => {
    if (prompter.scrollTop + prompter.clientHeight >= prompter.scrollHeight - 1) prompter.scrollTop = 0;
    setPlaying(!playing);
  }, true);
  ui.range('Scroll speed', settings.speed, 5, 90, 5, ' px/s', v => { settings.speed = v; });
  ui.note('Tilt right to scroll down or left to go back. Hold a wink to click the play or pause button. The script stays out of recordings.');
  return (face, base, wink, dt) => {
    if (wink) play.click();
    if (!ui.demo && !face) return;
    const tilt = ui.demo ? 0 : base.roll - face.roll;
    const velocity = Math.abs(tilt) > 6 ? clamp(tilt / 12, -3, 3) : Number(playing);
    fraction += velocity * settings.speed * dt / 1000;
    prompter.scrollTop += Math.trunc(fraction);
    fraction %= 1;
    if (playing && prompter.scrollTop + prompter.clientHeight >= prompter.scrollHeight - 1) setPlaying(false);
  };
}

function game(ui, overlay, settings) {
  const orb = element('button', 'orb');
  const cursor = element('div', 'gaze-dot');
  const score = element('div', 'game-score');
  orb.setAttribute('aria-label', 'Hit target');
  overlay.append(orb, cursor, score);
  const setPosition = (node, x, y) => {
    node.style.left = x * 100 + '%';
    node.style.top = y * 100 + '%';
  };
  let x = .5, y = .5, tx = .28, ty = .4, points = 0, time = 0, dwell = 0;
  orb.hidden = cursor.hidden = true;
  const start = ui.button('Play 30 seconds', () => {
    points = dwell = 0;
    time = 30000;
    start.textContent = 'Restart round';
    setPosition(orb, tx, ty);
    cursor.hidden = orb.hidden = score.hidden = false;
  }, true);
  score.hidden = true;
  orb.onclick = () => {
    if (!time) return;
    points++;
    dwell = 0;
    tx = (tx > .5 ? .14 : .59) + Math.random() * .27;
    ty = .27 + Math.random() * .46;
    setPosition(orb, tx, ty);
  };
  ui.range('Sensitivity', settings.sensitivity, 50, 200, 5, '%', value => { settings.sensitivity = value; });
  ui.toggle('Dwell to click', settings.dwell, value => { settings.dwell = value; });
  ui.note(ui.demo ? 'Move your pointer over the glowing target. Click or hold still to score. Start your camera to use gaze and winks.'
    : 'Look straight ahead to center the cursor. Turn your head and eyes to aim. Wink or dwell for half a second to hit the target.');
  return (face, base, wink, dt) => {
    if (!time) return;
    if (!ui.demo && !face) {
      score.textContent = 'Paused · face the camera';
      dwell = 0;
      return;
    }
    time = Math.max(0, time - dt);
    score.textContent = points + (points === 1 ? ' hit  ·  ' : ' hits  ·  ') + timecode(Math.ceil(time / 1000));
    if (!time) {
      cursor.hidden = orb.hidden = true;
      start.textContent = 'Play again';
      return;
    }
    const target = ui.demo ? ui.pointer : aim(face, base, settings.sensitivity);
    const k = ui.demo ? 1 : 1 - Math.exp(-dt / 85);
    if (ui.demo || Math.max(face.blinkLeft, face.blinkRight) < .52) {
      x += (target.x - x) * k;
      y += (target.y - y) * k;
    }
    setPosition(cursor, x, y);
    const hit = Math.hypot((x - tx) * overlay.clientWidth, (y - ty) * overlay.clientHeight) < 42;
    dwell = hit && settings.dwell ? dwell + dt : 0;
    cursor.style.setProperty('--progress', dwell / 500 * 100 + '%');
    if (hit && (wink || dwell >= 500)) orb.click();
  };
}

export function createHands() {
  let overlay, tick, last, base, click;
  const settings = { activity: 'reader', script: sampleScript, speed: 30, sensitivity: 100, dwell: true };
  function mount(mode, ui) {
    overlay?.remove();
    overlay = element('div', 'hands-overlay');
    ui.stage.append(overlay);
    base = last = null;
    click = winkClick();
    ui.segments('Activity', settings.activity, { reader: 'Prompter', game: 'Targets' }, activity => {
      settings.activity = activity;
      ui.root.replaceChildren();
      mount(mode, ui);
    });
    tick = (settings.activity === 'reader' ? reader : game)(ui, overlay, settings);
    if (!ui.demo) ui.button('Recenter', () => { base = null; });
  }
  return {
    mount,
    frame(ctx, source, face, now) {
      ctx.drawImage(source, 0, 0);
      base ??= face;
      const dt = last && now - last < 500 ? now - last : 0;
      last = now;
      tick(face, base, click(face, now), dt);
    },
    dispose() { overlay?.remove(); },
  };
}

export function shieldGate() {
  let safeSince;
  return (faces, now, lock, threshold) => {
    const face = faces[0];
    let reason = '';
    if (lock) reason = 'Manual lock';
    else if (!face) reason = 'No visible face';
    else if (faces.length > 1) reason = 'Another face detected';
    else if (Math.abs(face.yaw) >= threshold || Math.abs(face.pitch) >= threshold + 6 ||
      Math.max(Math.abs(face.gazeX), Math.abs(face.gazeY)) > .68) reason = 'Looking away';
    if (reason) {
      safeSince = undefined;
      return reason;
    }
    safeSince ??= now;
    return now - safeSince >= 800 ? '' : 'Checking view';
  };
}

export function createShield() {
  let state, inspect, ui;
  const options = { threshold: 30, lock: false, background: true, effect: 'blur' };
  const tiny = document.createElement('canvas');
  const pixels = tiny.getContext('2d');
  const mask = document.createElement('canvas');
  const layer = mask.getContext('2d');
  function mount(mode, controls) {
    ui = controls;
    inspect = shieldGate();
    state = ui.note('Checking view');
    state.classList.add('shield-state');
    ui.segments('When shielded', options.effect, { blur: 'Blur feed', hide: 'Hide feed' }, v => { options.effect = v; });
    ui.toggle('Always blur background', options.background, v => { options.background = v; });
    ui.range('Turn away at', options.threshold, 15, 50, 1, '°', v => { options.threshold = v; });
    const lock = ui.button('', () => {
      options.lock = !options.lock;
      update();
    }, true);
    function update() {
      lock.textContent = options.lock ? 'Release manual lock' : 'Lock preview';
      lock.setAttribute('aria-pressed', options.lock);
    }
    update();
    ui.note('Covers this feed when another face appears, you look away or tracking is lost. Small or hidden faces may be missed. Share only this window.');
  }
  function frame(ctx, source, face, now, mirrored, faces) {
    const reason = inspect(faces, now, options.lock, options.threshold);
    const text = reason ? 'Shielded · ' + reason : 'Watching · One face';
    if (state.textContent !== text) {
      state.textContent = text;
      ui.banner(reason ? 'Shielded · ' + reason : '');
    }
    const { width, height } = ctx.canvas;
    ctx.fillStyle = '#0e1e25';
    ctx.fillRect(0, 0, width, height);
    if (options.lock || (reason && options.effect === 'hide')) return;
    if (!reason && !options.background) {
      ctx.drawImage(source, 0, 0);
      return;
    }
    // Blur by reducing to a tiny image first, including on browsers without
    // a canvas filter API. Never draw clear pixels into a shielded frame.
    const size = reason ? 10 : 36;
    const rows = Math.max(1, Math.round(size * height / width));
    if (tiny.width !== size || tiny.height !== rows) {
      tiny.width = size;
      tiny.height = rows;
    }
    pixels.drawImage(source, 0, 0, size, rows);
    ctx.drawImage(tiny, 0, 0, width, height);
    if (reason) return;

    // Feather the tracked face into the background using a local matte.
    if (mask.width !== width || mask.height !== height) {
      mask.width = width;
      mask.height = height;
    }
    layer.save();
    layer.clearRect(0, 0, width, height);
    layer.translate(face.x * width, (face.y - .05 * face.height) * height);
    layer.rotate(face.roll * Math.PI / 180);
    layer.scale(face.width * width, face.height * height * 1.15);
    const feather = layer.createRadialGradient(0, 0, .49, 0, 0, .81);
    feather.addColorStop(0, 'black');
    feather.addColorStop(1, 'transparent');
    layer.fillStyle = feather;
    layer.fillRect(-1, -1, 2, 2);
    layer.restore();
    layer.globalCompositeOperation = 'source-in';
    layer.drawImage(source, 0, 0);
    layer.globalCompositeOperation = 'source-over';
    ctx.drawImage(mask, 0, 0);
  }
  return { mount, frame, dispose() { tiny.width = mask.width = 1; } };
}
