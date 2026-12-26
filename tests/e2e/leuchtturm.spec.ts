import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

test('Hinter dem Brandenburger Tor wartet der Leuchtturm', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=1&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => {
    for (const n of window.__spoon.names()) window.__spoon.breakPart(n);
    window.__spoon.skip(20);
    for (let i = 0; i < 6; i++) { window.__spoon.haul(); window.__spoon.skip(1); }
  });
  await until(page, (s) => s.finished && s.playing);
  await page.waitForTimeout(400);
  while ((await state(page)).playing) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
  await page.evaluate(() => { window.__spoon.teleport(0, 0, 26); window.__spoon.look(Math.PI, 0.08); });
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.building === 'leuchtturm');
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('Eine Kerbe auf der Hafenseite legt den Leuchtturm ins Becken', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?probe=leuchtturm&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  // Ein Bogen der Rampe ist noch nicht der Turm: Die Einsturzkamera bleibt aus
  await page.evaluate(() => { for (const n of window.__spoon.names()) if (n.startsWith('rampe-3')) window.__spoon.breakPart(n); });
  await page.waitForTimeout(3500);
  expect((await state(page)).filming).toBe(false);
  await page.evaluate(() => { window.__spoon.teleport(0, 0, 8); window.__spoon.look(Math.PI, 0.25); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/phase3/leuchtturm-kerbe.png' });
  await page.evaluate(() => { for (const n of window.__spoon.names()) if (/^sockel-(z-1[-.\d]+|ecke-?1-1)-0$/.test(n)) window.__spoon.breakPart(n); });
  await until(page, (s) => s.filming);
  const cut = await page.evaluate(() => performance.now());
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'artifacts/phase3/leuchtturm-sturz.png' });
  await until(page, (s) => !s.filming && s.ledger.standing < s.total * 0.12);
  // Beim Abreissen kurz still, der Knall kommt erst mit dem Aufschlag
  const sound = await page.evaluate((from) => {
    const peak = (a: number, b: number) => Math.max(...window.__levels.filter((x) => x.t > from + a && x.t < from + b).map((x) => x.v));
    // Der Browser meldet das Abreissen mal frueher, mal spaeter: gesucht sind die leisesten 200 ms darum herum
    return { hush: Math.min(...Array.from({ length: 31 }, (_, i) => peak(i * 20 - 200, i * 20))), fall: peak(4000, 7000), hit: peak(8000, 13000) };
  }, cut);
  console.log('Pegel', JSON.stringify(sound));
  expect(sound.hush).toBeLessThan(0.1 * sound.hit);
  expect(sound.fall).toBeLessThan(sound.hit);
  const s = await state(page);
  expect(s.calls).toBeLessThanOrEqual(300);
  expect(s.triangles).toBeLessThanOrEqual(1_500_000);
  expect(s.total).toBeCloseTo(150_000_000, -2);
  expect(errors).toEqual([]);
});
