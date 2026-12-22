#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { importVault } from '../lib/import.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const usage = `Usage: npm run import -- <folder> [options]

  --name <text>       name shown at the centre of the map (default: folder name)
  --exclude <path>    folder or file to leave out, relative to <folder>; repeatable
  --no-excerpts       store titles and links only, none of the text
  --out <file>        where to write (default: vault/graph.json, ignored by git)`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { name: { type: 'string' }, out: { type: 'string' }, exclude: { type: 'string', multiple: true }, 'no-excerpts': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help || positionals.length !== 1) {
    console.log(usage);
    process.exit(values.help ? 0 : 1);
  }
  // npm runs scripts from the project folder; INIT_CWD is where the command was typed.
  const from = process.env.INIT_CWD || process.cwd();
  const { graph, ambiguous } = await importVault(resolve(from, positionals[0]), { name: values.name, exclude: values.exclude, excerpts: !values['no-excerpts'] });
  const out = values.out ? resolve(from, values.out) : resolve(root, 'vault/graph.json');
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(graph, null, 1) + '\n');

  const folders = new Set(graph.notes.map((n) => n.folder).filter(Boolean)).size;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  console.log(`${count(graph.notes.length, 'note')} in ${count(folders, 'folder')}, ${count(graph.links.length, 'link')}.`);
  const few = (list, line) => { list.slice(0, 5).forEach((x) => console.log('  ' + line(x))); if (list.length > 5) console.log(`  and ${list.length - 5} more`); };
  if (graph.missing.length) { console.log(`Linked but not written yet: ${count(graph.missing.length, 'note')}. The map shows them as hollow rings:`); few(graph.missing, (m) => `${m.title}  (linked from ${m.from.length})`); }
  if (ambiguous.length) { console.log(`${ambiguous.length} link targets match more than one note:`); few(ambiguous, (a) => `${a.target}  -> ${a.chosen}`); }
  console.log(`\nWritten to ${relative(from, out) || out}. Now run: npm start`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
