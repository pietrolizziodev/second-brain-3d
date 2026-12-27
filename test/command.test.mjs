import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(new URL('../bin/serve.mjs', import.meta.url));
let port = 4310;

/** Starts the command with its own temporary folder, reads the map it serves, stops it. */
async function run(...args) {
  const TMPDIR = await mkdtemp(join(tmpdir(), 'command-')), address = ++port;
  const child = spawn(process.execPath, [command, ...args, '--port', String(address)], { env: { ...process.env, TMPDIR, INIT_CWD: '' } });
  let text = '';
  child.stdout.on('data', (d) => (text += d));
  child.stderr.on('data', (d) => (text += d));
  const code = new Promise((r) => child.on('exit', r));
  const ready = new Promise((r) => child.stdout.once('data', r));
  if ((await Promise.race([ready.then(() => 'ready'), code])) !== 'ready') return { text, code: await code };
  const data = await (await fetch(`http://localhost:${address}/data/graph.json`)).json();
  child.kill('SIGINT');
  await code;
  return { text, data, left: readdirSync(TMPDIR) };
}

test('shows a folder in one command and leaves nothing behind', { skip: process.platform === 'win32' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'notes-'));
  await mkdir(join(dir, 'Work'));
  await writeFile(join(dir, 'Work/A.md'), '[[B]]');
  await writeFile(join(dir, 'B.md'), 'Text');
  const { data, text, left } = await run(dir);
  assert.deepEqual(data.notes.map((n) => n.title).sort(), ['A', 'B']);
  assert.match(text, /2 notes from/);
  assert.deepEqual(left, []);
});

test('shows a file made by another tool, with only the required fields', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'map-')), 'map.json');
  await writeFile(file, JSON.stringify({ notes: [{ id: '1', title: 'Ticket' }] }));
  assert.equal((await run('--graph', file)).data.notes[0].title, 'Ticket');
  assert.ok(existsSync(file));
});

test('says what is wrong instead of starting', async () => {
  for (const args of [['/no/such/folder'], ['--graph', '/no/such.json'], ['--demo', '/tmp'], ['--wrong']]) {
    const { code, text } = await run(...args);
    assert.equal(code, 1, args.join(' '));
    assert.doesNotMatch(text, /\n\s+at /);
  }
});
