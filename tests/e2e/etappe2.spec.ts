import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('erster Kauf ueber echte Eingaben, Neuladen und Sicherungskopie', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.pos[2] < 3.9);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await until(page, (s) => s.pos[0] > -0.2);
  await page.keyboard.up('KeyD');
  await page.mouse.down();
  await until(page, (s) => s.ledger.backpack > 13);
  await page.mouse.up();
  await page.keyboard.down('KeyD');
  await until(page, (s) => s.money >= 12);
  await page.keyboard.up('KeyD');
  await expect(page.locator('[data-id=nudge]')).toHaveClass(/\bon\b/);

  await page.keyboard.press('KeyE');
  await expect(page.locator('.bench')).toHaveClass(/open/);
  await page.waitForTimeout(450);
  await expect(page.locator('.bench .card')).toHaveCount(51);
  await page.locator('[data-item=fester_griff]').click();
  const bought = await state(page);
  expect(bought.levels.fester_griff).toBe(1);
  expect(bought.time, 'erster Kauf').toBeLessThan(30);
  await expect(page.locator('[data-item=fester_griff] .count')).toHaveText('1/10');
  await expect(page.locator('[data-item=schnelles_handgelenk]')).toHaveClass(/joined/);

  // Tab schliesst und verschiebt den Fokus nicht in die Browserleiste
  await page.keyboard.press('Tab');
  await expect(page.locator('.bench')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => [document.hasFocus(), document.activeElement?.tagName])).toEqual([true, 'BODY']);
  expect((await state(page)).active).toBe(true);

  // Halten kauft mehrere Stufen
  await page.evaluate(() => window.__spoon.grant(500));
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(450);
  await page.locator('[data-item=groesserer_rucksack]').hover();
  await page.mouse.down();
  await until(page, (s) => s.levels.groesserer_rucksack >= 3);
  await page.mouse.up();
  const levels = (await state(page)).levels.groesserer_rucksack;
  await page.waitForTimeout(500);
  expect((await state(page)).levels.groesserer_rucksack).toBe(levels);
  await page.screenshot({ path: 'artifacts/phase1/04-workbench.png' });
  await page.keyboard.press('Escape');

  const before = await state(page);
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  const after = await state(page);
  expect(after.levels).toEqual(before.levels);
  expect(after.money).toBeCloseTo(before.money, 0);
  expect(after.total).toBeCloseTo(6100, 1);
  expect(after.ledger.standing).toBeCloseTo(before.ledger.standing, 1);

  await page.goto('about:blank');
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  // Beschaedigter Hauptstand: Das Verlassen der Seite darf ihn nicht vorher ueberschreiben
  await page.addInitScript(() => localStorage.setItem('monument-breaker.save', '{"version":1,"kaputt'));
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  expect((await state(page)).levels).toEqual(before.levels);
  expect(errors).toEqual([]);
});

test('Lehrling, Rutsche, Statikblick und alle Werkzeuge laufen ohne Fehler', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => {
    window.__spoon.grant(0, { statikblick: 2, erster_lehrling: 2, schuttrutsche: 1, blick_fuer_risse: 8, volltreffer: 3, kettenreaktion: 2 }, ['teeloeffel', 'suppenkelle', 'hammer', 'vorschlaghammer']);
  });
  // Jedes Werkzeug bekommt einen eigenen Pfeiler, sonst kann das Ziel schon zerbrochen sein
  for (const [key, tool, x, yaw] of [['Digit2', 'suppenkelle', 2.2, -0.1], ['Digit3', 'hammer', -2.2, 0.1], ['Digit4', 'vorschlaghammer', 0, 0]] as const) {
    await page.evaluate(([px, a]) => { window.__spoon.teleport(px, 0, 3.7); window.__spoon.look(a, 0.02); }, [x, yaw]);
    await page.keyboard.press(key);
    const hits = (await state(page)).shown.hits;
    await page.mouse.down();
    await page.waitForFunction((n) => window.__spoon.state().shown.hits > n, hits);
    await page.mouse.up();
    expect((await state(page)).tool).toBe(tool);
    await page.waitForTimeout(700);
  }
  await page.mouse.wheel(0, 100);
  await until(page, (s) => s.tool === 'teeloeffel');
  const s = await state(page);
  expect(s.total).toBeCloseTo(6100, 1);
  expect(s.calls).toBeLessThanOrEqual(300);
  expect(errors).toEqual([]);
});

test('schnell geschlossene und wieder geoeffnete Werkbank behaelt den Mauszeiger', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await page.evaluate(() => window.__spoon.grant(500, { fester_griff: 1 }));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => document.pointerLockElement === null);
  // Beide Tasten im selben Zug: Beim Oeffnen ist die Maussperre vom Schliessen noch unterwegs
  await page.evaluate(() => { for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })); });
  await expect(page.locator('.bench')).toHaveClass(/open/);
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.locator('[data-item=groesserer_rucksack]').click({ timeout: 3000 });
  expect((await state(page)).levels.groesserer_rucksack).toBe(1);
});
