import { createRng } from '../sim/rng';
import type { Site } from '../world/site';

/** Halbe Breite der Sichtachse vom Platz durch das Tor zur Siegessaeule */
export const AXIS = 13;

/** Lochfassade, Glasfront, Lochfassade ueber Arkaden */
export type Front = 'fenster' | 'glas' | 'arkaden';
export interface House {
  name: string;
  /** Mitte, Breite und Tiefe in Metern, Hoehe bis zur Traufe */
  x: number; z: number; w: number; d: number; h: number;
  front: Front; bay: number; floor: number; wall: number;
  /** Farbe eines Mansarddachs, sonst flach hinter der Attika */
  roof?: number;
}

const PATINA = 0x7fa596;
const house = (name: string, x: number, z: number, w: number, d: number, h: number, wall: number, more: Partial<House> = {}): House =>
  ({ name, x, z, w, d, h, wall, front: 'fenster', bay: 3.4, floor: 3.9, ...more });

/** Unter den Linden: zwei Haeuserzeilen, die im Dunst verschwinden */
const avenue = (): House[] => {
  const r = createRng(17), list: House[] = [], tones = [0xc9bda6, 0xb9ad99, 0xd2c8b4, 0xa89c8b, 0xbfb2a0];
  for (const side of [-1, 1]) {
    for (let z = 168; z < 330;) {
      const d = 24 + Math.round(r() * 14), h = 17 + Math.round(r() * 7);
      list.push(house(`Linden ${side} ${z}`, side * 50, z + d / 2, 30, d, h, tones[Math.floor(r() * tones.length)], { bay: 3 + r(), roof: r() < 0.45 ? 0x6b6a6c : undefined }));
      z += d + (r() < 0.3 ? 9 : 0);
    }
  }
  return list;
};

/** Nach dem Pariser Platz: Blick vom Platz auf das Tor, links liegt Sueden */
export const HOUSES: readonly House[] = [
  house('Haus Sommer', -58, -3, 24, 20, 17.6, 0xd3c7b0),
  house('Haus Liebermann', 58, -3, 24, 20, 17.6, 0xd3c7b0),
  house('Amerikanische Botschaft', -63, 30, 24, 34, 19.5, 0xc4b196, { bay: 4.6 }),
  house('Bank', -63, 60, 24, 26, 20.5, 0xcfc4ae, { bay: 5.2, floor: 4.6 }),
  house('Akademie der Kuenste', -63, 84.5, 24, 23, 20.5, 0x8d979b, { front: 'glas', bay: 2.2, floor: 4 }),
  house('Hotel Adlon', -63, 126, 24, 60, 22.5, 0xc8b48a, { front: 'arkaden', bay: 3.6, roof: PATINA }),
  house('Palais am Platz', 63, 28, 24, 30, 19, 0xcbbd9f, { front: 'arkaden', roof: 0x7a7672 }),
  house('Franzoesische Botschaft', 63, 62, 24, 38, 20, 0xe0ddd4, { bay: 5.4, floor: 5 }),
  house('Eckhaus', 63, 99, 24, 36, 21, 0xbfb09a),
  house('Kontorhaus', 63, 137, 24, 40, 22, 0xc9c0b0, { front: 'arkaden', bay: 3.8 }),
  ...avenue(),
  // Zweite Reihe, damit zwischen den Haeusern nicht der leere Horizont steht
  ...[-1, 1].flatMap((s) => [house(`Hof ${s} a`, s * 104, 4, 34, 46, 16.5, 0xb5a994, { roof: 0x6b6a6c }), house(`Hof ${s} b`, s * 106, 52, 36, 40, 19, 0xc2b6a2), house(`Hof ${s} c`, s * 104, 100, 32, 44, 17.5, 0xaea18e, { roof: 0x77706a })]),
  house('Reichstag', 150, -225, 96, 56, 27, 0xb3a895, { bay: 7, floor: 8.5, front: 'arkaden' }),
];

export interface Planted { x: number; z: number; size: number; yaw: number; tint: number }

/** Tiergarten hinter dem Tor, Lindenreihen davor. Gleiches Gelaende, gleiche Baeume. */
export function plantTrees(site: Site): Planted[] {
  const r = createRng(91), list: Planted[] = [], [hx, hz] = site.half;
  const put = (x: number, z: number, size: number) => {
    if (Math.abs(x) <= AXIS + 1 || (Math.abs(x) < hx + 3 && Math.abs(z) < hz + 3)) return;
    if (HOUSES.some((h) => Math.abs(x - h.x) <= h.w / 2 + 3 && Math.abs(z - h.z) <= h.d / 2 + 3)) return;
    list.push({ x, z, size, yaw: r() * Math.PI * 2, tint: 0.82 + r() * 0.36 });
  };
  let z = -hz - 7, gap = 8;
  for (let row = 0; row < 7; row++) {
    const wide = 90 + row * 14, n = Math.floor((2 * wide) / gap);
    for (let i = 0; i <= n; i++) put(-wide + i * gap + (r() - 0.5) * gap * 0.6, z + (r() - 0.5) * gap * 0.5, 1 + r() * 0.45 + row * 0.06);
    z -= gap * 1.15;
    gap *= 1.13;
  }
  // Gebuesch und Baeume neben den Torhaeusern verdecken die Luecke zum Tiergarten
  for (const side of [-1, 1]) for (let k = 0; k < 14; k++) put(side * (50 + (k % 7) * 9 + (r() - 0.5) * 3), -20 - Math.floor(k / 7) * 9 + (r() - 0.5) * 3, 0.95 + r() * 0.35);
  for (const side of [-1, 1]) for (let k = 0; k < 24; k++) for (const x of [16, 23.5]) put(side * x, 46 + k * 11.5 + (r() - 0.5), 0.95 + r() * 0.2);
  return list;
}
