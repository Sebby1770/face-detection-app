import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTOURS, EDGES, faceSignals } from "../../web/studio/tracker.js";

const neutral = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const points = [{ x: 0.25, y: 0.125 }, { x: 0.75, y: 0.875 }];
function frame(...detections) {
  return faceSignals({
    faceLandmarks: detections.map(d => d.landmarks ?? points),
    facialTransformationMatrixes: detections.map(d => ({ data: d.matrix ?? neutral })),
    faceBlendshapes: detections.map(d => ({
      categories: Object.entries(d.scores ?? {}).map(([categoryName, score]) => ({ categoryName, score })),
    })),
  });
}

test("draw connections once per edge and include both irises", () => {
  for (const graph of [EDGES, CONTOURS]) {
    assert.equal(new Set(graph.map(edge => edge.join(","))).size, graph.length);
    assert.ok(graph.every(([a, b]) => a >= 0 && a < b && b < 478));
    assert.ok(graph.flat().includes(469));
    assert.ok(graph.flat().includes(474));
  }
  assert.ok(EDGES.length > CONTOURS.length);
});

test("a blank frame immediately clears detections", () => {
  assert.deepEqual(frame(), []);
});

test("the largest face comes first with its own expression and normalized bounds", () => {
  const small = [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }];
  const [a, b] = frame({ landmarks: small }, { scores: { mouthSmileLeft: 0.5, mouthSmileRight: 1 } });
  assert.deepEqual([a.x, a.y, a.width, a.height], [0.5, 0.5, 0.5, 0.75]);
  assert.equal(a.smile, 0.75);
  assert.equal(b.smile, 0);
  assert.equal(b.points, small);
});

test("raw camera directions are clockwise, right and down for positive angles", () => {
  const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
  const [tilt, turn, nod] = frame(
    { matrix: [c,-s,0,0, s,c,0,0, 0,0,1,0, 0,0,0,1] },
    { matrix: [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1] },
    { matrix: [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1] },
  );
  for (const angle of [tilt.roll, turn.yaw, nod.pitch]) {
    assert.ok(Math.abs(angle - 30) < 0.001);
  }
});

test("gaze uses both eyes and winks stay independent across successive frames", () => {
  const [a] = frame({ scores: {
    eyeLookOutLeft: 0.75, eyeLookInRight: 0.25, eyeLookDownLeft: 1, eyeLookDownRight: 1,
    eyeBlinkLeft: 0.95, eyeBlinkRight: 0.08, jawOpen: 0.5, browInnerUp: 0.4,
    browDownLeft: 0.25, browDownRight: 0.75, mouthPressLeft: 1, mouthPressRight: 0.5,
  } });
  assert.deepEqual([a.gazeX, a.gazeY], [0.5, 1]);
  assert.deepEqual([a.blinkLeft, a.blinkRight], [0.95, 0.08]);
  assert.deepEqual([a.jawOpen, a.browRaise, a.browTension, a.lipPress], [0.5, 0.4, 0.5, 0.75]);
  const [b] = frame({ scores: { eyeLookOutRight: 1, eyeLookUpRight: 0.5 } });
  assert.deepEqual([b.gazeX, b.gazeY, b.blinkLeft], [-0.5, -0.25, 0]);
});
