import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, hopsFrom, searchNodes, MAX_SECTORS } from '../web/js/graph.js';

const note = (id, extra) => ({ id, title: id, ...extra });

test('mutual links become one edge, unknown ones are ignored', () => {
  const g = buildGraph({ notes: [note('a'), note('b')], links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 'b' }, { from: 'a', to: 'x' }, { from: 'a', to: 'a' }] });
  const links = g.edges.filter((e) => e.kind === 'link');
  assert.equal(links.length, 1);
  assert.equal(links[0].both, true);
  assert.equal(g.ignored, 2);
});

test('folders past the limit share the last sector', () => {
  const g = buildGraph({ notes: Array.from({ length: 66 }, (_, i) => note('n' + i, { folder: 'F' + (i % 11) })) });
  assert.equal(g.sectors, MAX_SECTORS);
  assert.equal(g.nodes.filter((n) => n.kind === 'folder').length, MAX_SECTORS);
  assert.equal(g.byId.get('folder:*').label, '4 smaller folders');
  assert.ok(g.nodes.every((n) => n.degree > 0));
});

test('search ranks titles that start with the text first', () => {
  const g = buildGraph({ notes: ['Heron Long', 'The Heron', 'Heron', 'Sheron', 'Perché'].map((t) => note(t)) });
  assert.deepEqual(searchNodes(g.nodes, 'heron').hits.map((n) => n.label), ['Heron', 'Heron Long', 'The Heron', 'Sheron']);
  assert.equal(searchNodes(g.nodes, 'PERCHE').hits[0].label, 'Perché');
  assert.equal(searchNodes(g.nodes, '  ').total, 0);
});

test('hops follow the shortest way through visible nodes', () => {
  const g = buildGraph({ notes: ['a', 'b', 'c'].map((t) => note(t, { folder: t })), links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] });
  const n = (id) => g.byId.get('note:' + id);
  assert.equal(hopsFrom(n('a')).get(n('c')), 2);
  n('b').visible = false;
  assert.equal(hopsFrom(n('a')).get(n('c')), 4); // the long way, through folders and root
});

test('a malformed file is refused with a reason', () => {
  assert.throws(() => buildGraph(null), /expected a JSON object/);
  assert.throws(() => buildGraph({ notes: [] }), /non-empty/);
  assert.throws(() => buildGraph({ notes: [note('a'), note('a')] }), /used twice/);
});
