import { createOrrery, pointCloud } from "./orrery.js";
import { clamp } from "./ui.js";

const colors = {
  lagoon: [.18, .71, .74],
  dusk: [.72, .38, .98],
  solar: [1, .42, .13],
};
const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];

export function synthParams({ browRaise, jawOpen, roll }, glide) {
  const lift = clamp((browRaise - .05) / .75);
  const semitones = glide ? 24 * lift : scale[Math.round(lift * (scale.length - 1))];
  return {
    pitch: 440 * 2 ** ((semitones - 21) / 12), // Two octaves from C3
    cutoff: 260 * 28 ** clamp(jawOpen / .65),
    pan: clamp(-roll / 25, -1, 1), // Clockwise in a raw frame is the player's left
  };
}

// Sample each actual output channel after panning, filtering and volume.
function spectrum(context, level) {
  const split = context.createChannelSplitter(2);
  level.connect(split);
  const channels = [0, 1].map(side => {
    const node = context.createAnalyser();
    node.fftSize = 2048;
    node.minDecibels = -78;
    node.maxDecibels = -20;
    split.connect(node, side);
    return { node, bins: new Uint8Array(node.frequencyBinCount) };
  });
  return (ctx, stage, mirrored) => {
    const { width, height } = ctx.canvas;
    const aspect = stage.clientWidth / stage.clientHeight;
    const span = Math.min(width, height * aspect);
    const step = Math.min(height, width / aspect) / 74;
    const bottom = height / 2 + step * 15;
    ctx.save();
    const gradient = ctx.createLinearGradient(0, bottom, 0, bottom - 30 * step);
    gradient.addColorStop(0, "#75f3c8");
    gradient.addColorStop(.5, "#7cd8ff");
    gradient.addColorStop(1, "#c3a2ff");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = step * .44;
    ctx.lineCap = "round";
    channels.forEach(({ node, bins }, side) => {
      node.getByteFrequencyData(bins);
      const direction = side === Number(mirrored) ? 1 : -1;
      const x = width / 2 - direction * span * .43;
      for (let row = 0; row <= 30; row++) {
        const hz = 70 * 2 ** (row / 5);
        const bin = clamp(Math.round(hz * node.fftSize / context.sampleRate), 1, bins.length - 2);
        const strength = Math.max(bins[bin - 1], bins[bin], bins[bin + 1]) / 255;
        const y = bottom - row * step;
        ctx.globalAlpha = .32 + .68 * strength;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + direction * (.005 + .095 * strength) * span, y);
        ctx.stroke();
      }
    });
    ctx.restore();
  };
}

function voice(wave) {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const stereo = context.createStereoPanner();
  const level = context.createGain();
  const output = context.createMediaStreamDestination();
  oscillator.type = wave;
  filter.type = "lowpass";
  filter.Q.value = .6;
  level.gain.value = 0;
  oscillator.connect(filter).connect(stereo).connect(level);
  level.connect(context.destination);
  level.connect(output);
  oscillator.start();

  return {
    stream: output.stream,
    spectrum: spectrum(context, level),
    resume: () => context.resume(),
    update(params, volume, shape) {
      const now = context.currentTime;
      if (params) {
        if (oscillator.type !== shape) oscillator.type = shape;
        oscillator.frequency.setTargetAtTime(params.pitch, now, .025);
        filter.frequency.setTargetAtTime(params.cutoff, now, .03);
        stereo.pan.setTargetAtTime(params.pan, now, .035);
      }
      level.gain.setTargetAtTime(params ? .002 * volume : 0, now, .018);
    },
    dispose() {
      this.update(null);
      oscillator.stop(context.currentTime + .08);
      setTimeout(() => {
        output.stream.getTracks().forEach(track => track.stop());
        context.close();
      }, 100);
    },
  };
}

function readouts(root) {
  const group = document.createElement("div");
  group.className = "synth-readouts";
  root.append(group);
  const values = ["Pitch", "Low-pass", "Pan"].map(label => {
    const value = document.createElement("strong");
    const item = document.createElement("span");
    item.append(label, value);
    group.append(item);
    return value;
  });
  let next = 0;
  return (params, now) => {
    if (now < next) return;
    next = now + 90;
    const pan = params && Math.round(params.pan * 100);
    values[0].textContent = params ? Math.round(params.pitch) + " Hz" : "—";
    values[1].textContent = params ? Math.round(params.cutoff) + " Hz" : "—";
    values[2].textContent = params ? (pan ? Math.abs(pan) + "% " + (pan < 0 ? "L" : "R") : "Center") : "—";
  };
}

