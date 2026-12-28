import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('Einsturz zahlt sofort, die Kette steht im Bild, und Schutt zerspringt unter dem Schlag', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active && s.time > 0.3);
  const start = await state(page), combo = page.locator('.combo');
  expect(await combo.evaluate((e) => getComputedStyle(e).opacity)).toBe('0');

  await page.evaluate(() => { window.__spoon.teleport(-3.5, 0, 9); window.__spoon.look(-0.35, 0.12); for (const n of ['stuetze-vl-1', 'stuetze-vm-1']) window.__spoon.breakPart(n); });
  await until(page, (s) => s.combo.count > 1);
  // Auch in der Einsturzkamera, wo sonst nichts steht
  await expect.poll(() => combo.evaluate((e) => Number(getComputedStyle(e).opacity)), { timeout: 5000 }).toBeGreaterThan(0.9);
  await expect(page.locator('[data-id=factor]')).toContainText('×1,');
  await until(page, (s) => s.combo.gain > 0);
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'artifacts/phase3/11-kette.png' });
  const fallen = await state(page);
  // Ohne einen Handgriff am Schutt ist schon Geld da
  expect(fallen.money).toBeGreaterThan(start.money);
  expect(fallen.ledger.sold).toBeGreaterThan(start.ledger.sold);
  expect(fallen.records.kassenhaus).toBeGreaterThanOrEqual(fallen.combo.count);

  await until(page, (s) => !s.filming && s.combo.left === 0, 40);
  await page.waitForTimeout(3200);
  expect(await combo.evaluate((e) => getComputedStyle(e).opacity)).toBe('0');

  // Vor den naechsten Haufen stellen und mit echter Maus zuschlagen
  await page.evaluate(() => {
    const [x, y, z] = window.__spoon.nearestHeap(), p = window.__spoon.state().pos, d = Math.hypot(p[0] - x, p[2] - z);
    const at = [x + ((p[0] - x) / d) * 1.9, z + ((p[2] - z) / d) * 1.9];
    window.__spoon.selectTool('hammer');
    window.__spoon.teleport(at[0], 0, at[1]);
    window.__spoon.look(Math.atan2(at[0] - x, at[1] - z), Math.atan2(y + 0.15 - 1.6, 1.9));
  });
  await until(page, (s) => s.rubbleAhead, 5);
  await expect(page.locator('[data-id=smash]')).toHaveClass(/on/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'artifacts/phase3/12-schutt-im-blick.png' });
  const before = await state(page);
  await page.mouse.down();
  await until(page, (s) => s.shown.smashes >= 1, 6);
  await page.waitForTimeout(120);
  await page.screenshot({ path: 'artifacts/phase3/13-zerschlagen.png' });
  await page.mouse.up();
  const after = await state(page);
  expect(after.money).toBeGreaterThan(before.money);
  expect(after.total).toBeCloseTo(before.total, 3);
  await expect(page.locator('[data-id=smash]')).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});
