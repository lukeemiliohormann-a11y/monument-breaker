import { Kit, PAINT as C } from './kit';

/** Drehpunkt des Auslegers auf dem Deck und wie weit er greift */
export const HOIST = [0, 1.3, 3.4, 5.6] as const;

/** Lastkahn, 13 m lang, Blick nach +z, Ursprung auf dem Wasserspiegel: offener Laderaum, Fahrstand achtern, Drehkran vorn */
export function bargeHull() {
  const k = new Kit();
  k.box(C.dark, [0, 0.1, 0], [4.8, 0.7, 12.6], 0.12, 0.7, 0.2);
  k.box(C.green, [0, 0.62, 0], [5, 0.4, 12.9], 0.1, 0.4, 0.1);
  for (const s of [-1, 1]) {
    k.box(C.green, [s * 2.3, 1.02, -1.2], [0.16, 0.5, 6.4], 0.03, 0.4, 0.1);
    k.box(C.green, [0, 1.02, -1.2 + s * 3.2], [4.7, 0.5, 0.16], 0.03, 0.4, 0.1);
    for (let i = 0; i < 5; i++) k.rod(C.rubber, [s * 2.56, 0.3, -5 + i * 2.5], [s * 2.56, 0.85, -5 + i * 2.5], 0.16, 0.16, 0.9, 0, 12);
    for (const z of [-5.9, 5.9]) k.rod(C.steel, [s * 1.9, 0.82, z], [s * 1.9, 1.1, z], 0.09, 0.12, 0.4, 0.7, 12);
  }
  // Schutt im Laderaum
  for (let i = 0; i < 46; i++) {
    const a = i * 2.399, r = Math.sqrt(i / 46), size = 0.34 + ((i * 7) % 5) * 0.09;
    k.box(0x9a9a98, [Math.cos(a) * r * 1.8, 0.95 + (1 - r) * 0.55, -1.2 + Math.sin(a) * r * 2.7], [size, size * 0.8, size * 1.1], 0.03, 0.95, 0, [a, a * 1.7, a * 0.6]);
  }
  // Fahrstand
  k.box(C.cream, [0, 1.75, -5.3], [2.3, 1.9, 1.5], 0.06, 0.4);
  k.box(0x1a2224, [0, 2.15, -5.3], [2.34, 0.6, 1.3], 0.02, 0.15, 0.1);
  k.box(0x1a2224, [0, 2.15, -5.3], [2.1, 0.6, 1.54], 0.02, 0.15, 0.1);
  k.box(C.green, [0, 2.76, -5.3], [2.6, 0.12, 1.8], 0.04, 0.4, 0.1);
  k.rod(C.steel, [0.8, 2.8, -5.7], [0.8, 3.6, -5.7], 0.07, 0.07, 0.4, 0.7, 12, true);
  k.rod(C.dark, [0, 0.8, HOIST[2]], [0, HOIST[1], HOIST[2]], 0.75, 0.6, 0.5, 0.5, 24);
  return k.build();
}

/** Ausleger mit Kabine, Drehpunkt im Ursprung, Blick nach +z */
export function bargeBoom() {
  const k = new Kit();
  k.box(C.green, [0, 0.55, -0.35], [1.3, 0.95, 1.7], 0.08, 0.4, 0.1);
  k.box(C.cream, [0.38, 1.3, 0.05], [0.62, 0.7, 0.8], 0.05, 0.4);
  k.box(0x1a2224, [0.38, 1.36, 0.08], [0.64, 0.42, 0.78], 0.02, 0.15, 0.1);
  k.box(C.dark, [0, 0.5, -1.35], [1.2, 0.8, 0.5], 0.06, 0.6, 0.3);
  const [, , , out] = HOIST;
  for (const s of [-1, 1]) {
    k.rod(C.steel, [s * 0.3 - 0.2, 0.8, 0.4], [s * 0.12 - 0.05, 4.4, out], 0.07, 0.05, 0.5, 0.5, 8);
    k.rod(C.steel, [s * 0.3 - 0.2, 1.3, 0.3], [s * 0.12 - 0.05, 4.65, out], 0.05, 0.04, 0.5, 0.5, 8);
  }
  for (let i = 0; i < 7; i++) {
    const a = i / 7, b = (i + 1) / 7, y = (t: number, up: number) => 0.8 + 3.6 * t + up * (1 - t * 0.5), z = (t: number) => 0.4 + (out - 0.4) * t;
    k.rod(C.steel, [-0.2, y(a, 0), z(a)], [-0.12, y(b, 0.5), z(b)], 0.03, 0.03, 0.5, 0.5, 6);
  }
  return k.build();
}

/** Zweischalengreifer am Seil, Ursprung zwischen den Schalen */
export function bargeGrab() {
  const k = new Kit();
  k.rod(C.dark, [0, 0.5, 0], [0, 3, 0], 0.025, 0.025, 0.7, 0.3, 6);
  k.box(C.dark, [0, 0.45, 0], [0.4, 0.3, 0.3], 0.04, 0.5, 0.5);
  for (const s of [-1, 1]) k.box(C.steel, [s * 0.3, 0.05, 0], [0.12, 0.8, 0.75], 0.03, 0.4, 0.7, [0, 0, s * 0.5]);
  return k.build();
}
