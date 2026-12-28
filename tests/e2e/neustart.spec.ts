import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('Neu anfangen fragt nach, beginnt am Kassenhaus und bleibt nach dem Neuladen', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.evaluate(() => { window.__spoon.grant(500, { fester_griff: 4 }, ['teeloeffel', 'suppenkelle']); window.dispatchEvent(new Event('pagehide')); });
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  expect(await state(page)).toMatchObject({ money: 500, building: 'kassenhaus' });

  await page.locator('.gear').click();
  const button = page.locator('[data-do=restart]');
  await expect(button).toHaveText('Neu anfangen');
  // Der erste Klick fragt nur, Schliessen nimmt die Frage zurueck
  await button.click();
  await expect(button).toHaveText('Ja, alles löschen');
  await page.screenshot({ path: 'artifacts/phase3/14-neu-anfangen.png' });
  await page.locator('[data-do=close]').click();
  expect((await state(page)).money).toBe(500);
  await page.locator('.gear').click();
  await expect(button).toHaveText('Neu anfangen');

  await button.click();
  await button.click();
  await expect(page.locator('.settings')).not.toHaveClass(/open/);
  const fresh = { money: 0, building: 'kassenhaus', tools: ['teeloeffel'], stones: 0, records: {} };
  expect(await state(page)).toMatchObject(fresh);
  expect((await state(page)).levels.fester_griff).toBe(0);
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  expect(await state(page)).toMatchObject(fresh);
  expect(errors).toEqual([]);
});

test('Neu anfangen geht auch von einem spaeten Bauwerk aus', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kolosseum&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.locator('.gear').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-do=save]').click()]);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.locator('.gear').click();
  await page.locator('.settings input[type=file]').setInputFiles(await file.path());
  await expect.poll(async () => (await state(page)).building).toBe('kolosseum');
  await page.locator('[data-do=restart]').click();
  await page.locator('[data-do=restart]').click();
  await page.mouse.click(640, 200);
  await until(page, (s) => s.active && s.time > 0.3);
  expect(await state(page)).toMatchObject({ building: 'kassenhaus', tools: ['teeloeffel'], stones: 0 });
  await page.screenshot({ path: 'artifacts/phase3/15-frisch.png' });
  expect(errors).toEqual([]);
});
