import { test, expect } from '@playwright/test';
import { open, lit, pointOf } from './helpers.mjs';

test('phone: nothing overflows and controls are big enough to tap', async ({ page }) => {
  const problems = await open(page);
  // Compared with the size of the phone, not with innerWidth: a page that is too wide makes innerWidth grow with it.
  const { width } = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  for (const b of await page.locator('button:visible, input:visible').all()) {
    const box = await b.boundingBox(), name = await b.evaluate((e) => e.textContent.trim() || e.ariaLabel || e.id);
    expect(box.height, name).toBeGreaterThanOrEqual(40);
    if (await b.evaluate((e) => !!e.closest('nav'))) continue; // the scene bar scrolls sideways on purpose
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(width);
  }
  expect((await lit(page)).share).toBeGreaterThan(0.004);
  expect(problems).toEqual([]);
});

test('phone: tap a node, read the sheet, follow a link, close', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  const p = await pointOf(page, 'folder:Research');
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator('#panel-title')).toHaveText('Research');
  const box = await page.locator('#panel').boundingBox(), { width, height } = page.viewportSize();
  expect(box.width).toBe(width);
  expect(box.y).toBeGreaterThan(height * 0.45); // the map stays visible above
  await page.locator('#panel li button').first().tap();
  await expect(page.locator('#panel-path')).toContainText('Research/');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.locator('#panel')).toBeHidden();
  expect(problems).toEqual([]);
});

test('phone: change scene from the bar and search', async ({ page }) => {
  const problems = await open(page);
  await page.getByRole('button', { name: 'Atom', exact: true }).tap();
  await expect(page.locator('#scene-name')).toHaveText('Atom');
  await page.locator('#search').tap();
  await page.keyboard.type('bakery');
  await page.getByRole('option').first().tap();
  await expect(page.locator('#panel-title')).toHaveText('Harbour Bakery');
  expect(problems).toEqual([]);
});

test('phone: dragging turns the scene, pinching zooms', async ({ page }) => {
  await open(page, 'saturn');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const camera = () => page.evaluate(() => { const c = window.secondBrain.view.camera; return { yaw: c.yaw, goal: c.goalDistance }; });
  const a = await camera();
  await touch('touchStart', [120, 400]); await touch('touchMove', [220, 400]); await touch('touchEnd');
  const b = await camera();
  expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.3);
  await touch('touchStart', [180, 400], [220, 400]); await touch('touchMove', [100, 400], [300, 400]); await touch('touchEnd');
  expect((await camera()).goal).toBeLessThan(b.goal * 0.5);
});

test('phone: where only single files can be chosen, a message says so and the demo stays', async ({ page }) => {
  // Older phones: the property exists, setting it does nothing.
  await page.addInitScript(() => {
    delete window.showDirectoryPicker;
    Object.defineProperty(HTMLInputElement.prototype, 'webkitdirectory', { get: () => false, set() {} });
  });
  const problems = await open(page);
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open your notes' }).tap()]);
  await dialog.setFiles({ name: 'one.md', mimeType: 'text/markdown', buffer: Buffer.from('# One') });
  await expect(page.locator('#notice')).toContainText('This browser cannot open a folder.');
  await expect(page.locator('#vault')).toHaveText('Fennmoor');
  const box = await page.locator('#notice').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(problems).toEqual([]);
});
