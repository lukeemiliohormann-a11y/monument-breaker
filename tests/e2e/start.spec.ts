import { expect, test } from '@playwright/test';
import { watch } from './helpers';

test('der Ladehinweis verschwindet, sobald das Spiel steht', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1', { waitUntil: 'commit' });
  await expect(page.locator('.splash')).toContainText('Bauwerke werden aufgestellt');
  await page.waitForFunction(() => window.__spoon);
  await expect(page.locator('.splash')).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('ohne deutschen Browser startet das Spiel auf Englisch', async ({ browser }) => {
  const page = await browser.newPage({ locale: 'fr-FR' });
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await expect(page.locator('.start b')).toHaveText('Click to start chipping');
  await page.close();
});

test('am Handy steht der Hinweis auf Maus und Tastatur, geladen wird nichts weiter', async ({ browser }) => {
  const page = await browser.newPage({ locale: 'de-DE', isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  const photos: string[] = [];
  // Vite liefert die Verweise auf die Bilder im Entwicklungsserver als kleine Skripte aus, die zaehlen nicht
  page.on('request', (r) => { if (r.resourceType() !== 'script' && /\.(webp|jpg)(\?|$)/.test(r.url())) photos.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('.splash')).toContainText('braucht Maus und Tastatur');
  await page.waitForTimeout(1000);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(photos).toEqual([]);
  await page.screenshot({ path: 'artifacts/phase3/start-handy.png' });
  await page.close();
});
