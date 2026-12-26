import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('Radlader mit echten Tasten: einsteigen, laden, an der Rutsche kippen, aussteigen', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => { for (const n of window.__spoon.names()) window.__spoon.breakPart(n); });
  await until(page, (s) => s.standing === 0 && s.bodies === 0 && !s.filming, 60);

  // An der Werkbank gekauft, steht er da
  await page.evaluate(() => window.__spoon.grant(1000));
  await page.keyboard.press('KeyE');
  await page.locator('[data-item=radlader]').click();
  await until(page, (s) => s.levels.radlader === 1);
  await page.keyboard.press('KeyE');
  await until(page, (s) => s.loader !== null);
  await page.evaluate(() => { const [x, , z] = window.__spoon.nearestHeap(); window.__spoon.park(x, z + 7, Math.PI); window.__spoon.teleport(x + 1.7, 0, z + 7); });
  await expect(page.locator('.ride.on')).toContainText('Einsteigen');
  await page.screenshot({ path: 'artifacts/phase3/radlader-1-aussen.png' });
  await page.keyboard.press('KeyR');
  await until(page, (s) => s.driving);
  const start = await state(page);
  expect(Math.cos(start.yaw - start.loader!.yaw), 'der Blick geht nach vorn').toBeLessThan(-0.99);

  await page.keyboard.down('KeyW');
  await until(page, (s) => s.loader!.load > 0, 10);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/phase3/radlader-2-laden.png' });
  await page.keyboard.up('KeyW');
  const loaded = await state(page);
  expect(loaded.ledger.backpack, 'die Ladung geht nicht durch den Rucksack').toBeCloseTo(start.ledger.backpack, 6);
  // Lenken dreht Fahrzeug und Blick gemeinsam
  await page.keyboard.down('KeyS');
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyS');
  await until(page, (s) => Math.abs(s.loader!.speed) < 0.01);
  const turned = await state(page);
  expect(Math.abs(turned.loader!.yaw - loaded.loader!.yaw)).toBeGreaterThan(0.2);
  expect(turned.yaw - loaded.yaw).toBeCloseTo(turned.loader!.yaw - loaded.loader!.yaw, 1);

  const sold = turned.ledger.sold;
  await page.evaluate(() => window.__spoon.park(4.6, 9.5, Math.PI));
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.loader!.lift > 0.5, 10);
  await page.keyboard.up('KeyW');
  await until(page, (s) => s.loader!.load === 0, 10);
  await page.screenshot({ path: 'artifacts/phase3/radlader-3-kippen.png' });
  const done = await state(page);
  expect(done.ledger.sold).toBeGreaterThan(sold + 1);
  expect(done.ledger.standing + done.ledger.falling + done.ledger.heaps + done.ledger.backpack + done.ledger.sold).toBeCloseTo(done.total, 3);

  await page.keyboard.press('KeyR');
  await until(page, (s) => !s.driving);
  const out = await state(page);
  expect(Math.hypot(out.pos[0] - out.loader!.pos[0], out.pos[2] - out.loader!.pos[2])).toBeLessThan(3.6);
  expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
});

test('Blatt Taktiken: Meister kaufen, Synergie oeffnet sich, Maus und Tastatur', async ({ page }) => {
  await page.goto('/?probe=1&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => window.__spoon.grant(2e6, { meister_hammer: 2 }));
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-item=fester_griff]')).toBeVisible();
  await expect(page.locator('[data-item=meister_hammer]')).toBeHidden();
  await page.getByRole('tab', { name: 'Taktiken' }).click();
  await expect(page.locator('[data-item=fester_griff]')).toBeHidden();

  const forge = page.locator('[data-item=schmiedefeuer]');
  await expect(forge).toHaveAttribute('data-status', 'parent');
  await page.locator('[data-item=meister_hammer]').click();
  for (let i = 0; i < 3; i++) await page.locator('[data-item=meister_vorschlaghammer]').click();
  await expect(forge).toHaveAttribute('data-status', 'buyable');
  await forge.click();
  await until(page, (s) => s.levels.schmiedefeuer === 1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/phase3/werkbank-taktiken.png' });

  // Kein Text laeuft aus seiner Karte
  const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tactics .card')].flatMap((c) => [...c.querySelectorAll<HTMLElement>('span')].filter((s) => s.getBoundingClientRect().right > c.getBoundingClientRect().right + 1 || s.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom + 1).map((s) => `${c.dataset.item}: ${s.textContent}`)));
  expect(wide).toEqual([]);
  await page.keyboard.press('KeyQ');
  await expect(page.locator('[data-item=fester_griff]')).toBeVisible();
  await page.keyboard.press('KeyE');
  await expect(page.locator('.bench.open')).toHaveCount(0);
});
