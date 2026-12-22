// Records the pictures and the video in docs/ from the demo vault:
//   node tools/capture.mjs stills
//   node tools/capture.mjs video     (needs ffmpeg)
// The video runs on a simulated clock, one screenshot per frame, so it is
// smooth even on a machine without a graphics card.
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { createApp } from '../lib/server.mjs';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const executablePath = [process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const server = createApp({ web: at('web') });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/?capture`;
const browser = await chromium.launch({ executablePath });

async function open(options, hash) {
  const page = await (await browser.newContext(options)).newPage();
  await page.addInitScript(() => {
    let now = 0, queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.tick = (ms, count = 1) => { while (count--) { now += ms; const q = queue; queue = []; q.forEach((f) => f(now)); } };
  });
  await page.goto(`${url}#${hash}`);
  await page.waitForFunction(() => window.secondBrain, null, { polling: 50 });
  return page;
}

async function stills() {
  const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
  const note = (path) => '/' + encodeURIComponent('note:' + path);
  for (const [name, options, hash, seconds] of [
    ['milky-way', desktop, 'milky-way', 4], ['note', desktop, 'black-hole' + note('Product/Heron'), 10],
    ['spine', desktop, 'spine', 5], ['phone', phone, 'saturn' + note('Product/Heron'), 6],
  ]) {
    const page = await open(options, hash);
    // A second at a time, waiting for the drawing: without a graphics card it falls behind.
    for (let i = 0; i < seconds; i++) await page.evaluate(() => { window.tick(1000 / 30, 30); window.secondBrain.view.renderer.gl.finish(); });
    await page.screenshot({ path: at(`docs/${name}.jpg`), type: 'jpeg', quality: 88 });
    await page.close();
  }
}

async function video() {
  const FPS = 30, page = await open({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 }, 'milky-way');
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '30', '-colorspace', 'bt709', '-movflags', '+faststart', at('docs/demo.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  const roll = async (seconds) => {
    for (let i = 0; i < Math.round(seconds * FPS); i++) {
      await page.evaluate((ms) => window.tick(ms), 1000 / FPS);
      if (!ffmpeg.stdin.write(await page.screenshot({ type: 'jpeg', quality: 92 }))) await once(ffmpeg.stdin, 'drain');
    }
  };
  const scene = (name) => page.getByRole('button', { name, exact: true }).click();
  // Already in place on the first frame: no arrival, the picture is there at once.
  await page.evaluate(() => { const c = window.secondBrain.view.camera; c.distance = c.goalDistance = c.home * 0.88; window.tick(33, 60); });
  await roll(4.5);
  await page.locator('#search').focus();
  for (const letter of 'battery sw') { await page.keyboard.type(letter); await roll(0.1); }
  await roll(0.6);
  await page.keyboard.press('Enter');
  await roll(4.3);
  await page.keyboard.press('Escape');
  await scene('Black hole');
  await roll(2.2);
  await page.evaluate(() => { for (let i = 0; i < 2; i++) window.secondBrain.view.zoom(1.35); });
  await roll(2);
  await scene('Saturn'); await roll(3);
  await scene('Spine'); await roll(3);
  await scene('Double helix'); await roll(2.6);
  await scene('Galaxy'); await roll(3);
  ffmpeg.stdin.end();
  await once(ffmpeg, 'close');
}

await ({ stills, video }[process.argv[2]] || (() => console.error('Usage: node tools/capture.mjs stills|video')))();
await browser.close();
server.close();
