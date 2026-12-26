import { expect, test } from '@playwright/test';
import { state, watch } from './helpers';

/** Chrome sperrt die Maus nach Esc gut eine Sekunde lang nicht wieder */
const refuse = (times: number) => {
  const real = HTMLCanvasElement.prototype.requestPointerLock;
  let left = times;
  HTMLCanvasElement.prototype.requestPointerLock = function (this: HTMLCanvasElement, ...a: []) {
    return left-- > 0 ? Promise.reject(new DOMException('The user has exited the lock before this request was completed.', 'SecurityError')) : real.apply(this, a);
  } as typeof real;
};

test('lehnt der Browser die Maussperre erst ab, holt das Spiel sie ohne weiteren Klick nach', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript(refuse, 3);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS', undefined, { timeout: 4000 });
  expect((await state(page)).active).toBe(true);
  expect(errors).toEqual([]);
});

test('ohne Maussperre dreht sich die Sicht am Fensterrand weiter, bis ganz herum und ganz nach unten', async ({ page }) => {
  await page.addInitScript(refuse, 1e9);
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__spoon);
  await page.mouse.click(640, 360);
  await page.mouse.move(640, 4, { steps: 6 });
  await page.waitForTimeout(600);
  const pitch = () => page.evaluate(() => window.__spoon.state().pitch), up = await pitch();
  expect(up).toBeGreaterThan(0.8);
  await page.mouse.move(640, 716, { steps: 12 });
  await expect.poll(pitch, { timeout: 5000 }).toBeLessThan(-1.4);
  await page.mouse.move(1276, 360, { steps: 12 });
  const from = (await state(page)).yaw;
  await expect.poll(async () => from - (await state(page)).yaw, { timeout: 9000 }).toBeGreaterThan(Math.PI * 2);
  await page.mouse.move(640, 360, { steps: 12 });
  const still = (await state(page)).yaw;
  await page.waitForTimeout(400);
  expect((await state(page)).yaw).toBeCloseTo(still, 3);
});
