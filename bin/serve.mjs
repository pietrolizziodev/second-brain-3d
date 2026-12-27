#!/usr/bin/env node
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { importVault } from '../lib/import.mjs';
import { createApp } from '../lib/server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const usage = `Usage: second-brain-3d [folder] [options]

  [folder]            Markdown folder to show; without it, your imported notes or the demo
  --graph <file>      show a JSON file made by your own tool (docs/FORMAT.md)
  --demo              show the demo
  --port <number>     default 4173
  --lan               let other devices on your network open the map`;

function fail(message) { console.error(message); process.exit(1); }

let options;
try {
  options = parseArgs({
    allowPositionals: true,
    options: { graph: { type: 'string' }, port: { type: 'string', default: process.env.PORT || '4173' }, demo: { type: 'boolean' }, lan: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
} catch (e) { fail(`${e.message}\n\n${usage}`); }
const { values, positionals } = options;
if (values.help) { console.log(usage); process.exit(0); }
if (positionals.length + Boolean(values.graph) + Boolean(values.demo) > 1) fail(`Choose one of: a folder, --graph, --demo.\n\n${usage}`);

const from = process.env.INIT_CWD || process.cwd(), port = Number(values.port);
const imported = resolve(root, 'vault/graph.json');
let graph = null, label = 'the demo vault';
if (positionals.length) {
  const folder = resolve(from, positionals[0]);
  const result = await importVault(folder).catch((e) => fail(e.message));
  // The copy the page reads lives in a private temporary folder for as long as this runs.
  const temporary = mkdtempSync(join(tmpdir(), 'second-brain-3d-'));
  process.on('exit', () => rmSync(temporary, { recursive: true, force: true }));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
  graph = join(temporary, 'graph.json');
  writeFileSync(graph, JSON.stringify(result.graph), { mode: 0o600 });
  label = `${result.graph.notes.length} notes from ${folder}`;
} else if (values.graph) {
  graph = resolve(from, values.graph);
  if (!existsSync(graph)) fail(`No such file: ${graph}`);
  label = graph;
} else if (!values.demo && existsSync(imported)) {
  graph = imported;
  label = 'your notes (vault/graph.json)';
}

const server = createApp({ web: resolve(root, 'web'), graph, lan: values.lan });
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try --port ${port + 1}` : e.message);
  process.exit(1);
});
server.listen(port, values.lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Showing ${label}: http://localhost:${port}`);
  if (!values.lan) return;
  const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
  addresses.forEach((a) => console.log(`On your network: http://${a.address}:${port}`));
  console.log('Anyone on this network can open the map while this is running.');
});
