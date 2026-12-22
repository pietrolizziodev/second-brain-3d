// "Open your notes" and "Save image".
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { answerWith, at, open } from './helpers.mjs';

const button = (page) => page.getByRole('button', { name: 'Open your notes' });
let dir;
test.beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'notes-')); });
test.afterAll(() => rm(dir, { recursive: true, force: true }));

/** What `npm run import` writes for the demo folder. */
async function imported() {
  const out = join(dir, `graph-${process.pid}-${Math.random()}.json`);
  execFileSync('node', [at('bin/import.mjs'), at('demo-vault'), '--out', out]);
  return JSON.parse(await readFile(out, 'utf8'));
}
const shown = (page) => page.evaluate(() => window.secondBrain.data);

test('a folder opened in the page gives the same graph as the import command', async ({ page }) => {
  const problems = await open(page, 'atom/' + encodeURIComponent('note:Product/Heron'));
  await answerWith(page, at('demo-vault'));
  const requests = [];
  page.on('request', (r) => { if (!r.url().endsWith('/icon.svg')) requests.push(r.url()); }); // the tab icon, again
  await button(page).click();
  await expect(page.locator('#vault')).toHaveText('demo-vault');
  expect(await shown(page)).toEqual(await imported());
  await expect(page.locator('#counts')).toHaveText('143 notes, 197 links');
  await expect(page.locator('#scene-name')).toHaveText('Atom');
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#legend')).toContainText('Notes143');
  // The new notes work, and nothing of them goes out: no request, nothing in address or title.
  await page.fill('#search', 'fit stu');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel-title')).toHaveText('Fit study');
  await expect(page).toHaveURL(/#atom$/);
  await expect(page).toHaveTitle('Your notes · Second Brain 3D');
  expect(requests).toEqual([]);
  expect(problems).toEqual([]);
});

test('browsers without folder handles use the upload field, with the same result', async ({ page }) => {
  await page.addInitScript(() => { delete window.showDirectoryPicker; });
  const problems = await open(page);
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), button(page).click()]);
  await dialog.setFiles(at('demo-vault'));
  await expect(page.locator('#vault')).toHaveText('demo-vault');
  expect(await shown(page)).toEqual(await imported());
  expect(problems).toEqual([]);
});

test('without any way to choose a folder, a message says so and the demo stays', async ({ page }) => {
  await page.addInitScript(() => { delete window.showDirectoryPicker; delete HTMLInputElement.prototype.webkitdirectory; });
  const problems = await open(page);
  await button(page).click();
  await expect(page.locator('#notice')).toContainText('This browser cannot open a folder.');
  await expect(page.locator('#vault')).toHaveText('Fennmoor');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('#notice')).toBeHidden();
  expect(problems).toEqual([]);
});

test('changing your mind or choosing a folder without notes leaves the demo in place', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { window.showDirectoryPicker = async () => { throw new DOMException('The user aborted a request.', 'AbortError'); }; });
  await button(page).click();
  await expect(button(page)).toBeEnabled();
  await expect(page.locator('#notice')).toBeHidden();
  await writeFile(join(dir, 'x.txt'), 'x');
  await answerWith(page, dir);
  await button(page).click();
  await expect(page.locator('#notice')).toContainText('No Markdown notes');
  await expect(page.locator('#vault')).toHaveText('Fennmoor');
});

/** Clicks "Save image"; returns the file and every text drawn into it. */
async function save(page) {
  await page.evaluate(() => {
    window.drawn = [];
    const { prototype } = CanvasRenderingContext2D;
    window.original ||= prototype.fillText;
    prototype.fillText = function (text, ...rest) { window.drawn.push(text); return window.original.call(this, text, ...rest); };
  });
  // The click handler runs in one go, so what is recorded during it is the picture (and the repaint after it).
  const [download, texts] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => {
    window.drawn = [];
    const { view } = window.secondBrain, paint = view.paint.bind(view);
    let calls = 0, inPicture = null;
    view.paint = (o) => { if (calls++) inPicture ||= window.drawn.slice(); return paint(o); };
    document.querySelector('#save-image').click();
    delete view.paint;
    return inPicture;
  })]);
  const png = await readFile(await download.path());
  const picture = await page.evaluate(async (src) => {
    const image = await createImageBitmap(await new Promise((r, no) => { const i = new Image(); i.onload = () => r(i); i.onerror = no; i.src = src; }));
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.canvas.width = image.width; c.canvas.height = image.height;
    c.fillRect(0, 0, image.width, image.height); // black behind it, so transparent parts count as dark
    c.drawImage(image, 0, 0);
    const lit = (x, y, w, h, over = 200) => { const { data } = c.getImageData(x, y, w, h); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > over) n++; return n / (w * h); };
    return { width: image.width, height: image.height, middle: lit(image.width / 4, image.height / 4, image.width / 2, image.height / 2), corner: lit(image.width - 220, image.height - 60, 210, 50), glow: lit(image.width / 4, image.height / 4, image.width / 2, image.height / 2, 40) };
  }, 'data:image/png;base64,' + png.toString('base64'));
  return { name: download.suggestedFilename(), texts, picture };
}

test('saves the scene as a picture, with titles for the demo and without if asked', async ({ page }) => {
  const problems = await open(page, 'milky-way');
  await expect(page.locator('#titles')).toBeChecked();
  const size = () => page.evaluate(() => document.querySelector('canvas').width);
  const before = await size(), a = await save(page);
  expect(a.name).toBe('second-brain-3d-milky-way.png');
  expect(a.picture).toMatchObject({ width: 2560, height: 1600 });
  expect(a.picture.middle).toBeGreaterThan(0.01);
  expect(a.picture.corner).toBeGreaterThan(0.02); // the project name
  expect(a.texts).toEqual(expect.arrayContaining(['Engineering', 'Heron', 'Second Brain 3D']));
  expect(await size()).toBe(before);
  await page.locator('label[for=titles]').click();
  const b = await save(page);
  expect(b.texts).toEqual(['Second Brain 3D']);
  expect(b.picture.glow).toBeGreaterThan(0.5); // the particles too: discs and links alone give 0.39
  expect(problems).toEqual([]);
});

test('titles start hidden in pictures of the reader’s own notes', async ({ page }) => {
  await open(page);
  await answerWith(page, at('demo-vault'));
  await button(page).click();
  await expect(page.locator('#vault')).toHaveText('demo-vault');
  await expect(page.locator('#titles')).not.toBeChecked();
  expect((await save(page)).texts).toEqual(['Second Brain 3D']);
});

test('notes imported from the terminal count as the reader’s own too', async ({ page }) => {
  await page.route('**/data/graph.json', async (r) => r.fulfill({ json: await imported() }));
  await open(page);
  await expect(page.locator('#titles')).not.toBeChecked();
});
