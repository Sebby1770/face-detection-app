import { test } from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { ensureVideoDuration, sampleFrame, scanVideo, summarize, toCSV } from "../../web/detect/timeline.js";

const face = { id: 3, x: .4, y: .6, width: .25, height: .3, smile: .8, roll: -14, points: [{ x: .5 }] };
const another = { ...face, id: 6, x: .7 };

test("reports keep normalized numeric measurements without landmark or pixel buffers", () => {
  const result = sampleFrame([{ ...face, extra: new Uint8Array(40), crop: "hidden", gazeX: NaN }], 1 / 3);
  assert.deepEqual(result, {
    count: 1, time: .333333, faces: [{ id: 3, x: .4, y: .6, width: .25, height: .3, smile: .8, roll: -14 }],
  });
});

test("peak, coverage, count segments and track appearances use distinct rules", () => {
  const samples = [[face], [another], [another, face], [], [face]].map(sampleFrame);
  const report = summarize(samples);
  assert.equal(report.samples, 5);
  assert.equal(report.coverage, .8);
  assert.equal(report.peak, 2);
  assert.equal(report.peakTime, 2);
  assert.deepEqual(report.appearances, [
    { id: 3, start: 0, end: 0, samples: 1 },
    { id: 6, start: 1, end: 2, samples: 2 },
    { id: 3, start: 2, end: 2, samples: 1 },
    { id: 3, start: 4, end: 4, samples: 1 },
  ]);
  assert.deepEqual(report.segments.map(s => [s.start, s.end, s.count]), [
    [0, 1, 1], [2, 2, 2], [3, 3, 0], [4, 4, 1],
  ]);
  assert.equal(summarize([]).coverage, 0);
  assert.equal(summarize([sampleFrame([], 0)]).peakTime, null);
});

test("CSV includes an observation for empty frames and one row per face otherwise", () => {
  const text = toCSV([sampleFrame([], 0), sampleFrame([face, another], 1)]);
  const rows = text.trim().split("\r\n").map(line => line.split(","));
  assert.equal(rows.length, 4);
  assert.ok(rows.every(row => row.length === rows[0].length));
  assert.deepEqual(rows[1].slice(0, 3), ["0", "0", ""]);
  assert.deepEqual(rows[2].slice(0, 5), ["1", "2", "3", "0.4", "0.6"]);
  assert.equal(rows[3][rows[0].indexOf("roll_deg")], "-14");
  assert.ok(!text.includes("points"));
});

function fixture({ duration = 1, seek = "seeked" } = {}) {
  const canvas = {
    getContext() {
      return { drawImage: source => { canvas.timestamp = source.currentTime; } };
    },
  };
  let time = 0;
  const video = Object.assign(new EventTarget(), {
    duration, videoWidth: 3840, videoHeight: 2160, readyState: 4,
    ownerDocument: { createElement: () => canvas },
  });
  Object.defineProperty(video, "currentTime", {
    get: () => time,
    set: seconds => {
      video.seeking = true;
      queueMicrotask(() => {
        if (seek === "pending") return;
        if (seek === "webm" && seconds > 7) video.duration = 7;
        if (seek !== "stuck") time = Math.min(seconds, video.duration);
        video.seeking = false;
        video.dispatchEvent(new Event(seek === "error" ? "error" : "seeked"));
      });
    },
  });
  const times = [];
  const detector = {
    reset() { times.length = 0; },
    detect(frame, ms) {
      assert.equal(frame, canvas);
      assert.equal(ms, canvas.timestamp * 1000);
      times.push(ms);
      return [face];
    },
  };
  return { video, canvas, detector, times };
}

test("a scan uses bounded frames and offers full detections only during progress", async () => {
  const { video, canvas, detector, times } = fixture();
  const progress = [];
  const samples = await scanVideo(video, detector, {
    onProgress(fraction, sample, frame, faces) {
      progress.push(fraction);
      assert.deepEqual([frame.width, frame.height], [1600, 900]);
      assert.equal(frame.timestamp, video.currentTime);
      assert.equal(faces[0].points, face.points);
      assert.equal(sample.faces[0].points, undefined);
    },
  });
  assert.deepEqual(progress, [.25, .5, .75, 1]);
  assert.deepEqual(samples.map(s => s.time), [0, .333333, .666667, .999]);
  assert.equal(times.at(-1), 999);
  assert.equal(canvas.width, 1);
});

test("a sampling cap still covers the entire video", async () => {
  const { video, detector } = fixture({ duration: 600 });
  const samples = await scanVideo(video, detector, { maxSamples: 3 });
  assert.deepEqual(samples.map(s => s.time), [0, 300, 599.999]);
  await assert.rejects(scanVideo(video, detector, { maxSamples: 1 }), RangeError);
  video.duration = Infinity;
  await assert.rejects(scanVideo(video, detector), /known duration/);
});

test("a WebM with missing duration metadata is measured without moving the playhead", async () => {
  const { video } = fixture({ duration: Infinity, seek: "webm" });
  video.currentTime = 2;
  await Promise.resolve();
  assert.equal(await ensureVideoDuration(video), 7);
  assert.equal(video.currentTime, 2);
  assert.equal(video.seeking, false);
});

test("abort during a pending seek releases listeners and prevents later detections", async () => {
  const { video, detector, times, canvas } = fixture({ seek: "pending" });
  const controller = new AbortController();
  const { signal } = controller;
  const scan = scanVideo(video, detector, { signal });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(video.seeking, true);
  controller.abort();
  await assert.rejects(scan, { name: "AbortError" });
  await assert.rejects(scanVideo(video, detector, { signal }), { name: "AbortError" });
  assert.deepEqual(times, [0]);
  assert.equal(canvas.width, 1);
  assert.equal(getEventListeners(signal, "abort").length, 0);
  for (const event of ["seeked", "loadeddata", "error", "emptied"]) {
    assert.equal(getEventListeners(video, event).length, 0);
  }
});

test("a failed or stalled seek never duplicates an old frame as a new sample", async () => {
  for (const seek of ["error", "stuck"]) {
    const { video, detector, times } = fixture({ seek });
    await assert.rejects(scanVideo(video, detector), /video/);
    assert.deepEqual(times, [0]);
  }
});
