import { clamp, element, timecode } from "./ui.js";

// Measure only contiguous, visible tracking time. Count a bilateral closure
// on reopening. The lower threshold prevents jitter from adding extra blinks.
export function trackingClock() {
  let last, closedAt, armed = false;
  const clock = { elapsed: 0, blinks: [] };
  clock.tick = (face, now) => {
    const dt = last == null ? 0 : now - last;
    last = face ? now : undefined;
    if (!face || !(dt > 0 && dt <= 500)) {
      closedAt = undefined;
      armed = !!face && Math.max(face.blinkLeft, face.blinkRight) < .35;
      return 0;
    }
    clock.elapsed += dt;
    const { elapsed, blinks } = clock;
    if (armed && Math.min(face.blinkLeft, face.blinkRight) > .55) {
      closedAt = elapsed;
      armed = false;
    }
    if (Math.max(face.blinkLeft, face.blinkRight) < .35) {
      if (closedAt != null && elapsed - closedAt <= 650 && elapsed - (blinks.at(-1) ?? -Infinity) > 150) {
        blinks.push(elapsed);
      }
      closedAt = undefined;
      armed = true;
    }
    while (blinks[0] <= elapsed - 60000) blinks.shift();
    return dt;
  };
  return clock;
}

// Scale displacement to the user's original face size, independent of the
// resolution, and use it as a cue to check the seating position.
export function postureDrift(face, base) {
  return clamp(Math.max(
    Math.abs(face.x - base.x) / (.35 * base.width),
    Math.abs(face.y - base.y) / (.3 * base.height),
    Math.abs(face.width / base.width - 1) / .28,
    Math.abs(face.pitch - base.pitch) / 22,
    Math.abs(face.roll - base.roll) / 18,
  ));
}

export function focusSession() {
  const clock = trackingClock();
  let base, drift = 0, shifted = 0, sinceBreak = 0, breakEnd = 0;
  function recenter() {
    base = null;
    shifted = drift = 0;
  }
  function takeBreak(now) {
    breakEnd = now + 20000;
    sinceBreak = 0;
    shifted = 0;
    clock.tick(null, now);
  }
  return {
    recenter, takeBreak,
    resume() { breakEnd = 0; },
    tick(face, now, interval) {
      const dt = clock.tick(now < breakEnd ? null : face, now);
      sinceBreak += dt;
      if (interval && sinceBreak >= interval * 60000) takeBreak(now);
      const remaining = Math.ceil(Math.max(0, breakEnd - now) / 1000);
      if (face && !remaining) {
        if (!base) {
          const { x, y, width, height, pitch, roll } = face;
          base = { x, y, width, height, pitch, roll };
        }
        drift += (postureDrift(face, base) - drift) * (1 - Math.exp(-dt / 450));
        shifted = drift >= .7 && dt ? shifted + dt : 0;
      } else {
        shifted = 0;
      }
      const { elapsed, blinks } = clock;
      const rate = elapsed >= 15000 ? Math.round(blinks.length * 60000 / Math.min(elapsed, 60000)) : null;
      return { elapsed, remaining, rate, drift: face && !remaining ? drift : null, moved: shifted >= 3000 };
    },
  };
}

// A round starts with one second of neutral reference samples. Integrate
// movement over time so scores are comparable across different frame rates.
export function pokerRound(seconds) {
  const clock = trackingClock();
  const cues = ["browTension", "lipPress", "smile", "jawOpen"];
  const baseline = {};
  let movement = 0, bursts = 0, previousBlink, lastResult;
  return (face, now) => {
    if (lastResult?.done) return lastResult;
    const dt = clock.tick(face, now);
    const { elapsed, blinks } = clock;
    const duration = seconds * 1000;
    const played = clamp(elapsed - 1000, 0, duration);
    if (face && elapsed <= 1000) {
      for (const key of cues) {
        const value = baseline[key] ?? face[key];
        baseline[key] = value + (face[key] - value) * dt / Math.max(elapsed, 1);
      }
    }
    if (!dt) previousBlink = undefined;
    if (face && played > 0 && dt) {
      const change = Math.max(...cues.map(key => Math.abs(face[key] - baseline[key])));
      const sample = played - Math.max(0, elapsed - dt - 1000);
      movement += clamp((change - .025) / .4) * sample;
      const blink = blinks.at(-1);
      if (blink === elapsed) {
        if (previousBlink != null && blink - previousBlink < 1200) bursts++;
        previousBlink = blink;
      }
    }
    lastResult = {
      calibrating: elapsed < 1000, done: played >= duration, bursts,
      remaining: Math.ceil((duration - played) / 1000),
      score: played ? Math.max(0, Math.round(100 * (1 - movement / played) - bursts * 3)) : null,
    };
    return lastResult;
  };
}

function show(node, value) {
  const text = String(value ?? "—");
  if (node.textContent !== text) node.textContent = text;
}

