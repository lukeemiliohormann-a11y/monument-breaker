import { expect, test } from '@playwright/test';
import { state, tapAudio, until, watch } from './helpers';

test('Vorschau des neuen Aussehens laeuft fehlerfrei und laesst den Spielstand in Ruhe', async ({ page }) => {
  const errors = watch(page);
  await tapAudio(page);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await until(page, (s) => s.time > 0.5);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const saves = () => page.evaluate(() => JSON.stringify([localStorage.getItem('monument-breaker.save'), localStorage.getItem('monument-breaker.backup')]));
  await page.goto('/?probe=1&test=1');
  await page.waitForFunction(() => window.__spoon);
  const before = await saves();
  expect(before).toContain('kassenhaus');
  expect((await state(page)).building).toBe('brandenburger_tor');

  await page.mouse.click(640, 360);
  // Mit einer Hoehe schwebt die Figur, bis das Bild gemacht ist
  const look = async (name: string, x: number, z: number, yaw: number, pitch: number, y = 0) => {
    await page.evaluate(([x, y, z, yaw, pitch]) => {
      const w = window as unknown as { hold?: number }, go = () => window.__spoon.teleport(x, y, z);
      clearInterval(w.hold); go(); window.__spoon.look(yaw, pitch);
      if (y > 0) w.hold = window.setInterval(go, 4);
    }, [x, y, z, yaw, pitch]);
    await page.waitForTimeout(450);
    await page.screenshot({ path: `artifacts/phase2/${name}.png` });
  };
  await look('01-platz', -22, 25, -0.75, 0.16);
  await look('02-heil-und-rissig', -6.4, 11.5, 0, 0.32);
  await look('03-nah', -8.6, 6.3, 0.35, 0);
  await look('04-risse', -4.6, 7.4, -0.35, 0.1);
  await look('07-gebaelk', -6.2, 9.6, 0.55, 0.12, 11.2);
  await look('08-quadriga', 2.6, 6.6, 0.62, 0.05, 20.4);
  await look('09-basis', -8.2, 7.2, 0.45, -0.3);
  await look('10-haeuser', 6, 8, 1.75, 0.12);
  await look('11-linden', 0, 12, 3.14, 0.12);
  await look('12-tiergarten', 0, -8, 0, 0.08);
  await look('13-von-oben', -20, 44, -0.45, -0.35, 32);
  await look('05-schutt', 9, 14, -0.65, 0.02);
  await page.evaluate(() => { window.__spoon.teleport(9, 0, 17); window.__spoon.look(0.35, 0.25); for (const i of [3, 4]) window.__spoon.breakPart(`saeule-v${i}-0`); });
  await until(page, (s) => s.filming);
  const cut = await page.evaluate(() => performance.now());
  await page.waitForTimeout(2000);
  // Auch wenn gerade Saeulen aufschlagen: Loest sich das Dach, ist es kurz fast still
  const sound = await page.evaluate((from) => {
    const mean = (a: number, b: number) => { const l = window.__levels.filter((x) => x.t > from + a && x.t < from + b); return l.reduce((s, x) => s + x.v, 0) / l.length; };
    return { hush: mean(120, 330), after: mean(800, 1900) };
  }, cut);
  expect(sound.hush).toBeLessThan(0.15 * sound.after);
  await page.screenshot({ path: 'artifacts/phase2/06-einsturz.png' });
  const s = await state(page);
  expect(s.calls).toBeLessThanOrEqual(300);
  expect(s.triangles).toBeLessThanOrEqual(1_500_000);
  expect(s.bodies).toBeLessThanOrEqual(250);
  await until(page, (now) => !now.filming);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/phase2/14-in-der-staubwand.png' });
  const inside = await state(page);
  expect(inside.calls).toBeLessThanOrEqual(300);
  expect(inside.triangles).toBeLessThanOrEqual(1_500_000);
  await page.waitForTimeout(7000);
  await page.screenshot({ path: 'artifacts/phase2/15-nach-dem-sturz.png' });

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await saves()).toBe(before);
  expect(errors).toEqual([]);
});
