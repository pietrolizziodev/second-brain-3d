// Turns a folder of Markdown notes into the graph described in docs/FORMAT.md.
// Reads files, writes nothing and opens no connection.
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, extname, join, posix, resolve } from 'node:path';
import { parseNote } from './markdown.mjs';

const SKIP = new Set(['node_modules']);
const NOTE = /\.(md|markdown)$/i;
const HOME = /^(?:\d+[ _-]*)?(?:index|home|start(?: here)?|readme|moc)$/i;
// macOS stores "è" as two characters, other systems as one: compare them in one form.
const key = (s) => s.normalize('NFC').toLowerCase();

async function walk(dir, prefix, exclude, out) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const path = prefix ? prefix + '/' + e.name : e.name;
    if (e.name.startsWith('.') || SKIP.has(e.name) || exclude.has(key(path))) continue;
    if (e.isDirectory()) await walk(join(dir, e.name), path, exclude, out);
    else if (e.isFile()) (NOTE.test(e.name) ? out.notes : out.files).push(path); // symbolic links are not followed
  }
  return out;
}

export async function importVault(folder, { name, excerpts = true, exclude = [] } = {}) {
  const root = resolve(folder);
  const info = await stat(root).catch(() => null);
  if (!info || !info.isDirectory()) throw new Error(`Not a folder: ${root}`);
  const skip = new Set(exclude.map((p) => key(p.replace(/\\/g, '/').replace(/^\.?\/|\/$/g, ''))));
  const found = await walk(root, '', skip, { notes: [], files: [] });
  if (!found.notes.length) throw new Error(`No Markdown notes (.md) in ${root}`);
  const obsidian = await stat(join(root, '.obsidian')).then((s) => s.isDirectory(), () => false);

  const notes = [], byPath = new Map(), byName = new Map(), byAlias = new Map();
  const index = (map, k, n) => map.set(k, (map.get(k) || []).concat(n));
  for (const file of found.notes) {
    const parsed = parseNote(await readFile(join(root, file), 'utf8'), { excerpt: excerpts ? 320 : 0 });
    const path = file.replace(NOTE, ''), slash = path.indexOf('/');
    const n = {
      ...parsed, file, path, id: byPath.has(key(path)) ? file.normalize('NFC') : path.normalize('NFC'),
      dir: posix.dirname(path) === '.' ? '' : posix.dirname(path), folder: slash > 0 ? path.slice(0, slash).normalize('NFC') : '',
      title: (parsed.title || posix.basename(path)).normalize('NFC'),
    };
    notes.push(n);
    if (!byPath.has(key(path))) byPath.set(key(path), n);
    index(byName, key(posix.basename(path)), n);
    parsed.aliases.forEach((a) => index(byAlias, key(a), n));
  }
  const attachments = new Set(found.files.flatMap((f) => [key(f), key(posix.basename(f))]));

  const ambiguous = new Map();
  // Several notes share the name: same folder first, then nearest to the top, then A to Z.
  const choose = (candidates, from, target) => {
    if (candidates.length < 2) return candidates[0];
    const best = candidates.slice().sort((a, b) => (b.dir === from.dir) - (a.dir === from.dir) || a.path.split('/').length - b.path.split('/').length || (a.path < b.path ? -1 : 1))[0];
    ambiguous.set(key(target), { target, chosen: best.path, others: candidates.length - 1 });
    return best;
  };
  function find({ target, wiki }, from) {
    const clean = target.replace(/\\/g, '/').replace(NOTE, '');
    const relative = key(posix.normalize(posix.join(from.dir, clean)));
    if (!wiki) return byPath.get(relative) || byPath.get(key(clean.replace(/^\/+/, '')));
    const t = key(clean.replace(/^\/+/, ''));
    if (/^\.{1,2}\//.test(clean)) return byPath.get(relative);
    if (!t.includes('/')) return choose(byName.get(t) || [], from, target) || choose(byAlias.get(t) || [], from, target);
    return byPath.get(t) || choose((byName.get(posix.basename(t)) || []).filter((n) => key(n.path).endsWith('/' + t)), from, target);
  }

  const links = [], seen = new Set(), missing = new Map();
  for (const n of notes) for (const l of n.links) {
    const to = find(l, n);
    if (to) {
      const pair = n.id + '\n' + to.id;
      if (to !== n && !seen.has(pair)) { seen.add(pair); links.push({ from: n.id, to: to.id }); }
      continue;
    }
    // [[photo.png]] is an attachment, not a note somebody forgot to write.
    if (attachments.has(key(l.target)) || attachments.has(key(posix.basename(l.target))) || /^\.(png|jpe?g|gif|svg|webp|avif|bmp|pdf|mp[34]|m4a|wav|ogg|webm|mov|canvas|base|csv|xlsx?|docx?|pptx?|zip)$/i.test(extname(l.target))) continue;
    const title = posix.basename(l.target.replace(/\\/g, '/').replace(NOTE, '')).normalize('NFC');
    if (!title || title === '..') continue;
    const m = missing.get(key(title)) || { title, from: new Set() };
    m.from.add(n.id);
    missing.set(key(title), m);
  }

  const top = notes.filter((n) => !n.dir && HOME.test(posix.basename(n.path)));
  const home = top.sort((a, b) => a.path.length - b.path.length)[0];
  const vault = basename(root);
  const graph = {
    version: 1, name: name || vault, ...(home && { home: home.id }),
    notes: notes.map((n) => ({
      id: n.id, title: n.title, ...(n.folder && { folder: n.folder }), path: n.file.normalize('NFC'),
      ...(n.tags.length && { tags: n.tags }), ...(n.excerpt && { excerpt: n.excerpt }),
      ...(obsidian && { url: `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(n.path)}` }),
    })),
    links,
    missing: [...missing.values()].map((m) => ({ title: m.title, from: [...m.from] })).sort((a, b) => b.from.length - a.from.length || (a.title < b.title ? -1 : 1)),
  };
  return { graph, ambiguous: [...ambiguous.values()] };
}
