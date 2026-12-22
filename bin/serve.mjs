#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createApp } from '../lib/server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { port: { type: 'string', default: process.env.PORT || '4173' }, demo: { type: 'boolean' }, lan: { type: 'boolean' } } });
const vault = resolve(root, 'vault/graph.json'), own = !values.demo && existsSync(vault);
const port = Number(values.port);

const server = createApp({ web: resolve(root, 'web'), graph: own ? vault : null, lan: values.lan });
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try: npm start -- --port ${port + 1}` : e.message);
  process.exit(1);
});
server.listen(port, values.lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Showing ${own ? 'your notes (vault/graph.json)' : 'the demo vault'}: http://localhost:${port}`);
  if (!values.lan) return;
  const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal);
  addresses.forEach((a) => console.log(`On your network: http://${a.address}:${port}`));
  console.log('Anyone on this network can open the map while this is running.');
});
