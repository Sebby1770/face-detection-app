// Keep the model and WASM off the initial load. The lightweight JS module
// also supplies the connection tables for drawing an offline sample.
import { FaceLandmarker, FilesetResolver } from "./vendor/vision_bundle.mjs";

const vendor = new URL("./vendor", import.meta.url).href;
const degrees = 180 / Math.PI;

function connections(lines) {
  // Adjacent triangles share edges. Draw each line once at uniform opacity.
  const edges = new Map();
  for (const { start, end } of lines) {
    const a = Math.min(start, end);
    const b = Math.max(start, end);
    edges.set(`${a}-${b}`, [a, b]);
  }
  return [...edges.values()];
}

const irises = [
  ...FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS,
  ...FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS,
];
export const EDGES = connections([...FaceLandmarker.FACE_LANDMARKS_TESSELATION, ...irises]);
export const CONTOURS = connections([...FaceLandmarker.FACE_LANDMARKS_CONTOURS, ...irises]);

function bounds(points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

function pose(matrix) {
  // MediaPipe's column-major transform uses +y up and +z toward the camera.
  // Project the face normal for yaw/pitch and the horizontal axis for roll.
  const m = matrix.data;
  return {
    yaw: Math.atan2(m[8], m[10]) * degrees,
    pitch: Math.atan2(-m[9], Math.hypot(m[8], m[10])) * degrees,
    roll: Math.atan2(-m[1], m[0]) * degrees,
  };
}

function expression({ categories }) {
  const scores = Object.create(null);
  for (const { categoryName, score } of categories) {
    scores[categoryName] = Math.max(0, Math.min(1, score));
  }
  const pair = name => ((scores[name + "Left"] ?? 0) + (scores[name + "Right"] ?? 0)) / 2;
  // The person's left eye looks out as their right eye looks in, and vice versa.
  // Coarse eye direction relative to the head, not calibrated screen coordinates.
  const right = ((scores.eyeLookOutLeft ?? 0) + (scores.eyeLookInRight ?? 0)) / 2;
  const left = ((scores.eyeLookInLeft ?? 0) + (scores.eyeLookOutRight ?? 0)) / 2;
  return {
    gazeX: right - left,
    gazeY: pair("eyeLookDown") - pair("eyeLookUp"),
    blinkLeft: scores.eyeBlinkLeft ?? 0,
    blinkRight: scores.eyeBlinkRight ?? 0,
    smile: pair("mouthSmile"),
    browRaise: Math.max(scores.browInnerUp ?? 0, pair("browOuterUp")),
    browTension: pair("browDown"),
    lipPress: pair("mouthPress"),
    jawOpen: scores.jawOpen ?? 0,
  };
}

/**
 * Each frame is in raw, unmirrored camera coordinates. x/y are normalized box
 * centers. Positive yaw/gazeX point right, positive pitch/gazeY point down,
 * and positive roll is clockwise. Angles are in degrees. Blink sides are
 * anatomical. Keep the per-frame scores unsmoothed to preserve brief winks.
 */
export function faceSignals({ faceLandmarks, faceBlendshapes, facialTransformationMatrixes }) {
  return faceLandmarks.map((points, index) => ({
    points,
    ...bounds(points),
    ...pose(facialTransformationMatrixes[index]),
    ...expression(faceBlendshapes[index]),
  })).sort((a, b) => b.width * b.height - a.width * a.height);
}

/** Create on camera start. detect() accepts a video, canvas or decoded image. */
export async function createTracker({ numFaces = 3, runningMode = "VIDEO" } = {}) {
  if (!await FilesetResolver.isSimdSupported()) {
    throw new Error("Live tracking requires a browser with WebAssembly SIMD support.");
  }
  const files = await FilesetResolver.forVisionTasks(vendor);
  const model = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${vendor}/face_landmarker.task` },
    runningMode,
    numFaces,
    // Pass smaller background candidates through to landmark verification.
    // Keep the default 0.5 face-presence threshold for the second stage.
    minFaceDetectionConfidence: 0.25,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });

  let previous = -1;
  return {
    detect(source, timestampMs = performance.now()) {
      if (runningMode === "IMAGE") return faceSignals(model.detect(source));
      // Duplicate or restarted video timestamps must still advance the graph.
      previous = Math.max(Math.round(timestampMs), previous + 1);
      return faceSignals(model.detectForVideo(source, previous));
    },
    close() {
      model.close();
    },
  };
}
