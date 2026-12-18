import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EDGES } from '../../web/studio/tracker.js';
import { geometry, rotate, wireframeOBJ } from '../../web/detect/explorer.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);

test('3D landmarks account for frame aspect ratio and use frame width for depth', () => {
  const input = [{ x: 0, y: 0, z: -.25 }, { x: 1, y: 1, z: .25 }];
  assert.deepEqual(geometry(input, 200, 100), [[-.5, .25, .25], [.5, -.25, -.25]]);
  assert.deepEqual(geometry(input, 100, 200), [[-.25, .5, .125], [.25, -.5, -.125]]);
  assert.deepEqual(geometry(input, 0, 100), []);
  assert.deepEqual(geometry([], 100, 100), []);
  assert.deepEqual(geometry([input[0], input[0]], 100, 100), []);
  assert.deepEqual(geometry([input[0], { ...input[1], z: NaN }], 100, 100), []);
});

test('yaw, pitch and mirroring use the correct axes and preserve distances in 3D', () => {
  const input = [[0, 0, 1], [.25, 1, -.3]];
  near(rotate(input, 90, 0)[0][0], 1);
  near(rotate(input, 0, 90)[0][1], -1);
  near(rotate(input, 0, 0, true)[1][0], -.25);
  const distance = ([a, b]) => Math.hypot(...a.map((v, i) => v - b[i]));
  near(distance(rotate(input, 62, -24, true)), distance(input));
  assert.deepEqual(input, [[0, 0, 1], [.25, 1, -.3]]);
});

test('export preserves all 478 vertices, uses one-based line indices and contains no texture', () => {
  const face = JSON.parse(readFileSync(new URL('../../web/detect/assets/friends.json', import.meta.url)))[0];
  const points = geometry(face.points, 1536, 1024);
  const lines = wireframeOBJ(points).trim().split('\n');
  const vertices = lines.filter(line => line.startsWith('v '));
  assert.equal(vertices.length, 478);
  assert.ok(!lines.some(line => /NaN|Infinity|vt |mtllib/.test(line)));
  for (const [i, line] of vertices.entries()) {
    line.split(' ').slice(1).forEach((n, axis) => assert.ok(Math.abs(Number(n) - points[i][axis]) < 1e-6));
  }
  const edges = lines.filter(line => line.startsWith('l '));
  assert.deepEqual(edges, EDGES.map(([a, b]) => 'l ' + (a + 1) + ' ' + (b + 1)));
  assert.ok(EDGES.every(edge => edge.every(i => i >= 0 && i < points.length)));
});
