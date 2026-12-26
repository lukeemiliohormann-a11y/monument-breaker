import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

const go = (page: import('@playwright/test').Page, at: number[], tool: string) => page.evaluate(([x, z, yaw, pitch, t]) => {
  window.__spoon.teleport(x as number, 0, z as number);
  window.__spoon.look(yaw as number, pitch as number);
  window.__spoon.selectTool(t as string);
}, [...at, tool]);

test('Dynamit und Panzerfaust sprengen mit echter Maus', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);

  // Taste 6 waehlt Dynamit, Halten klebt alle Ladungen, Rechtsklick zuendet
  await go(page, [0, 3.6, 0, 0], 'teeloeffel');
  await page.keyboard.press('Digit6');
  await until(page, (s) => s.tool === 'dynamit');
  await page.mouse.down();
  await until(page, (s) => s.charges === 3);
  await page.mouse.up();
  await expect(page.locator('.hint.on')).toContainText('zündet');
  const whole = (await state(page)).ledger.standing;
  await go(page, [0, 9, 0, 0.1], 'dynamit');
  await page.mouse.click(640, 360, { button: 'right' });
  await until(page, (s) => s.charges === 0);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/phase3/geraete-1-dynamit.png' });
  const torn = await state(page);
  expect(torn.ledger.standing).toBeLessThan(whole);
  expect(torn.ledger.standing + torn.ledger.falling + torn.ledger.heaps + torn.ledger.backpack + torn.ledger.sold).toBeCloseTo(torn.total, 3);

  await go(page, [0, 12, 0, 0.12], 'panzerfaust');
  await page.waitForTimeout(400);
  await page.mouse.down();
  await until(page, (s) => s.rockets > 0);
  await page.mouse.up();
  await until(page, (s) => s.rockets === 0);
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'artifacts/phase3/geraete-2-panzerfaust.png' });
  expect((await state(page)).ledger.standing).toBeLessThan(torn.ledger.standing);

  expect(errors.filter((e) => !e.includes('404'))).toEqual([]);
});

test('Raeumroboter, Foerderband und Schuttsauger verdienen ohne Laufwege', async ({ page }) => {
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await go(page, [-6, 9, 0, 0], 'teeloeffel');
  await page.evaluate(() => { for (const n of window.__spoon.names()) window.__spoon.breakPart(n); });
  await until(page, (s) => s.standing === 0 && s.bodies === 0 && !s.filming, 60);
  const idle = await state(page);
  await page.waitForTimeout(1500);
  expect((await state(page)).ledger.sold, 'ohne Geraet bleibt alles liegen').toBeCloseTo(idle.ledger.sold, 6);

  await page.evaluate(() => window.__spoon.grant(0, { raeumroboter: 4, foerderband: 2 }));
  await until(page, (s) => s.robots.length === 4 && s.belts > 0);
  await page.waitForTimeout(4000);
  const cleared = await state(page);
  expect(cleared.ledger.sold).toBeGreaterThan(idle.ledger.sold + 20);
  expect(cleared.ledger.backpack).toBeCloseTo(idle.ledger.backpack, 6);
  await go(page, [1.4, 6.6, -0.8, -0.35], 'teeloeffel');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/phase3/geraete-3-roboter.png' });

  await page.evaluate(() => window.__spoon.grant(0, { raeumroboter: 0, foerderband: 0 }));
  const [x, , z] = await page.evaluate(() => window.__spoon.nearestHeap());
  await go(page, [x, z + 3, 0, -0.45], 'schuttsauger');
  const before = (await state(page)).ledger.sold;
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/phase3/geraete-4-sauger.png' });
  await page.mouse.up();
  expect((await state(page)).ledger.sold).toBeGreaterThan(before + 5);
});

test('der Presslufthammer rattert am Tor, solange die Taste unten ist', async ({ page }) => {
  await page.goto('/?probe=1&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await go(page, [-3.8, 6, 0, 0], 'presslufthammer');
  await page.waitForTimeout(300);
  const hits = (await state(page)).shown.hits;
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'artifacts/phase3/geraete-5-presslufthammer.png' });
  await page.mouse.up();
  expect((await state(page)).shown.hits - hits, 'Schlaege in einer Sekunde').toBeGreaterThan(4);
});

test('Maschinen sind zu hoeren und schweigen vor dem Aufprall', async ({ page }) => {
  await tapAudio(page);
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.waitForTimeout(3000);
  const loud = async (ms: number) => {
    const from = await page.evaluate(() => performance.now());
    await page.waitForTimeout(ms);
    return page.evaluate((t) => { const l = window.__levels.filter((x) => x.t > t).map((x) => x.v).sort((a, b) => a - b); return l[Math.floor(l.length / 2)]; }, from);
  };
  await go(page, [-6, 9, 0, 0.3], 'schuttsauger');
  await page.waitForTimeout(500);
  const idle = await loud(1000);
  await page.mouse.down();
  await page.waitForTimeout(400);
  const vacuum = await loud(1000);
  await page.mouse.up();
  await page.waitForTimeout(800);

  // Schutt an der Rueckwand gibt den Robotern Arbeit, die Stuetzen stehen noch
  await page.evaluate(() => {
    window.__spoon.breakPart('seite-l-1-0');
    window.__spoon.breakPart('seite-l-1-2');
    window.__spoon.grant(0, { raeumroboter: 6, foerderband: 5 });
  });
  await go(page, [4.5, 7.5, 0.6, -0.2], 'teeloeffel');
  await page.waitForTimeout(3000);
  const machines = await loud(1000);
  console.log('Pegel ruhig', idle.toFixed(4), 'Sauger', vacuum.toFixed(4), 'Roboter und Baender', machines.toFixed(4));
  expect(vacuum).toBeGreaterThan(1.5 * idle);
  expect(machines).toBeGreaterThan(1.2 * idle);

  await page.evaluate(() => { for (const n of ['stuetze-vl-1', 'stuetze-vm-1']) window.__spoon.breakPart(n); });
  await until(page, (s) => s.filming);
  const cut = await page.evaluate(() => performance.now());
  await page.waitForTimeout(2000);
  const sound = await page.evaluate((from) => {
    const mean = (a: number, b: number) => { const l = window.__levels.filter((x) => x.t > from + a && x.t < from + b); return l.reduce((s, x) => s + x.v, 0) / l.length; };
    return { hush: mean(120, 330), after: mean(800, 1900) };
  }, cut);
  console.log('Stille mit Maschinen', (sound.hush / sound.after).toFixed(3));
  expect(sound.hush).toBeLessThan(0.15 * sound.after);
});