function summary(ui, first, second) {
  const group = element("div", "coach-stats");
  ui.root.append(group);
  return [first, second].map(label => {
    const item = element("span", "", label);
    const value = element("strong", "", "—");
    item.append(value);
    group.append(item);
    return value;
  });
}

function meter(parent, title) {
  const row = element("div", "coach-meter");
  const label = element("span", "", title);
  const text = element("span", "readout");
  row.append(label, text, element("div"));
  parent.append(row);
  return (level, value) => {
    const percent = Math.round(100 * (level ?? 0)) + "%";
    row.style.setProperty("--fill", percent);
    show(text, level == null ? null : value ?? percent);
  };
}

function focus(ui, settings) {
  const session = focusSession();
  const [elapsed, rate] = summary(ui, "Focus time", "Blinks / min");
  const drift = meter(ui.root, "Posture drift");
  ui.toggle("Posture reminders", settings.reminders, on => { settings.reminders = on; });
  ui.select("Break every", settings.interval, { 0: "Off", 5: "5 min", 10: "10 min", 20: "20 min", 30: "30 min" },
    value => { settings.interval = value; });
  const actions = element("div", "coach-actions");
  const reset = ui.button("Set posture", () => {
    session.recenter();
    ui.toast("New resting position set");
  });
  let resting = false;
  const pause = ui.button("Take a break", () => {
    if (resting) session.resume();
    else session.takeBreak(performance.now());
  });
  actions.append(reset, pause);
  ui.root.append(actions);
  pause.disabled = reset.disabled = ui.demo;
  const note = ui.note(ui.demo
    ? "Start the camera to track focus time, blink rate and posture changes."
    : "Sit comfortably and set your posture. Blink estimates appear after 15 seconds.");
  drift(null);
  let warned = false;
  return (face, now) => {
    if (ui.demo) return;
    const state = session.tick(face, now, Number(settings.interval));
    if (settings.reminders && state.moved && !warned) ui.toast("Your position has shifted. Check your posture.");
    warned = settings.reminders && state.moved;
    resting = state.remaining > 0;
    reset.disabled = resting || !face;
    show(pause, resting ? "Resume" : "Take a break");
    show(rate, state.rate);
    show(elapsed, timecode(Math.floor(state.elapsed / 1000)));
    drift(state.drift, state.drift >= .7 ? "Shifted" : "Steady");
    show(note, !face && !resting ? "Tracking paused. Return to the frame to resume."
      : state.rate === null ? "Sit comfortably and set your posture. Blink estimates appear after 15 seconds."
      : "Blink rate uses up to one minute of tracking. Time pauses when you leave the frame.");
    return resting ? "Look away for a break · " + timecode(state.remaining) : "";
  };
}

function trainer(ui, settings) {
  const [left, score] = summary(ui, "Time left", "Score / 100");
  const meters = element("div", "coach-meters");
  ui.root.append(meters);
  const brow = meter(meters, "Brow tension");
  const lips = meter(meters, "Lip pressure");
  const bursts = meter(meters, "Blink bursts");
  let round;
  const duration = ui.select("Round length", settings.seconds, { 15: "15 sec", 30: "30 sec", 60: "60 sec" },
    value => { settings.seconds = Number(value); }).querySelector("select");
  const play = ui.button("Start round", () => {
    round = round ? null : pokerRound(settings.seconds);
    duration.disabled = !!round;
    play.textContent = round ? "End round" : "Start round";
    score.textContent = "—";
    left.textContent = round ? timecode(settings.seconds) : "—";
    bursts(round ? 0 : null, 0);
  }, true);
  play.disabled = ui.demo;
  bursts(null);
  ui.note(ui.demo
    ? "Start the camera to practice a neutral face. Blink bursts and scores need live movement."
    : "Hold a neutral face. Expression changes and rapid blinks lower your score.");
  return (face, now) => {
    brow(face?.browTension);
    lips(face?.lipPress);
    if (!round) return "";
    const state = round(face, now);
    show(left, timecode(state.remaining));
    show(score, state.score);
    bursts(clamp(state.bursts / 5), state.bursts);
    if (state.done) {
      ui.toast("Round complete · " + state.score + " / 100");
      round = null;
      play.textContent = "Play again";
      duration.disabled = false;
    } else if (!face) return "Round paused · Face the camera";
    else if (state.calibrating) return "Hold a neutral face";
    return "";
  };
}

export function createCoach() {
  const settings = { interval: "20", reminders: true, seconds: 30 };
  let update, banner, previous;
  return {
    mount(mode, ui) {
      update = mode === "focus" ? focus(ui, settings) : trainer(ui, settings);
      banner = ui.banner;
    },
    frame(ctx, source, face, now) {
      ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height);
      const cue = update?.(document.hidden ? null : face, now);
      if (cue !== previous) banner?.(cue ?? "");
      previous = cue;
    },
    dispose() {
      if (previous) banner("");
      update = banner = previous = null;
    },
  };
}
