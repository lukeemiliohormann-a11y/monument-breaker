import { createRng } from '../sim/rng';
import type { Site } from '../world/site';
import type { Planted } from './cityPlan';

/** Halbe Tiefe der Laengsfluegel samt Abstand zu den Baeumen */
const WING = 72;

/** Alte Baeume im Hyde Park: vor und hinter dem Palast und in den Buchten neben dem Querschiff, nie in den Fluegeln */
export function plantHyde(site: Site): Planted[] {
  const r = createRng(1851), list: Planted[] = [], [hx, hz] = site.half, { from, to } = site.wings!;
  for (let tries = 0; tries < 4000 && list.length < 210; tries++) {
    // Nah am Zaun dicht, nach aussen lockerer
    const x = (r() * 2 - 1) * 250, z = (r() < 0.6 ? 1 : -1) * (68 + 120 * r() ** 1.4), ax = Math.abs(x), az = Math.abs(z);
    if (ax < hx + 5 && az < hz + 5) continue;
    if (ax > from - 8 && ax < to + 8 && az < WING) continue;
    if (z > 0 && ax < 9) continue;
    const far = Math.max(ax - hx, az - hz) > 24;
    if (list.some((t) => Math.hypot(t.x - x, t.z - z) < (far ? 8.5 : 7))) continue;
    list.push({ x, z, size: 1.15 + r() * 0.75, yaw: r() * Math.PI * 2, tint: 0.78 + r() * 0.42 });
  }
  return list;
}
