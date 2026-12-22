// Data layer: turns the JSON described in docs/FORMAT.md into the nodes and
// edges the scenes draw. No DOM and no WebGL here, so it also runs in Node.

export const MAX_SECTORS = 8; // folders with a place of their own; smaller ones share the last
export const MAX_TAGS = 48;
export const MAX_MISSING = 60;

export const KINDS = {
  root: { label: 'Vault', color: '#fff1dc', size: 7 },
  folder: { label: 'Folders', color: '#f7cf9a', size: 6 },
  note: { label: 'Notes', color: '#f0a868', size: 4.2 },
  tag: { label: 'Tags', color: '#8fb2ea', size: 2.8 },
  missing: { label: 'Not written yet', color: '#ff9f0a', size: 2.8 },
};
// A missing note gets hotter the more notes are waiting for it: 1, 2, 3 or more.
export const MISSING_COLORS = ['#ffd60a', '#ffd60a', '#ff9f0a', '#ff453a'];

// `weight` drives thickness and particle density, `rest` the spring length in the layout.
export const LINKS = {
  folder: { label: 'in folder', color: '#8a8072', weight: 0.6, rest: 75 },
  link: { label: 'link', color: '#f0a868', weight: 1, rest: 125 },
  tag: { label: 'tag', color: '#8fb2ea', weight: 0.5, rest: 95 },
  missing: { label: 'not written yet', color: '#ff453a', weight: 0.7, rest: 70 },
};

export const colorOf = (n) => (n.kind === 'missing' ? MISSING_COLORS[n.heat] : KINDS[n.kind].color);

/** Lower case, without accents: "Caffè" and "caffe" are found by the same search. */
export const fold = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function check(data) {
  const fail = (why) => { throw new Error(`Invalid graph file: ${why}. See docs/FORMAT.md.`); };
  if (!data || typeof data !== 'object') fail('expected a JSON object');
  if (!Array.isArray(data.notes) || !data.notes.length) fail('"notes" must be a non-empty array');
  if (data.links !== undefined && !Array.isArray(data.links)) fail('"links" must be an array');
  const ids = new Set();
  data.notes.forEach((n, i) => {
    if (!n || typeof n.id !== 'string' || !n.id) fail(`note ${i} has no "id"`);
    if (typeof n.title !== 'string' || !n.title) fail(`note "${n.id}" has no "title"`);
    if (ids.has(n.id)) fail(`the id "${n.id}" is used twice`);
    ids.add(n.id);
  });
  return ids;
}

