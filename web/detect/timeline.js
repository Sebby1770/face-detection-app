// Store observations in media time. Keeping only numeric fields means that
// neither a decoded frame nor its landmark array survives in a session report.
const columns = {
  id: "track_id", x: "center_x", y: "center_y", width: "width", height: "height",
  yaw: "yaw_deg", pitch: "pitch_deg", roll: "roll_deg", gazeX: "gaze_x", gazeY: "gaze_y",
  blinkLeft: "blink_left", blinkRight: "blink_right", smile: "smile", browRaise: "brow_raise",
  browTension: "brow_tension", lipPress: "lip_press", jawOpen: "jaw_open",
};
const keys = Object.keys(columns);
const rounded = number => Math.round(number * 1e6) / 1e6;

export function sampleFrame(faces, seconds) {
  const observations = faces.map(face => {
    const fields = {};
    for (const key of keys) {
      if (Number.isFinite(face[key])) fields[key] = rounded(face[key]);
    }
    return fields;
  });
  return { time: rounded(seconds), count: observations.length, faces: observations };
}

// A segment joins consecutive equal counts. An appearance joins consecutive
// observations of one temporary track. End times refer to actual samples.
export function summarize(samples) {
  const segments = [], appearances = [];
  let previous = new Map(), peak = 0, peakTime = null, visible = 0;
  for (const { time, faces } of samples) {
    const count = faces.length;
    if (count > peak) {
      peak = count;
      peakTime = time;
    }
    if (count) visible++;
    const segment = segments.at(-1);
    if (segment?.count === count) {
      segment.end = time;
      segment.samples++;
    } else {
      segments.push({ start: time, end: time, count, samples: 1 });
    }
    const current = new Map();
    for (const { id } of faces) {
      if (id == null || current.has(id)) continue;
      let run = previous.get(id);
      if (!run) {
        run = { id, start: time, end: time, samples: 0 };
        appearances.push(run);
      }
      run.end = time;
      run.samples++;
      current.set(id, run);
    }
    previous = current;
  }
  return {
    samples: samples.length, peak, peakTime, coverage: samples.length ? visible / samples.length : 0,
    segments, appearances,
  };
}

export function toCSV(samples) {
  const rows = [["time_s", "face_count", ...Object.values(columns)].join(",")];
  for (const { time, faces } of samples) {
    // Keep zero-face samples in the file so the timeline can be reconstructed.
    for (const face of faces.length ? faces : [{}]) {
      const values = [time, faces.length, ...keys.map(key => face[key])];
      rows.push(values.map(value => Number.isFinite(value) ? value : "").join(","));
    }
  }
  return rows.join("\r\n") + "\r\n";
}

function seek(video, time, signal) {
  if (video.error) throw new Error("The browser could not decode the video.");
  if (video.currentTime === time && !video.seeking && video.readyState >= 2) return;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Video seeking timed out.")), 12000);
    function finish(error) {
      clearTimeout(timer);
      video.removeEventListener("seeked", ready);
      video.removeEventListener("loadeddata", ready);
      video.removeEventListener("error", failed);
      video.removeEventListener("emptied", failed);
      signal?.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    }
    function ready() {
      if (!video.seeking && video.readyState >= 2) finish();
    }
    function failed() { finish(new Error("Could not read a video frame.")); }
    function cancel() { finish(signal.reason); }
    video.addEventListener("seeked", ready);
    video.addEventListener("loadeddata", ready);
    video.addEventListener("error", failed);
    video.addEventListener("emptied", failed);
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      video.currentTime = time;
    } catch (error) {
      finish(error);
    }
  });
}

// A local MediaRecorder WebM can omit the duration in its container header.
// Let the decoder find the last packet, then restore the paused playhead.
export async function ensureVideoDuration(video, signal) {
  signal?.throwIfAborted();
  if (video.duration === Infinity && !video.srcObject) {
    const start = video.currentTime;
    await seek(video, 1e9, signal);
    signal?.throwIfAborted();
    await seek(video, start, signal);
    signal?.throwIfAborted();
  }
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    throw new Error("Open a video with a known duration to scan it.");
  }
  return video.duration;
}

// Caller pauses playback and restores the playhead. Each seek yields to the
// browser, allowing cancellation and progress rendering between detections.
export async function scanVideo(video, detector, { signal, onProgress, maxSamples = 300 } = {}) {
  const duration = await ensureVideoDuration(video, signal);
  signal?.throwIfAborted();
  const { videoWidth, videoHeight } = video;
  if (!videoWidth || !videoHeight) throw new Error("Wait for the video to load before scanning.");
  if (!Number.isInteger(maxSamples) || maxSamples < 2) throw new RangeError("At least two samples are required.");
  const total = Math.min(maxSamples, Math.ceil(duration * 3) + 1);
  // Seeking exactly to duration can yield an empty frame on some decoders.
  const last = duration - Math.min(.001, duration / 2);
  const canvas = video.ownerDocument.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(videoWidth, videoHeight));
  canvas.width = Math.max(1, Math.round(videoWidth * scale));
  canvas.height = Math.max(1, Math.round(videoHeight * scale));
  const ctx = canvas.getContext("2d", { alpha: false });
  const samples = [];
  detector.reset();
  try {
    for (let i = 0; i < total; i++) {
      const time = i === total - 1 ? last : i * duration / (total - 1);
      await seek(video, time, signal);
      signal?.throwIfAborted();
      // Some decoders report a successful seek while remaining at the first
      // frame. Allow for browsers which round media times to 100 ms.
      if (Math.abs(video.currentTime - time) > .11) throw new Error("This video cannot seek accurately.");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const faces = detector.detect(canvas, time * 1000);
      const sample = sampleFrame(faces, time);
      samples.push(sample);
      // The canvas is reused on the next seek. Copy any chosen still now.
      onProgress?.(samples.length / total, sample, canvas, faces);
      signal?.throwIfAborted();
    }
    return samples;
  } finally {
    canvas.width = canvas.height = 1;
  }
}
