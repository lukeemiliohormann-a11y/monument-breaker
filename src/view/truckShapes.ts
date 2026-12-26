import { Kit, PAINT as C } from './kit';

/** Drehpunkt des Krans hinter dem Fahrerhaus und wie weit er greift */
export const TRUCK_HOIST = [0, 1.75, 1.75, 5.6] as const;

/** Muldenkipper mit Ladekran, 8,4 m lang, Blick nach +z, Ursprung auf dem Boden */
export function truckHull() {
  const k = new Kit(), glass = 0x1a2224;
  for (const s of [-1, 1]) {
    k.box(C.dark, [s * 0.42, 0.86, -0.1], [0.16, 0.3, 7.9], 0.03, 0.6, 0.4);
    for (const z of [3.05, -1.55, -2.95]) {
      k.rod(C.rubber, [s * 0.82, 0.52, z], [s * 1.2, 0.52, z], 0.52, 0.52, 0.95, 0, 24);
      k.rod(C.steel, [s * 1.19, 0.52, z], [s * 1.23, 0.52, z], 0.27, 0.24, 0.4, 0.7, 16);
    }
    k.box(C.green, [s * 1.13, 1.95, -1.75], [0.1, 1.15, 4.9], 0.03, 0.45, 0.1);
    for (let i = 0; i < 5; i++) k.box(C.deep, [s * 1.2, 1.95, -3.85 + i * 1.05], [0.07, 1.1, 0.12], 0.02, 0.5, 0.1);
    k.box(C.cream, [s * 0.86, 0.98, 4.22], [0.34, 0.2, 0.06], 0.03, 0.2);
    k.box(C.dark, [s * 1.3, 2.2, 3.95], [0.12, 0.42, 0.2], 0.03, 0.5);
  }
  // Mulde
  k.box(C.green, [0, 1.36, -1.75], [2.3, 0.14, 4.9], 0.03, 0.45, 0.1);
  for (const z of [0.68, -4.18]) k.box(C.green, [0, 1.95, z], [2.3, 1.15, 0.1], 0.03, 0.45, 0.1);
  for (let i = 0; i < 40; i++) {
    const a = i * 2.399, r = Math.sqrt(i / 40), size = 0.32 + ((i * 7) % 5) * 0.08;
    k.box(0x9a9a98, [Math.cos(a) * r * 0.9, 1.95 + (1 - r) * 0.6, -1.75 + Math.sin(a) * r * 2.1], [size, size * 0.8, size * 1.1], 0.03, 0.95, 0, [a, a * 1.7, a * 0.6]);
  }
  // Fahrerhaus
  k.box(C.cream, [0, 1.95, 3.35], [2.35, 1.9, 1.65], 0.12, 0.4);
  k.box(glass, [0, 2.32, 3.38], [2.38, 0.68, 1.2], 0.03, 0.15, 0.1);
  k.box(glass, [0, 2.3, 3.45], [2.05, 0.76, 1.5], 0.03, 0.15, 0.1);
  k.box(C.green, [0, 1.12, 3.4], [2.4, 0.42, 1.72], 0.08, 0.45, 0.1);
  k.box(C.dark, [0, 0.78, 4.18], [2.3, 0.3, 0.2], 0.05, 0.6, 0.3);
  k.rod(C.dark, [0, 0.9, TRUCK_HOIST[2]], [0, TRUCK_HOIST[1], TRUCK_HOIST[2]], 0.5, 0.42, 0.5, 0.5, 24);
  return k.build();
}
