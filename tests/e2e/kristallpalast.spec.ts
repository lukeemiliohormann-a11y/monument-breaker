import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

test('Zwei Stuetzen bringen im Kristallpalast ein Joch zu Fall, Muldenkipper holen den Schutt', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?probe=kristallpalast&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await expect(page.locator('[data-id=radio]')).toContainText('Glas singt');
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/phase3/kristallpalast.png' });
  const before = await state(page);
  expect(before.building).toBe('kristallpalast');
  expect(before.total).toBeCloseTo(5_800_000_000, -4);

  // Eine Scheibe zerspringt hoerbar
  const cut = await page.evaluate(() => { window.__spoon.breakPart('dachglas-14-2'); return performance.now(); });
  await page.waitForTimeout(900);
  const loud = await page.evaluate((from) => Math.max(...window.__levels.filter((x) => x.t > from && x.t < from + 900).map((x) => x.v)), cut);
  expect(loud).toBeGreaterThan(0.01);

  await page.evaluate(() => { window.__spoon.teleport(-42, 0, 5); window.__spoon.look(-1.9, 0.15); });
  await page.evaluate(() => { for (const n of ['saeule-innen-l-4-0', 'saeule-aussen-l-4-0']) window.__spoon.breakPart(n); });
  await until(page, (s) => s.filming);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/phase3/kristallpalast-joch.png' });
  await until(page, (s) => !s.filming && s.heaps > 20);
  const fallen = await state(page);
  expect(fallen.ledger.standing).toBeLessThan(fallen.total * 0.95);
  // Die Kipper verkaufen von allein
  await until(page, (s) => s.ledger.sold > 0);
  await page.waitForTimeout(1500);
  const s = await state(page);
  expect(s.ledger.sold).toBeGreaterThan(fallen.ledger.sold);
  expect(s.ledger.backpack).toBe(0);
  expect(s.calls).toBeLessThanOrEqual(300);
  expect(s.triangles).toBeLessThanOrEqual(1_500_000);
  expect(errors).toEqual([]);
});

test('Auf keinem Blatt der Werkbank laeuft Text aus seiner Karte', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kristallpalast&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => window.__spoon.grant(1e13));
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(450);
  for (const sheet of ['Ausbau', 'Baustelle', 'Taktiken']) {
    await expect(page.getByRole('tab', { name: sheet, exact: true })).toHaveAttribute('aria-selected', 'true');
    const wide = await page.evaluate(() => {
      const plan = document.querySelector('.sheet')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.card')].filter((c) => getComputedStyle(c).visibility === 'visible').flatMap((c) => {
        const a = c.getBoundingClientRect(), out = [...c.querySelectorAll<HTMLElement>('span, b, small')].filter((s) => { const r = s.getBoundingClientRect(); return r.right > a.right + 1 || r.bottom > a.bottom + 1; }).map((s) => `${c.dataset.item}: ${s.textContent}`);
        return a.right > plan.right || a.bottom > Math.min(plan.bottom, innerHeight) ? [...out, `${c.dataset.item} ragt aus dem Plan`] : out;
      });
    });
    expect(wide, sheet).toEqual([]);
    if (sheet === 'Baustelle') {
      await page.locator('[data-item=hydraulik]').click();
      await until(page, (s) => s.levels.hydraulik === 1);
      await page.screenshot({ path: 'artifacts/phase3/werkbank-baustelle.png' });
    }
    await page.keyboard.press('KeyQ');
  }
  expect(errors).toEqual([]);
});

test('Hinter dem Leuchtturm wartet der Kristallpalast, mit Glasklang und Muldenkippern', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?probe=leuchtturm&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await page.evaluate(() => {
    for (const n of window.__spoon.names()) window.__spoon.breakPart(n);
    window.__spoon.skip(20);
    for (let i = 0; i < 8; i++) { window.__spoon.haul(); window.__spoon.skip(1); }
  });
  await until(page, (s) => s.finished && s.playing);
  await page.waitForTimeout(400);
  while ((await state(page)).playing) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
  // Das Tor kann auf jeder Seite stehen: sechs Meter davor, Blick nach aussen
  const [x, , z] = (await state(page)).gate, side = Math.sign(z);
  await page.evaluate(([gx, gz, s]) => { window.__spoon.teleport(gx, 0, gz - 6 * s); window.__spoon.look(s > 0 ? Math.PI : 0, 0.08); }, [x, z, side]);
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.building === 'kristallpalast');
  await page.keyboard.up('KeyW');
  await until(page, (s) => s.active && s.total > 5e9);
  await page.evaluate(() => window.__spoon.grant(1e9, { muldenkipper: 4 }));
  await until(page, (s) => s.trucks === 2);
  await page.waitForTimeout(2500);
  const cut = await page.evaluate(() => { window.__spoon.breakPart('dachglas-14-2'); return performance.now(); });
  await page.waitForTimeout(900);
  const [before, after] = await page.evaluate((t) => {
    const top = (a: number, b: number) => Math.max(...window.__levels.filter((x) => x.t > a && x.t < b).map((x) => x.v));
    return [top(t - 500, t), top(t, t + 900)];
  }, cut);
  expect(after).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('Das neue Aussehen des Palasts laeuft in der Vorschau fehlerfrei durch einen Einsturz', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kristall&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  const look = async (name: string, x: number, z: number, yaw: number, pitch: number) => {
    await page.evaluate(([x, z, yaw, pitch]) => { window.__spoon.teleport(x, 0, z); window.__spoon.look(yaw, pitch); }, [x, z, yaw, pitch]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `artifacts/phase3/kristall-${name}.png` });
    const s = await state(page);
    expect(s.calls, name).toBeLessThanOrEqual(300);
    expect(s.triangles, name).toBeLessThanOrEqual(1_500_000);
  };
  await look('aussen', -45, 88, -0.7, 0.18);
  await look('schiff', 0, 58, 0, 0.3);
  await look('brunnen', 4, 14, 0.2, 0.2);
  await look('fluegel', 40, 60, -1.3, 0.12);
  await page.evaluate(() => { window.__spoon.teleport(-42, 0, 5); window.__spoon.look(-1.9, 0.15); });
  await page.evaluate(() => { window.__spoon.breakPart('dachglas-14-2'); for (const n of ['saeule-innen-l-4-0', 'saeule-aussen-l-4-0']) window.__spoon.breakPart(n); });
  await until(page, (s) => s.filming);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/phase3/kristall-sturz.png' });
  await until(page, (s) => !s.filming && s.heaps > 20);
  await look('schutt', -22, -30, -1.3, -0.12);
  expect(errors).toEqual([]);
});
