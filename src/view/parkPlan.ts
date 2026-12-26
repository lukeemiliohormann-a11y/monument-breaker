import { createRng } from '../sim/rng';
import type { Site } from '../world/site';
import type { Planted } from './cityPlan';

/** Halbe Breite der Sichtachse durch das Parktor zum naechsten Bauwerk */
export const LANE = 13;
/** Halbe Breite des Wegs zum Parktor, wie im Boden */
const WALK = 2.4;

export interface Tuft { x: number; z: number; size: number; yaw: number; tint: number }

/** Lockerer Wald rund um den Zaun, nach aussen dichter. Gleiches Gelaende, gleiche Baeume. */
export function plantPark(site: Site): Planted[] {
  const r = createRng(133), list: Planted[] = [], [hx, hz] = site.half;
  for (let tries = 0; tries < 2600 && list.length < 230; tries++) {
    const a = r() * Math.PI * 2, d = 27 + 95 * r() ** 0.8, x = Math.sin(a) * d, z = Math.cos(a) * d, far = d > 55;
    if (Math.abs(x) < hx + 4 && Math.abs(z) < hz + 4) continue;
    if (z < 0 && Math.abs(x) <= LANE + 1.5) continue;
    // Der Rundweg bleibt frei
    if (Math.abs(d - 38) < 3.4) continue;
    const gap = far ? 5.2 : 6.4;
    if (list.some((t) => Math.hypot(t.x - x, t.z - z) < gap)) continue;
    list.push({ x, z, size: 1 + r() * 0.5 + (far ? 0.2 : 0), yaw: r() * Math.PI * 2, tint: 0.78 + r() * 0.42 });
  }
  return list;
}

/** Hecke und Straeucher aussen am Zaun, mit Luecken */
export function plantBushes(site: Site): Planted[] {
  const r = createRng(211), list: Planted[] = [], [hx, hz] = site.half;
  const put = (x: number, z: number) => {
    if (r() < 0.22 || (z < 0 && Math.abs(x) < 5.5)) return;
    list.push({ x: x + (r() - 0.5) * 0.5, z: z + (r() - 0.5) * 0.5, size: 0.8 + r() * 0.55, yaw: r() * Math.PI * 2, tint: 0.62 + r() * 0.4 });
  };
  for (let t = -hx - 1; t <= hx + 1; t += 2.1) { put(t, -hz - 1.6); put(t, hz + 1.6); }
  for (let t = -hz - 1; t <= hz + 1; t += 2.1) { put(-hx - 1.6, t); put(hx + 1.6, t); }
  return list;
}

/** Grasbueschel auf der Wiese. Am Rand, wo nie gemaeht wird, stehen sie dichter und hoeher. */
export function sowGrass(site: Site): Tuft[] {
  const r = createRng(307), list: Tuft[] = [], [hx, hz] = site.half, [px, pz] = site.plaza, solid = site.props.filter((p) => p.kind !== 'zaun' && p.kind !== 'parktor');
  for (let tries = 0; tries < 11500; tries++) {
    const x = (r() * 2 - 1) * (hx + 1), z = (r() * 2 - 1) * (hz + 1);
    const square = Math.max(Math.abs(x) - px, Math.abs(z) - pz), path = Math.max(Math.abs(x) - WALK, z), away = Math.min(square, path);
    if (away < 0.12) continue;
    if (solid.some((p) => Math.abs(x - p.pos[0]) < p.half[0] + 0.05 && Math.abs(z - p.pos[2]) < p.half[2] + 0.05)) continue;
    const fence = Math.min(hx - Math.abs(x), hz - Math.abs(z)), trunk = Math.min(...solid.map((p) => Math.hypot(x - p.pos[0], z - p.pos[2]) - Math.max(p.half[0], p.half[2])));
    const wild = Math.max(0, 1 - Math.min(Math.abs(fence) / 0.7, away / 0.45, trunk / 0.6));
    if (wild < 0.2 && r() < 0.18) continue;
    list.push({ x, z, size: (0.7 + r() * 0.5) * (1 + 1.3 * wild), yaw: r() * Math.PI * 2, tint: 0.8 + r() * 0.4 });
  }
  return list;
}
