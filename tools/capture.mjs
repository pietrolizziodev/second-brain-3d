// Records the pictures and videos in docs/ from the demo vault (videos need ffmpeg):
//   node tools/capture.mjs stills | readme | social
// Everything runs on a simulated clock, so films are smooth even on a machine
// without a graphics card. The same clock lets several browsers share a film:
// each plays it from the start and records only its own part.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { createApp } from '../lib/server.mjs';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const executablePath = [process.env.CHROMIUM_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
const FPS = 30, BROWSERS = Math.min(4, cpus().length);
const note = (path) => '/' + encodeURIComponent('note:' + path);
const server = createApp({ web: at('web') });
await new Promise((r) => server.listen(0, '127.0.0.1', r));

/** Runs `work` in a browser of its own, on a page where time only moves with `tick`. */
async function browse(options, hash, work, css = '') {
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await (await browser.newContext({ ...options, bypassCSP: true })).newPage();
    await page.addInitScript(() => {
      let now = 0, queue = [];
      performance.now = () => now;
      window.requestAnimationFrame = (f) => queue.push(f);
      window.tick = (ms, count = 1) => { while (count--) { now += ms; const q = queue; queue = []; q.forEach((f) => f(now)); } };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/?capture#${hash}`);
    await page.waitForFunction(() => window.secondBrain, null, { polling: 50 });
    if (css) { await page.addStyleTag({ content: css }); await page.evaluate(() => window.secondBrain.view.resize()); }
    return await work(page);
  } finally { await browser.close(); }
}
/** Lets the scene run, a second at a time: without a graphics card the drawing falls behind. */
async function settle(page, seconds) {
  for (let i = 0; i < seconds; i++) await page.evaluate((fps) => { window.tick(1000 / fps, fps); window.secondBrain.view.renderer.gl.finish(); }, FPS);
}
async function ffmpeg(...args) {
  const [code] = await once(spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args.map(String)], { stdio: 'inherit' }), 'close');
  if (code) throw new Error('ffmpeg failed');
}

/* pictures */
async function stills() {
  const desktop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
  await Promise.all([
    ['milky-way', desktop, 'milky-way', 4], ['note', desktop, 'black-hole' + note('Product/Heron'), 10], ['spine', desktop, 'spine', 5],
    ['bubbles', desktop, 'bubbles', 3], ['phone', phone, 'milky-way' + note('Product/Heron'), 6],
  ].map(([name, options, hash, seconds]) => browse(options, hash, async (page) => {
    await settle(page, seconds);
    await page.screenshot({ path: at(`docs/${name}.jpg`), type: 'jpeg', quality: 85 });
  })));
}

/* films */
const BARE = 'header, footer, nav { display: none !important; }';
const TITLES = `${BARE}
  body::before { content: ""; position: fixed; z-index: 1; left: 0; right: 0; top: 0; height: 150px; background: linear-gradient(rgba(3, 3, 4, .9) 40%, rgba(3, 3, 4, 0)); pointer-events: none; }
  #panel { z-index: 2; }
  .film { position: fixed; z-index: 1; left: 40px; top: 34px; max-width: 560px; text-wrap: balance; font-weight: 600; font-size: 30px; line-height: 1.2; letter-spacing: -.01em; text-shadow: 0 0 4px #030304, 0 0 12px #030304, 0 0 24px #030304; }
  .film + .film { top: auto; bottom: 26px; font-size: 15px; font-weight: 400; letter-spacing: 0; color: var(--soft); }
  @media (max-width: 760px) { .film { left: 28px; right: 28px; top: 28px; font-size: 28px; } .film + .film { display: none; } #panel { max-height: 262px; } }`;

/**
 * A film is a list of shots `[seconds, setup, move]`: `setup` runs once in the page,
 * `move(camera, t)` before every frame with t from 0 to 1.
 */
