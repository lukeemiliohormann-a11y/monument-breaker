import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

test('Schlagen, Sammeln, Verkaufen mit echten Eingaben, dann der Einsturz', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/phase1/01-start-kassenhaus.png' });

  await page.mouse.move(640, 360);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  const yaw = (await state(page)).yaw;
  await page.mouse.move(700, 360, { steps: 6 });
  await until(page, (s) => s.yaw < -0.08);
  await page.mouse.move(640, 360, { steps: 6 });
  await page.waitForTimeout(100);
  expect(Math.abs((await state(page)).yaw - yaw)).toBeLessThan(0.01);

  await page.keyboard.down('KeyW');
  await until(page, (s) => s.pos[2] < 3.9);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await until(page, (s) => s.pos[0] > -0.2);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(250);

  const before = await state(page);
  await page.mouse.down();
  await until(page, (s) => s.shown.hits > 0);
  await page.waitForTimeout(400);
  const delay = await page.evaluate(() => {
    const press = window.__press;
    const quiet = Math.max(...window.__levels.filter((l) => l.t > press - 150 && l.t < press).map((l) => l.v));
    return { picture: window.__spoon.state().shown.first - press, sound: window.__levels.find((l) => l.t > press && l.v > quiet * 2 + 0.01)!.t - press };
  });
  expect(before.shown.hits).toBe(0);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: 'artifacts/phase1/02-impact-feedback.png' });
  await until(page, (s) => s.ledger.backpack > 13);
  await page.mouse.up();
  await page.keyboard.down('KeyD');
  await until(page, (s) => s.money >= 12);
  await page.keyboard.up('KeyD');
  const sold = await state(page);
  expect(sold.time, 'Geld fuer den ersten Kauf').toBeLessThan(30);

  await page.evaluate(() => { window.__spoon.teleport(-3.5, 0, 6.5); window.__spoon.look(-0.5, 0.05); window.__spoon.breakPart('stuetze-vl-0'); });
  await page.waitForTimeout(900);
  await page.evaluate(() => { window.__spoon.breakPart('stuetze-vm-0'); });
  await until(page, (s) => s.filming);
  const cut = await page.evaluate(() => performance.now());
  let calls = 0, triangles = 0, bodies = 0, fps = 999, shots = 0;
  while (Date.now() && (await state(page)).filming) {
    const s = await state(page);
    calls = Math.max(calls, s.calls); triangles = Math.max(triangles, s.triangles); bodies = Math.max(bodies, s.bodies); fps = Math.min(fps, s.fps);
    if (shots++ === 14) await page.screenshot({ path: 'artifacts/phase1/03-collapse.png' });
    if (shots === 36) await page.screenshot({ path: 'artifacts/phase1/03b-aufprall.png' });
    await page.waitForTimeout(80);
  }
  const sound = await page.evaluate((from) => {
    const l = window.__levels.filter((x) => x.t > from - 700 && x.t < from + 6000);
    return { creak: Math.max(...l.filter((x) => x.t < from).map((x) => x.v)), hush: Math.min(...l.filter((x) => x.t > from && x.t < from + 900).map((x) => x.v)), boom: Math.max(...l.filter((x) => x.t > from + 500).map((x) => x.v)) };
  }, cut);
  await page.waitForTimeout(2500);
  const end = await state(page);
  console.log(JSON.stringify({ tonNachKlickMs: delay.sound, bildNachKlickMs: delay.picture, geldNachS: sold.time, calls, triangles, bodies, fps, stepMs: end.stepMs, stepMax: end.stepMax, sound }));
  expect(delay.sound).toBeLessThan(100);
  expect(delay.picture).toBeLessThan(84); // plus ein Bild bis zur Anzeige
  expect(sound.hush).toBeLessThan(sound.creak * 0.12);
  expect(sound.boom).toBeGreaterThan(sound.creak * 2);
  expect(calls).toBeLessThanOrEqual(300);
  expect(triangles).toBeLessThanOrEqual(1_500_000);
  expect(bodies).toBeLessThanOrEqual(250);
  expect(end.total).toBeCloseTo(6100, 1);
  expect(errors).toEqual([]);
});

test('F3 zeigt Leistungswerte; die letzten 2 % fliegen herbei und am Ende steht das Banner', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.keyboard.press('F3');
  await expect(page.locator('[data-id=stats]')).toContainText(/FPS \d+\s+Draw Calls \d+\s+Dreiecke [\d.]+\s+Körper \d+/);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => { for (const n of window.__spoon.names()) window.__spoon.breakPart(n); window.__spoon.skip(15); });
  // Haufen fuer Haufen einsammeln und verkaufen, vorgespult
  const left = await page.evaluate(() => {
    const at = window.__spoon;
    at.grant(0, { groesserer_rucksack: 10, werkstatt_niveau: 40 });
    for (let i = 0; i < 400 && at.state().ledger.heaps > 6100 * 0.02; i++) {
      const h = at.nearestHeap();
      at.teleport(h[0], 0, h[2]); at.skip(1.2);
      if (at.state().ledger.backpack > 60) { at.teleport(3.2, 0, 5.6); at.skip(1); }
    }
    at.teleport(3.2, 0, 5.6);
    return at.state().ledger.heaps;
  });
  expect(left).toBeLessThanOrEqual(6100 * 0.02);
  await expect(page.locator('[data-id=done]')).toHaveClass(/\bon\b/, { timeout: 30_000 });
  expect((await state(page)).ledger.sold).toBeCloseTo(6100, 1);
  await until(page, (s) => !s.filming);
  await expect(page.locator('[data-id=done]')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: 'artifacts/phase1/00-fertig.png' });
});
