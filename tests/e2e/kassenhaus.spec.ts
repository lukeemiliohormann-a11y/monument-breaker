import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

test('Vorschau des Kassenhauses laeuft fehlerfrei, wird im Einsturz still und laesst den Spielstand in Ruhe', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.time > 0.5);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const saves = () => page.evaluate(() => JSON.stringify([localStorage.getItem('monument-breaker.save'), localStorage.getItem('monument-breaker.backup')]));
  await page.goto('/?probe=kassenhaus&test=1');
  await page.waitForFunction(() => window.__spoon);
  const before = await saves();
  expect(before).toContain('kassenhaus');
  expect((await state(page)).building).toBe('kassenhaus');

  await page.mouse.click(640, 360);
  const look = async (name: string, x: number, z: number, yaw: number, pitch: number) => {
    await page.evaluate(([x, z, yaw, pitch]) => { window.__spoon.teleport(x, 0, z); window.__spoon.look(yaw, pitch); }, [x, z, yaw, pitch]);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `artifacts/phase3/${name}.png` });
  };
  const within = async () => {
    const s = await state(page);
    expect(s.calls).toBeLessThanOrEqual(300);
    expect(s.triangles).toBeLessThanOrEqual(1_500_000);
    expect(s.bodies).toBeLessThanOrEqual(250);
  };
  await look('01-heil', -5.2, 8.6, -0.55, 0.12);
  await page.evaluate(() => { for (const [name, share] of [['seite-l-1-0', 0.1], ['seite-l-2-1', 0.25], ['seite-l-3-0', 0.4], ['seite-l-1-2', 0.5], ['stuetze-vl-1', 0.35]] as const) window.__spoon.hurt(name, share); });
  await look('02-putz-und-risse', -5.6, 1.2, -1.45, 0.02);
  await look('03-park', 4, -4.5, 2.4, 0.05);
  await within();

  await page.evaluate(() => { window.__spoon.teleport(-3.5, 0, 9); window.__spoon.look(-0.35, 0.12); for (const n of ['stuetze-vl-1', 'stuetze-vm-1']) window.__spoon.breakPart(n); });
  await until(page, (s) => s.filming);
  const cut = await page.evaluate(() => performance.now());
  await page.waitForTimeout(2000);
  const sound = await page.evaluate((from) => {
    const mean = (a: number, b: number) => { const l = window.__levels.filter((x) => x.t > from + a && x.t < from + b); return l.reduce((s, x) => s + x.v, 0) / l.length; };
    return { hush: mean(120, 330), after: mean(800, 1900) };
  }, cut);
  console.log('Stille', (sound.hush / sound.after).toFixed(3));
  expect(sound.hush).toBeLessThan(0.15 * sound.after);
  await page.screenshot({ path: 'artifacts/phase3/04-einsturz.png' });
  await within();
  await until(page, (s) => !s.filming);
  await page.waitForTimeout(5000);
  await look('05-schutt', -2.2, 5.5, -0.4, -0.25);
  await within();

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await saves()).toBe(before);
  expect(errors).toEqual([]);
});