async function film({ size: [width, height], scale, css, shots }, encode) {
  const dir = await mkdtemp(join(tmpdir(), 'film-'));
  const frames = shots.flatMap(([seconds, setup, move], shot) => Array.from({ length: Math.round(seconds * FPS) }, (_, i, { length } = { length: Math.round(seconds * FPS) }) => ({ shot, first: i === 0, t: i / (length - 1) })));
  const record = (from, to) => browse({ viewport: { width, height }, deviceScaleFactor: scale }, 'black-hole', async (page) => {
    await page.evaluate((shots) => {
      window.shots = shots.map(([setup, move]) => [setup, move].map((f) => f && (0, eval)(`(${f})`)));
      window.caption = (text) => { document.querySelectorAll('.film').forEach((e) => e.remove()); for (const t of [text, 'Second Brain 3D']) document.body.append(Object.assign(document.createElement('p'), { className: 'film', textContent: t })); };
      window.titles = (titles) => { const { view } = window.secondBrain; view.paint = () => Object.getPrototypeOf(view).paint.call(view, { titles }); };
      window.step = ({ shot, first, t }, ms) => {
        const { view, graph } = window.secondBrain, [setup, move] = window.shots[shot];
        if (first && setup) setup(view, graph);
        if (move) move(view.camera, t);
        window.tick(ms);
      };
    }, shots.map(([, setup, move]) => [setup && String(setup), move && String(move)]));
    // The part before `from` belongs to another browser: play it without drawing.
    await page.evaluate(([before, ms]) => {
      const { renderer } = window.secondBrain.view;
      renderer.draw = () => {};
      before.forEach((f) => window.step(f, ms));
      delete renderer.draw;
    }, [frames.slice(0, from), 1000 / FPS]);
    for (let i = from; i < to; i++) {
      await page.evaluate(([f, ms]) => window.step(f, ms), [frames[i], 1000 / FPS]);
      await page.screenshot({ path: join(dir, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 96 });
    }
  }, css);
  const part = Math.ceil(frames.length / BROWSERS);
  await Promise.all(Array.from({ length: BROWSERS }, (_, i) => record(i * part, Math.min(frames.length, (i + 1) * part))));
  await encode(['-framerate', FPS, '-i', join(dir, '%05d.jpg')]);
  await rm(dir, { recursive: true });
}

const open = (id) => `() => { const row = [...document.querySelectorAll('#panel li button')].find((b) => b.dataset.node === ${JSON.stringify(id)}); row.click(); }`;
const scene = (id, titles = true) => `document.querySelector('[data-scene=${id}]').click(); window.titles(${titles});`;
// Fast at first, then almost still.
const approach = '(c, t) => { const k = 1 - Math.pow(1 - Math.min(1, t * 1.25), 3); c.distance = c.goalDistance = c.home * (1.5 - 1.2 * k); c.pitch = -0.2 - 0.25 * k; }';
const drift = '(c, t) => { c.distance = c.goalDistance = c.home * (0.9 - 0.16 * t); }';
const pickHeron = `(view, graph) => { view.dispatchEvent(new CustomEvent('pick', { detail: { node: graph.byId.get('note:Product/Heron'), fly: true } }));`;

const nearer = '(c) => { c.goalDistance *= 0.9985; }';
// Below the caption, on the tall film.
const lower = 'if (innerWidth < 760) { const shift = view.camera.goalShift; view.setInsets({ bottom: -2 * shift[1] - 70 }); view.setInsets = () => {}; } ';

async function social() {
  await mkdir(at('docs/social'), { recursive: true });
  const shots = [
    [3.5, `() => { ${scene('black-hole', false)} caption('A folder of Markdown notes, as a black hole'); }`, approach],
    [4.5, `() => { ${scene('milky-way')} caption('The same notes as a galaxy: notes are stars, links are lines'); }`, drift],
    [5, `${pickHeron} caption('Open a note to see what it links to'); ${lower} }`, nearer],
    [5, `(view) => { (${open('missing:Heron Light')})(); caption('A ring is a note you mention but have not written yet'); view.camera.goalDistance *= 0.7; ${lower} }`, nearer],
  ];
  const h264 = (name) => (input) => ffmpeg(...input, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', 25, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', at(`docs/social/${name}.mp4`));
  await film({ size: [1200, 675], scale: 1.6, css: TITLES, shots }, h264('wide-1920x1080'));
  await film({ size: [540, 675], scale: 2, css: TITLES, shots }, h264('tall-1080x1350'));
  await preview();
}

/** The picture GitHub shows when the repository is shared. */
const preview = () => browse({ viewport: { width: 1280, height: 640 } }, 'black-hole', async (page) => {
  await page.evaluate(() => {
    const { view } = window.secondBrain, { camera } = view;
    view.paint = () => Object.getPrototypeOf(view).paint.call(view, { titles: false });
    camera.distance = camera.goalDistance = camera.home * 0.36;
    camera.pitch = -0.42;
    camera.shift = [230, 0]; camera.goalShift = [230, 0];
    document.body.insertAdjacentHTML('beforeend', '<div class="card"><h1>Second Brain 3D</h1><p>A folder of Markdown notes,<br>seen in 3D in your browser.</p></div>');
  });
  await settle(page, 3);
  await page.screenshot({ path: at('docs/social/preview-1280x640.png') });
}, `${BARE} .card { position: fixed; inset: 0; padding: 236px 72px; background: linear-gradient(90deg, rgba(3, 3, 4, .92) 15%, rgba(3, 3, 4, 0) 58%); text-shadow: 0 0 10px #030304, 0 0 30px #030304; } .card h1 { font-size: 60px; } .card p { margin-top: 14px; font-size: 27px; color: #d8d6d1; }`);

async function readme() {
  await film({ size: [960, 540], scale: 1, css: BARE, shots: [
    [2.6, `() => { ${scene('black-hole', false)} }`, approach],
    [2.4, `() => { ${scene('milky-way')} }`, drift],
    [3, `${pickHeron} }`],
  ] }, (input) => ffmpeg(...input, '-vf', 'fps=15', '-c:v', 'libwebp_anim', '-q:v', 60, '-compression_level', 6, '-loop', 0, at('docs/demo.webp')));
}

const job = { stills, social, preview, readme }[process.argv[2]];
if (job) await job(); else console.error('Usage: node tools/capture.mjs stills | readme | social');
server.close();
