import { expect } from '@playwright/test';

/** Opens the app and collects everything that goes wrong in the console. */
export async function open(page, hash = '', query = '') {
  const problems = [];
  page.on('console', (m) => {
    // The GPU driver complains about the test's own screenshots, not about the page.
    if (['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels|software WebGL/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => { if (new URL(r.url()).host !== '127.0.0.1:4199') problems.push('request to ' + r.url()); });
  await page.goto('/' + query + (hash && '#' + hash));
  await page.waitForFunction(() => window.secondBrain && window.secondBrain.view.frames > 1);
  return problems;
}

/** Brightness of the particle canvas: share of sampled pixels that are not background. */
export const lit = (page) => page.evaluate(() => new Promise((resolve) => {
  const { view } = window.secondBrain;
  view.wake();
  requestAnimationFrame(() => {
    const { gl, canvas } = view.renderer, px = new Uint8Array(canvas.width * canvas.height * 4);
    view.renderer.draw({ time: view.time, camera: view.camera, ratio: view.ratio, scene: view.scene, nodes: [], active: null });
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 40) n++;
    resolve({ share: n / (px.length / 4), error: gl.getError() });
  });
}));

/** A point on screen where clicking hits exactly this node. */
export async function pointOf(page, id) {
  const point = await page.evaluate(async (id) => {
    const { view, graph } = window.secondBrain;
    view.setPaused(true);
    await new Promise((r) => { const t = setInterval(() => { if (!view.running) { clearInterval(t); r(); } }, 50); });
    const n = graph.byId.get(id), box = view.stage.getBoundingClientRect();
    return { x: n.screen.x + box.left, y: n.screen.y + box.top, hit: view.overlay.pick(graph.nodes, n.screen.x, n.screen.y, 12) === n };
  }, id);
  expect(point.hit, `${id} is covered by another node`).toBe(true);
  return point;
}
