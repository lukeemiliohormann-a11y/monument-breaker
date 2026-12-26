import { expect, test } from '@playwright/test';
import { state, until, watch } from './helpers';

test('Zwei Pfeiler bringen am Kolosseum einen Streifen zu Fall, angeschlagene Nachbarn folgen', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/?probe=kolosseum&test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active);
  await expect(page.locator('[data-id=radio]')).toContainText('zwei Pfeiler');
  const look = async (name: string, x: number, z: number, yaw: number, pitch: number) => {
    await page.evaluate(([x, z, yaw, pitch]) => { window.__spoon.teleport(x, 0, z); window.__spoon.look(yaw, pitch); }, [x, z, yaw, pitch]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `artifacts/phase3/kolosseum-${name}.png` });
    const s = await state(page);
    expect(s.calls, name).toBeLessThanOrEqual(300);
    expect(s.triangles, name).toBeLessThanOrEqual(1_500_000);
  };
  await look('aussen', 40, 98, 0.5, 0.2);
  await look('arena', 0, 0, 0.6, 0.15);
  await look('umgang', 8, 72, 0.8, 0.1);
  const before = await state(page);
  expect(before.building).toBe('kolosseum');
  await page.evaluate(() => { window.__spoon.teleport(30, 0, 96); window.__spoon.look(0.6, 0.2); for (const n of ['pfeiler-a-19', 'pfeiler-a-20']) window.__spoon.breakPart(n); });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'artifacts/phase3/kolosseum-sturz.png' });
  await until(page, (s) => !s.filming && s.heaps > 20);
  const names = await page.evaluate(() => window.__spoon.names());
  // Der Streifen selbst und mindestens ein Nachbar
  expect([8, 9, 10].filter((j) => !names.some((n) => n === `attika-${2 * j}`)).length).toBeGreaterThan(1);
  await expect.poll(async () => (await state(page)).ledger.sold, { timeout: 20_000 }).toBeGreaterThan(before.ledger.sold);
  const s = await state(page);
  expect(s.ledger.standing).toBeLessThan(s.total * 0.97);
  expect(s.bodies).toBeLessThanOrEqual(250);
  expect(s.calls).toBeLessThanOrEqual(300);
  expect(s.triangles).toBeLessThanOrEqual(1_500_000);
  expect(errors).toEqual([]);
});

test('Hinter dem Kristallpalast wartet das Kolosseum', async ({ page }) => {
  const errors = watch(page);
  // Spielstand mit abgeraeumtem Palast. Ihn im Browser einzureissen dauerte Minuten.
  await page.goto('/?probe=kristallpalast&test=1');
  await page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ `/src/sim/${file}.ts`);
    const { BUILDERS } = await at('Simulation'), { Economy } = await at('Economy'), economy = Object.assign(new Economy(), { building: 3 });
    localStorage.setItem('monument-breaker.save', JSON.stringify({ version: 1, building: 'kristallpalast', seed: 1, time: 1, economy, hp: BUILDERS.kristallpalast().map(() => 0), sold: 5_800_000_000, heaps: [], bag: [], chains: [], player: { pos: [0, 0, 92], yaw: 0, pitch: 0 } }));
  });
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.active && s.finished && s.building === 'kristallpalast');
  const [x, , z] = (await state(page)).gate, side = Math.sign(z);
  await page.evaluate(([gx, gz, s]) => { window.__spoon.teleport(gx, 0, gz - 6 * s); window.__spoon.look(s > 0 ? Math.PI : 0, 0.08); }, [x, z, side]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/phase3/kristallpalast-tor.png' });
  await page.keyboard.down('KeyW');
  await until(page, (s) => s.building === 'kolosseum');
  await page.keyboard.up('KeyW');
  await until(page, (s) => s.active);
  await page.evaluate(() => window.__spoon.grant(1e9, { muldenkipper: 4, bagger: 5 }));
  await until(page, (s) => s.trucks === 2 && s.diggers === 2);
  expect(errors).toEqual([]);
});