export function buildGraph(data) {
  const ids = check(data);
  const nodes = [], edges = [], byId = new Map();
  const node = (id, kind, label, sector, extra) => {
    const n = { id, kind, label, sector, visible: true, world: [0, 0, 0], ...extra };
    n.search = fold(label);
    nodes.push(n);
    byId.set(id, n);
    return n;
  };
  const edge = (a, b, kind) => edges.push({ a: byId.get(a), b: byId.get(b), kind });

  // Folders: the biggest ones get a sector each, the rest share the last one.
  const sizes = new Map();
  data.notes.forEach((n) => { if (n.folder) sizes.set(n.folder, (sizes.get(n.folder) || 0) + 1); });
  const folders = [...sizes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((f) => f[0]);
  const own = folders.length > MAX_SECTORS ? folders.slice(0, MAX_SECTORS - 1) : folders;
  const shared = folders.length > own.length;
  const sectorOf = (f) => { const i = own.indexOf(f); return i >= 0 ? i : own.length; };

  const root = node('/', 'root', data.name || 'Vault', -1, {});
  const home = data.notes.find((n) => n.id === data.home);
  const addNote = (n, sector) => node('note:' + n.id, 'note', n.title, sector, {
    ref: n.id, folder: n.folder || '', path: n.path || '', excerpt: n.excerpt || '', url: n.url || '',
    tags: Array.isArray(n.tags) ? n.tags : [], home: n === home,
  });
  if (home) addNote(home, -1);
  own.forEach((f, i) => node('folder:' + f, 'folder', f, i, {}));
  if (shared) node('folder:*', 'folder', `${folders.length - own.length} smaller folders`, own.length, {});
  data.notes.forEach((n) => { if (n !== home) addNote(n, n.folder ? sectorOf(n.folder) : -1); });

  // Tags on a single note connect nothing, so they stay in the panel and off the map.
  const uses = new Map();
  data.notes.forEach((n) => new Set(n.tags || []).forEach((t) => uses.set(t, (uses.get(t) || []).concat(n.id))));
  const tags = [...uses].filter((t) => t[1].length > 1).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, MAX_TAGS);
  tags.forEach(([t]) => node('tag:' + t, 'tag', '#' + t, -1, {}));

  const missing = (data.missing || [])
    .map((m) => ({ title: String(m.title), from: [...new Set(m.from || [])].filter((id) => ids.has(id)) }))
    .filter((m) => m.from.length).sort((a, b) => b.from.length - a.from.length).slice(0, MAX_MISSING);
  missing.forEach((m) => node('missing:' + m.title, 'missing', m.title, byId.get('note:' + m.from[0]).sector, { heat: Math.min(3, m.from.length) }));

  nodes.forEach((n) => { if (n.kind === 'folder') edge('/', n.id, 'folder'); });
  nodes.forEach((n) => {
    if (n.kind !== 'note') return;
    edge(n.home || !n.folder ? '/' : own.includes(n.folder) ? 'folder:' + n.folder : 'folder:*', n.id, 'folder');
  });
  const seen = new Set();
  let ignored = 0;
  (data.links || []).forEach((l) => {
    const key = l.from + '\n' + l.to;
    if (!ids.has(l.from) || !ids.has(l.to) || l.from === l.to) { ignored++; return; }
    if (seen.has(key)) return;
    seen.add(key);
    const back = seen.has(l.to + '\n' + l.from);
    if (back) edges.find((e) => e.kind === 'link' && e.a.ref === l.to && e.b.ref === l.from).both = true;
    else edge('note:' + l.from, 'note:' + l.to, 'link');
  });
  tags.forEach(([t, notes]) => notes.forEach((id) => edge('tag:' + t, 'note:' + id, 'tag')));
  missing.forEach((m) => m.from.forEach((id) => edge('missing:' + m.title, 'note:' + id, 'missing')));

  nodes.forEach((n) => { n.edges = []; });
  edges.forEach((e) => { e.a.edges.push(e); e.b.edges.push(e); });
  nodes.forEach((n) => { n.degree = n.edges.length; });

  return {
    name: data.name || 'Vault', nodes, edges, byId, root, ignored,
    // A flat vault has no folders: its notes are dealt out over four sectors.
    sectors: own.length + (shared ? 1 : 0) || 4,
    counts: { notes: data.notes.length, links: seen.size, folders: folders.length, missing: (data.missing || []).length },
  };
}

export const other = (e, n) => (e.a === n ? e.b : e.a);

/** Hops from `start` to every node it can reach through visible nodes. */
export function hopsFrom(start) {
  const hops = new Map([[start, 0]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    n.edges.forEach((e) => {
      const o = other(e, n);
      if (!hops.has(o) && o.visible) { hops.set(o, hops.get(n) + 1); queue.push(o); }
    });
  }
  return hops;
}

/** Ranked search: whole title, then prefix, then start of a word, then anywhere. */
export function searchNodes(nodes, text, limit = 8) {
  const q = fold(text).trim();
  if (!q) return { hits: [], total: 0 };
  const hits = [];
  nodes.forEach((n) => {
    if (!n.visible) return;
    const i = n.search.indexOf(q);
    if (i < 0) return;
    const wordStart = i > 0 && !/[\p{L}\p{N}]/u.test(n.search[i - 1]);
    hits.push({ n, rank: n.search === q ? 0 : i === 0 ? 1 : wordStart ? 2 : 3 });
  });
  hits.sort((a, b) => a.rank - b.rank || (b.n.kind === 'note') - (a.n.kind === 'note') || b.n.degree - a.n.degree);
  return { hits: hits.slice(0, limit).map((h) => h.n), total: hits.length };
}
