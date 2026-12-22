import { test, expect } from '@playwright/test';
import { ALL } from '../web/js/scenes/index.js';
import { open, lit, pointOf } from './helpers.mjs';

for (const scene of ALL) {
  test(`scene ${scene.id} opens and draws without errors`, async ({ page }) => {
    const problems = await open(page, scene.id === 'galaxy' ? 'atom' : 'galaxy');
    await page.getByRole('button', { name: scene.name, exact: true }).click();
    await expect(page.locator('#scene-name')).toHaveText(scene.name);
    await expect(page).toHaveURL(new RegExp('#' + scene.id + '$'));
    const { share, error } = await lit(page);
    expect(share).toBeGreaterThan(0.004);
    expect(error).toBe(0);
    expect(problems).toEqual([]);
  });
}

test('discs drawn on the CPU sit on the halos drawn by the shader', async ({ page }) => {
  // Same motion, two implementations (view.js and the vertex shader): compare them on screen.
  await open(page, 'saturn');
  for (const id of ['black-hole', 'saturn', 'supernova', 'helix']) {
    const off = await page.evaluate(async (id) => {
      const { view, graph } = window.secondBrain;
      const { SCENES } = await import('/js/scenes/index.js');
      const { STRIDE } = await import('/js/builder.js');
      view.setScene(SCENES.find((s) => s.id === id));
      view.time = 37;
      view.setPaused(true);
      await new Promise((r) => { const t = setInterval(() => { if (!view.running) { clearInterval(t); r(); } }, 50); });
      const n = graph.byId.get('note:Research/Fit study'), s = n.slot, r = view.renderer, { gl, canvas } = r;
      const one = new Float32Array(STRIDE);
      one.set([...s.p, ...s.c, s.tx, s.tz, 1, 1, 1, 1, 30, s.w, s.ph, s.pu, s.pf]);
      const sky = r.skyData, scene = r.sceneData;
      r.setSky(new Float32Array(STRIDE)); r.setScene(one);
      r.draw({ time: view.time, camera: view.camera, ratio: view.ratio, scene: view.scene, nodes: [], active: null });
      const px = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let sum = 0, x = 0, y = 0;
      for (let i = 0; i < px.length; i += 4) { const v = Math.max(0, px[i] - 20); sum += v; x += v * ((i / 4) % canvas.width); y += v * Math.floor(i / 4 / canvas.width); }
      r.setSky(sky); r.setScene(scene);
      return sum ? Math.hypot((x / sum + 0.5) / view.ratio - n.screen.x, (canvas.height - y / sum - 0.5) / view.ratio - n.screen.y) : Infinity;
    }, id);
    expect(off, id).toBeLessThan(1.5);
  }
});

test('search finds a note, ignores case and accents, and opens it', async ({ page }) => {
  const problems = await open(page, 'galaxy');
  await page.keyboard.press('/');
  await page.keyboard.type('FÍT stu');
  const options = page.getByRole('option');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText('Fit study');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel-title')).toHaveText('Fit study');
  await expect(page.locator('#panel-body')).toContainText('Thirty people, one adjustable frame.');
  await expect(page.locator('#search')).toHaveValue('');
  expect(problems).toEqual([]);
});

test('search says so when nothing matches', async ({ page }) => {
  await open(page);
  await page.fill('#search', 'zzzz');
  await expect(page.locator('#results')).toHaveText('Nothing with this name');
});

test('clicking a node shows its preview and linked notes, and those lead on', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  const p = await pointOf(page, 'folder:Product');
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('#panel-title')).toHaveText('Product');
  await page.locator('#panel').getByRole('button', { name: 'Heron', exact: true }).click();
  await expect(page.locator('#panel-path')).toHaveText('Product/Heron.md');
  const section = (title) => page.locator('#panel section').filter({ has: page.locator('h3', { hasText: title }) });
  await expect(section('Links to')).toContainText('Rain canopy');
  await expect(section('Linked from')).toContainText('City parking');
  await expect(section('not written yet')).toContainText('Heron Light');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  expect(problems).toEqual([]);
});

test('the address restores scene and note', async ({ page }) => {
  await open(page, 'atom/' + encodeURIComponent('note:Product/Heron'));
  await expect(page.locator('#scene-name')).toHaveText('Atom');
  await expect(page.locator('#panel-title')).toHaveText('Heron');
});

test('hiding a kind removes it from the map and from search', async ({ page }) => {
  await open(page);
  await page.locator('[data-kind=tag]').click();
  expect(await page.evaluate(() => window.secondBrain.graph.nodes.filter((n) => n.kind === 'tag' && n.visible).length)).toBe(0);
  await page.fill('#search', '#battery');
  await expect(page.locator('#results')).toHaveText('Nothing with this name');
});

