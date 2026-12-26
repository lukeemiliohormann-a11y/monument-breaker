import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('Zeitraffer, Loeffelstein, Parktor, Brandenburger Tor und sein Einsturz', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await until(page, (s) => s.shots === 1);
  // Vorspulen: Haus weg, Schutt verkauft
  await page.evaluate(() => {
    for (const n of window.__spoon.names()) window.__spoon.breakPart(n);
    window.__spoon.skip(14);
    for (let i = 0; i < 4; i++) { window.__spoon.haul(); window.__spoon.skip(1); }
  });
  await until(page, (s) => s.finished && s.playing);
  expect((await state(page)).stones).toBe(1);
  await expect(page.locator('.lapse img')).toHaveCount(2);
  // Schon das allererste Bild zeigt den Himmel, nicht Schwarz
  const black = await page.locator('.lapse img').first().evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 80, height: 45 }), g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, 80, 45);
    const { data } = g.getImageData(0, 0, 80, 12);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 20) n++;
    return n / (80 * 12);
  });
  expect(black).toBeLessThan(0.05);
  const from = Date.now();
  await expect(page.locator('.lapse')).toHaveClass(/ended/, { timeout: 15_000 });
  expect(Date.now() - from).toBeGreaterThan(8_000);
  expect(Date.now() - from).toBeLessThan(11_500);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/phase1/00-loeffelstein.png' });
  await until(page, (s) => !s.playing);
  await expect(page.locator('[data-id=open]')).toHaveClass(/\bon\b/);

  // Zu Fuss durch das offene Parktor
  await page.evaluate(() => { window.__spoon.teleport(0, 0, -12); window.__spoon.look(0, 0.08); });
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.building === 'brandenburger_tor');
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(2200);
  const there = await state(page);
  expect(there.total).toBeCloseTo(430000, 0);
  expect(there.money).toBeGreaterThan(5000);
  await page.evaluate(() => { window.__spoon.teleport(-13, 0, 25); window.__spoon.look(-0.42, 0.24); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/phase1/05-brandenburger-tor.png' });

  let calls = 0, triangles = 0, bodies = 0, fps = 99;
  await page.evaluate(() => { for (const i of [1, 2, 3]) window.__spoon.breakPart(`saeule-v${i}-0`); });
  for (let i = 0; i < 60; i++) {
    const s = await state(page);
    calls = Math.max(calls, s.calls); triangles = Math.max(triangles, s.triangles); bodies = Math.max(bodies, s.bodies); fps = Math.min(fps, s.fps);
    if (i === 23) await page.screenshot({ path: 'artifacts/phase1/03b-tor-einsturz.png' });
    await page.waitForTimeout(150);
  }
  const s = await state(page);
  console.log(`Tor: max ${calls} Draw Calls, ${triangles} Dreiecke, ${bodies} Koerper, min ${fps.toFixed(0)} FPS (geglaettet), Schritt ${s.stepMs.toFixed(2)} ms, max ${s.stepMax.toFixed(1)} ms`);
  expect(calls).toBeLessThanOrEqual(300);
  expect(triangles).toBeLessThanOrEqual(1_500_000);
  expect(bodies).toBeLessThanOrEqual(250);
  expect(s.total).toBeCloseTo(430000, 0);

  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  const after = await state(page);
  expect(after.building).toBe('brandenburger_tor');
  expect(after.stones).toBe(1);
  expect(after.total).toBeCloseTo(430000, 0);
  expect(errors).toEqual([]);
});

test('Neuladen mitten im Zeitraffer sperrt niemanden vom Tor aus', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => {
    for (const n of window.__spoon.names()) window.__spoon.breakPart(n);
    window.__spoon.skip(14);
    for (let i = 0; i < 4; i++) { window.__spoon.haul(); window.__spoon.skip(1); }
  });
  await until(page, (s) => s.finished && s.playing);
  await page.reload();
  await page.waitForFunction(() => window.__spoon);
  expect(await state(page)).toMatchObject({ building: 'kassenhaus', finished: true, stones: 1 });
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await expect(page.locator('[data-id=open]')).toHaveClass(/\bon\b/);
  await page.evaluate(() => { window.__spoon.teleport(0, 0, -12); window.__spoon.look(0, 0.08); });
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.building === 'brandenburger_tor');
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});
