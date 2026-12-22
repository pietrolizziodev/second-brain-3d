// The web folder on its own, as GitHub Pages serves it: no server code, a sub-path in the address.
import { test, expect } from '@playwright/test';
import { answerWith, at, hostStatic, lit, open } from './helpers.mjs';

let host;
test.beforeAll(async () => { host = await hostStatic(); });
test.afterAll(() => host.close());

test('works from a sub-path, and opens notes there', async ({ page }) => {
  const problems = await open(page, 'black-hole', '', host.url);
  expect((await lit(page)).share).toBeGreaterThan(0.004);
  await answerWith(page, at('demo-vault'));
  await page.getByRole('button', { name: 'Open your notes' }).click();
  await expect(page.locator('#vault')).toHaveText('demo-vault');
  expect(host.missing).toEqual([]);
  expect(problems).toEqual([]);
});

test('may not contact other addresses even where no server says so', async ({ page }) => {
  await open(page, '', '', host.url);
  const refused = await page.evaluate(() => new Promise((resolve) => {
    const seen = [];
    document.addEventListener('securitypolicyviolation', (e) => { seen.push(e.effectiveDirective); if (seen.length === 2) resolve(seen.sort()); });
    fetch('https://example.org/').catch(() => {});
    new Image().src = 'https://example.org/x.png';
    setTimeout(() => resolve(seen), 3000);
  }));
  expect(refused).toEqual(['connect-src', 'img-src']);
});