test('comes to rest without input, then wakes up', async ({ page }) => {
  await open(page, 'black-hole');
  await page.waitForFunction(() => !window.secondBrain.view.running, null, { timeout: 40_000 });
  const frames = () => page.evaluate(() => window.secondBrain.view.frames);
  const before = await frames();
  await page.waitForTimeout(1500);
  expect(await frames()).toBe(before);
  await page.mouse.move(400, 400);
  await expect.poll(frames).toBeGreaterThan(before + 5);
});

test('with reduced motion nothing moves on its own', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'galaxy');
  await page.waitForFunction(() => !window.secondBrain.view.running, null, { timeout: 5000 });
  expect(await page.evaluate(() => window.secondBrain.view.time)).toBe(0);
});

test('text inside notes is never treated as HTML', async ({ page }) => {
  const bad = '<img src=x onerror="window.hacked=1">';
  await page.route('**/data/graph.json', (r) => r.fulfill({ json: { name: bad, notes: [{ id: 'a', title: bad, folder: bad, tags: [bad], excerpt: bad, url: 'javascript:window.hacked=1' }, { id: 'b', title: 'B' }], links: [{ from: 'b', to: 'a' }], missing: [{ title: bad, from: ['a'] }] } }));
  await open(page, 'galaxy/' + encodeURIComponent('note:a'));
  await expect(page.locator('#panel-title')).toHaveText(bad);
  await expect(page.locator('#panel a, #panel img')).toHaveCount(0);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('a broken graph file gives a readable message', async ({ page }) => {
  await page.route('**/data/graph.json', (r) => r.fulfill({ json: { notes: [{ title: 'No id' }] } }));
  await page.goto('/');
  await expect(page.locator('#error')).toContainText('note 0 has no "id"');
});

test('a diagram stays flat: dragging moves it, clicking a stop selects it', async ({ page }) => {
  const problems = await open(page, 'bus');
  const camera = () => page.evaluate(() => { const c = window.secondBrain.view.camera; return { yaw: c.yaw, pitch: c.pitch, x: c.goal[0] }; });
  const before = await camera();
  await page.mouse.move(700, 440); await page.mouse.down(); await page.mouse.move(600, 440, { steps: 4 }); await page.mouse.up();
  const after = await camera();
  expect(after).toMatchObject({ yaw: 0, pitch: 0 });
  expect(after.x).toBeGreaterThan(before.x + 50);
  await page.getByRole('button', { name: 'Center' }).click();
  const p = await pointOf(page, 'note:Product/Heron');
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('#panel-title')).toHaveText('Heron');
  expect(problems).toEqual([]);
});

test('turning the window tall rebuilds a diagram to fit', async ({ page }) => {
  await open(page, 'columns');
  const width = () => page.evaluate(() => { const x = window.secondBrain.graph.nodes.map((n) => n.slot.p[0]); return Math.max(...x) - Math.min(...x); });
  expect(await width()).toBeGreaterThan(1200);
  await page.setViewportSize({ width: 700, height: 1000 });
  await expect.poll(width).toBeLessThan(1150);
});

for (const [name, size] of [['wide', [1280, 800]], ['tall', [700, 1000]], ['small', [1000, 600]]]) {
  test(`bubbles: titles of notes not written yet stay off the discs and outside their bubble, ${name} window`, async ({ page }) => {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await open(page, 'bubbles');
    const { shown, covered, inwards } = await page.evaluate(() => {
      const { view, graph } = window.secondBrain, shown = [], covered = [], inwards = [];
      const discs = graph.nodes.filter((n) => n.slot.r).map((n) => n.screen);
      for (const [n, [left, top, right, bottom]] of view.overlay.labelled) {
        if (n.kind !== 'missing') continue;
        shown.push(n.label);
        // Distance from the centre of each disc to the closest point of the title.
        const gap = (d) => Math.hypot(d.x - Math.max(left, Math.min(d.x, right)), d.y - Math.max(top, Math.min(d.y, bottom))) - d.r;
        if (discs.some((d) => gap(d) < 0)) covered.push(n.label);
        const [x, y] = n.slot.out, across = (left + right) / 2 - n.screen.x, down = (top + bottom) / 2 - n.screen.y;
        if (across * x - down * y <= 0) inwards.push(n.label);
      }
      return { shown, covered, inwards };
    });
    expect(covered).toEqual([]);
    expect(inwards).toEqual([]);
    expect(shown.length, 'hiding them all would be too easy').toBeGreaterThanOrEqual(3);
  });
}