function mountSynth(ui, settings) {
  let audio, enabled = false, disposed = false;
  const button = ui.button("Enable sound", async () => {
    button.disabled = true;
    try {
      if (!enabled) {
        audio ??= voice(settings.wave);
        await audio.resume();
        if (disposed) return;
      } else {
        audio.update(null);
      }
      enabled = !enabled;
      button.textContent = enabled ? "Mute synth" : "Enable sound";
    } catch {
      if (disposed) return;
      audio?.dispose();
      audio = null;
      button.textContent = "Sound unavailable · Retry";
    } finally {
      button.disabled = false;
    }
  }, true);
  const update = readouts(ui.root);
  ui.segments("Waveform", settings.wave, { triangle: "Triangle", sawtooth: "Saw", square: "Square" },
    value => { settings.wave = value; });
  ui.range("Volume", settings.volume, 0, 100, 1, "%", value => { settings.volume = value; });
  ui.toggle("Snap to C minor pentatonic", !settings.glide, on => { settings.glide = !on; });
  const guidance = ui.demo
    ? "Move up in the preview for higher notes and sideways to pan. The filter opens near either edge."
    : "Raise your brows for higher notes, open your mouth for a brighter tone and tilt your head to pan.";
  ui.note(guidance + " Enable sound before recording to include music.");

  function silence() {
    if (document.hidden) audio?.update(null);
  }
  document.addEventListener("visibilitychange", silence);
  return {
    frame(ctx, source, face, now, mirrored = false) {
      ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height);
      const { x, y } = ui.pointer;
      const player = ui.demo ? {
        browRaise: .05 + .75 * (1 - y),
        jawOpen: Math.abs(x - .5) * 1.3,
        roll: (.5 - x) * 50,
      } : face;
      const params = player ? synthParams(player, settings.glide) : null;
      if (enabled && !document.hidden) {
        audio.update(params, settings.volume, settings.wave);
        audio.spectrum(ctx, ui.stage, mirrored);
      }
      update(params, now);
    },
    audioStream: () => audio?.stream ?? null,
    dispose() {
      disposed = true;
      document.removeEventListener("visibilitychange", silence);
      audio?.dispose();
    },
  };
}

// Use inter-iris distance relative to the centered pose as a depth estimate.
// Converting normalized y to camera-width units keeps head roll out of scale.
export function eyes(face, aspect) {
  const right = face.points[468], left = face.points[473];
  const span = Math.hypot(left.x - right.x, (left.y - right.y) / aspect);
  return [(right.x + left.x) / 2, (right.y + left.y) / 2, Math.max(.001, span)];
}

export function viewpoint(current, center, strength, distance) {
  const [x, y, span] = current;
  return [
    clamp((center[0] - x) * strength * 3.2, -1, 1),
    clamp((center[1] - y) * strength * 2.4, -.72, .72),
    clamp(distance * (1 + (center[2] / span - 1) * strength), 1.9, 5.5),
  ];
}

function mountParallax(ui, settings) {
  let scene;
  try {
    scene = createOrrery();
  } catch (error) {
    console.warn("WebGL scene unavailable", error);
  }
  if (!scene) {
    ui.note("WebGL is unavailable. Showing the planet as a 3D point cloud.");
    scene = pointCloud();
  }

  let center, current, previous, seconds = 0;
  let view = [0, 0, 3.2];
  ui.segments("Planet", settings.world, { lagoon: "Lagoon", dusk: "Dusk", solar: "Solar" },
    value => { settings.world = value; });
  ui.range("Parallax strength", settings.strength, 0, 180, 5, "%", value => { settings.strength = value; });
  ui.range("Viewing distance", settings.distance, 65, 150, 5, "%", value => { settings.distance = value; });
  ui.toggle("Orbital motion", settings.motion, on => { settings.motion = on; });
  if (!ui.demo) {
    ui.button("Recenter view", () => { center = current; });
  }
  ui.note(ui.demo
    ? "Move across the preview to look around the planet. Start the camera to control the perspective with your head."
    : "Face the camera, then lean sideways or closer. Recenter to set a new resting position.");

  return {
    frame(ctx, source, face, now) {
      const dt = clamp((now - (previous ?? now)) / 1000, 0, .1);
      previous = now;
      if (settings.motion) seconds += dt;
      if (ui.demo) {
        center = [.5, .5, 1];
        current = [1 - ui.pointer.x, ui.pointer.y, 1];
      } else {
        current = face && eyes(face, ctx.canvas.width / ctx.canvas.height);
        center ??= current;
      }
      const power = settings.strength / 100 * (ui.demo ? .48 : 1);
      const distance = settings.distance * .032;
      const target = current ? viewpoint(current, center, power, distance) : [0, 0, distance];
      view = view.map((v, i) => v + (target[i] - v) * (1 - Math.exp(-dt * 11)));
      scene.draw(ctx, view, seconds, colors[settings.world]);
    },
    dispose: scene.dispose,
  };
}

export function createSpatial() {
  const synth = { wave: "triangle", volume: 25, glide: false };
  const space = { world: "lagoon", strength: 100, distance: 100, motion: !matchMedia("(prefers-reduced-motion: reduce)").matches };
  let active;
  function dispose() {
    active?.dispose?.();
    active = null;
  }
  return {
    mount(mode, ui) {
      dispose();
      active = mode === "synth" ? mountSynth(ui, synth) : mountParallax(ui, space);
    },
    frame(...args) { active?.frame(...args); },
    audioStream: () => active?.audioStream?.() ?? null,
    dispose,
  };
}
