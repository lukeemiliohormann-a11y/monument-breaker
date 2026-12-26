import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

const open = async (page: import('@playwright/test').Page) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
};

test('Einstellungen, Englisch, Export und Import', async ({ page }) => {
  const errors = watch(page);
  await open(page);
  await page.locator('.gear').click();
  await expect(page.locator('.settings')).toHaveClass(/open/);
  for (const [name, option] of [['shake', 'shake'], ['slowmo', 'slowmo'], ['flashes', 'flashes']] as const) {
    await page.locator(`.settings [name=${name}]`).uncheck();
    expect((await state(page)).options[option]).toBe(false);
  }
  await page.locator('.settings [name=sensitivity]').fill('2');
  await page.locator('.settings [name=volume]').fill('0.3');
  await page.locator('.settings [name=language]').selectOption('en');
  await expect(page.locator('.settings h1')).toHaveText('Settings');
  await expect(page.locator('[data-id=start] b')).toHaveText('Click to start chipping');
  await expect(page.locator('.bench h1')).toHaveText('Workbench');
  await page.screenshot({ path: 'artifacts/phase1/06-einstellungen.png' });

  // Export, weiterspielen, Import stellt den alten Stand wieder her
  await page.evaluate(() => window.__spoon.grant(77, { fester_griff: 2 }));
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-do=save]').click()]);
  expect(download.suggestedFilename()).toBe('monument-breaker-kassenhaus.json');
  const text = readFileSync(await download.path(), 'utf8');
  await page.evaluate(() => window.__spoon.grant(1000, { fester_griff: 9 }));
  const file = page.locator('.settings input[type=file]');
  await file.setInputFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from(text.slice(0, -30)) });
  await expect(page.locator('.settings p')).toHaveText('This file is not a valid save.');
  expect((await state(page)).levels.fester_griff).toBe(9);
  await file.setInputFiles({ name: 'gut.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect(page.locator('.settings p')).toHaveText('Save loaded.');
  expect(await state(page)).toMatchObject({ money: 77 });
  expect((await state(page)).levels.fester_griff).toBe(2);

  // Bleibt nach dem Neuladen, Escape schliesst
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  await expect(page.locator('.gear')).toHaveText('Settings');
  await page.locator('.gear').click();
  await expect(page.locator('.settings [name=sensitivity]')).toHaveValue('2');
  await expect(page.locator('.settings [name=shake]')).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings')).not.toHaveClass(/open/);
  await page.mouse.click(640, 200);
  await until(page, (s) => s.active);
  await expect(page.locator('.gear')).not.toHaveClass(/\bon\b/);
  expect(errors).toEqual([]);
});

test('Meilenstein: Praemie und Funkspruch, hoechstens acht Sekunden', async ({ page }) => {
  const errors = watch(page);
  await open(page);
  await page.mouse.click(640, 200);
  await until(page, (s) => s.active);
  await page.evaluate(() => { for (const n of window.__spoon.names().filter((x) => /^(rueckwand|seite)/.test(x))) window.__spoon.breakPart(n); });
  const radio = page.locator('[data-id=radio]');
  await expect(radio).toHaveClass(/\bon\b/);
  const from = Date.now();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/phase1/07-funkspruch.png' });
  expect((await state(page)).money).toBeGreaterThan(30);
  expect((await state(page)).active, 'das Spiel laeuft weiter').toBe(true);
  await page.keyboard.press('KeyE');
  await expect(page.locator('.bench')).toHaveClass(/open/);
  await expect(radio, 'auch bei offener Werkbank').not.toHaveClass(/\bon\b/, { timeout: 9000 });
  expect(Date.now() - from).toBeLessThan(8000);
  expect(errors).toEqual([]);
});
