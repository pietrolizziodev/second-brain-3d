import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGraph } from '../web/js/graph.js';
import { rank, forceLayout } from '../web/js/layout.js';
import { buildScene, buildSky, STRIDE } from '../web/js/builder.js';
import { SCENES } from '../web/js/scenes/index.js';
import { seeded } from '../web/js/math.js';
import { fixture } from './fixture.mjs';

const reference = JSON.parse(readFileSync(new URL('./reference-geometry.json', import.meta.url)));

/** FNV-1a over the raw bytes: one flipped bit anywhere changes it. */
function fingerprint(array) {
  const bytes = new Uint8Array(array.buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return array.length + ':' + h.toString(16);
}
const prepare = (data) => { const g = buildGraph(data); rank(g); forceLayout(g); return g; };

test('all 13 scenes match the original single-file version bit for bit', () => {
  const graph = prepare(fixture()), options = { random: seeded(12345), density: 1 };
  assert.equal(fingerprint(buildSky(options)), reference.sky, 'sky');
  assert.equal(SCENES.length, 13);
  SCENES.forEach((scene, i) => {
    assert.equal(fingerprint(buildScene(scene, graph, options)), reference[scene.id], scene.id);
    // The original built its first scene twice, drawing from the same random stream.
    if (i === 0) buildScene(scene, graph, options);
  });
});

function vault(folders, notes, { home = true, tags = 30, missing = 20 } = {}) {
  const r = seeded(notes + folders), pick = () => 'n' + Math.floor(r() * notes);
  return {
    name: 'Generated', home: home ? 'n0' : undefined,
    notes: Array.from({ length: notes }, (_, i) => ({ id: 'n' + i, title: 'Note ' + i, folder: folders && i ? 'F' + (i % folders) : '', tags: ['t' + (i % tags)] })),
    links: Array.from({ length: notes * 2 }, () => ({ from: pick(), to: pick() })),
    missing: Array.from({ length: missing }, (_, i) => ({ title: 'M' + i, from: [pick()] })),
  };
}
const shapes = {
  'one note': vault(0, 1, { missing: 0 }), 'no folders': vault(0, 60), 'one folder': vault(1, 40, { home: false }),
  'two folders': vault(2, 40), 'eight folders': vault(8, 300), '30 folders': vault(30, 600),
};
for (const [name, data] of Object.entries(shapes)) {
  test(`every scene holds together with ${name}`, () => {
    const graph = prepare(data);
    for (const scene of SCENES) {
      graph.nodes.forEach((n) => { n.slot = null; });
      const buffer = buildScene(scene, graph, { random: seeded(1), density: 0.5 });
      assert.equal(buffer.length % STRIDE, 0);
      assert.ok(buffer.every(Number.isFinite), `${scene.id}: particle with NaN`);
      assert.ok(buffer.length / STRIDE < 90000, `${scene.id}: ${buffer.length / STRIDE} particles`);
      for (const n of graph.nodes) {
        assert.ok(n.slot, `${scene.id}: ${n.id} has no place`);
        assert.ok([...n.slot.p, ...n.slot.c].every(Number.isFinite), `${scene.id}: ${n.id} at NaN`);
        assert.ok(Math.hypot(...n.slot.p) < 3000, `${scene.id}: ${n.id} is ${Math.round(Math.hypot(...n.slot.p))} units away`);
      }
    }
  });
}
