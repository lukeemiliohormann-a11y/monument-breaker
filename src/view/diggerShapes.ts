import { Kit, PAINT as C } from './kit';

/** Drehkranz des Oberwagens ueber dem Boden und Ansatz des Meissels davor */
export const DIGGER = { deck: 1.15, reach: 3.1, tool: 1.35 } as const;

/** Fahrwerk mit zwei Ketten, 4,2 m lang, Blick nach +z */
export function diggerTracks() {
  const k = new Kit();
  k.box(C.dark, [0, 0.72, 0], [1.7, 0.42, 2], 0.05, 0.6, 0.4);
  for (const s of [-1, 1]) {
    k.box(C.rubber, [s * 1.18, 0.5, 0], [0.58, 0.96, 3.3], 0.2, 0.95);
    for (const z of [-1.62, 1.62]) k.rod(C.rubber, [s * 0.89, 0.5, z], [s * 1.47, 0.5, z], 0.48, 0.48, 0.95, 0, 20);
    for (let i = 0; i < 13; i++) for (const y of [0.02, 0.98]) k.box(C.dark, [s * 1.18, y, -1.8 + i * 0.3], [0.6, 0.05, 0.12], 0.01, 0.9, 0.2);
    for (let i = 0; i < 4; i++) k.rod(C.steel, [s * 1.45, 0.42, -1.1 + i * 0.73], [s * 1.5, 0.42, -1.1 + i * 0.73], 0.22, 0.2, 0.4, 0.7, 14);
  }
  k.rod(C.steel, [0, 0.9, 0], [0, DIGGER.deck, 0], 0.72, 0.72, 0.5, 0.6, 24);
  return k.build();
}

/** Oberwagen mit Kabine und Ausleger, Drehpunkt auf dem Drehkranz */
export function diggerCab() {
  const k = new Kit(), glass = 0x1a2224, { deck, reach, tool } = DIGGER, y = tool - deck;
  k.box(C.green, [0, 0.12, -0.35], [2.5, 0.24, 3.3], 0.05, 0.45, 0.1);
  k.box(C.green, [0.35, 0.78, -1.25], [1.7, 1.1, 1.4], 0.1, 0.45, 0.1);
  k.box(C.deep, [0, 0.62, -1.98], [2.4, 0.9, 0.42], 0.14, 0.5, 0.2);
  k.box(C.cream, [-0.78, 1.1, 0.35], [0.94, 1.75, 1.5], 0.09, 0.4);
  k.box(glass, [-0.78, 1.32, 0.38], [0.97, 0.88, 1.2], 0.03, 0.15, 0.1);
  k.box(glass, [-0.78, 1.28, 0.42], [0.76, 0.98, 1.46], 0.03, 0.15, 0.1);
  k.rod(C.steel, [0.9, 1.3, -1.5], [0.9, 1.95, -1.5], 0.07, 0.07, 0.4, 0.7, 12, true);
  for (let i = 0; i < 5; i++) k.box(C.dark, [1.21, 0.85, -1.7 + i * 0.2], [0.02, 0.6, 0.08], 0, 0.7, 0.2);
  // Ausleger, Stiel und Zylinder
  const knee = [0.25, 2.75, 1.7] as const, wrist = [0.25, y + 0.12, reach - 1.15] as const;
  for (const s of [-1, 1]) {
    k.rod(C.green, [0.25 + s * 0.13, 0.5, 0.7], [knee[0] + s * 0.11, knee[1], knee[2]], 0.13, 0.11, 0.45, 0.1, 10);
    k.rod(C.green, [knee[0] + s * 0.1, knee[1], knee[2]], [wrist[0] + s * 0.08, wrist[1], wrist[2]], 0.11, 0.08, 0.45, 0.1, 10);
  }
  k.rod(C.bright, [0.25, 0.7, 1.05], [0.25, 2.1, 1.5], 0.06, 0.06, 0.2, 0.9, 12);
  k.rod(C.dark, [0.25, 0.55, 1], [0.25, 1.4, 1.27], 0.09, 0.09, 0.5, 0.5, 12);
  k.rod(C.steel, [0.02, 2.75, 1.7], [0.48, 2.75, 1.7], 0.1, 0.1, 0.4, 0.7, 14);
  k.rod(C.steel, [0.02, wrist[1], wrist[2]], [0.48, wrist[1], wrist[2]], 0.08, 0.08, 0.4, 0.7, 14);
  return k.build();
}

/** Hydraulikmeissel, liegt waagrecht vor dem Stiel, Spitze nach +z */
export function diggerChisel() {
  const k = new Kit(), y = DIGGER.tool - DIGGER.deck, z = DIGGER.reach;
  k.box(C.dark, [0.25, y, z - 0.75], [0.4, 0.42, 1.05], 0.05, 0.55, 0.4);
  k.box(C.deep, [0.25, y, z - 0.75], [0.46, 0.2, 0.8], 0.03, 0.5, 0.3);
  k.rod(C.steel, [0.25, y, z - 0.3], [0.25, y, z + 0.28], 0.085, 0.085, 0.35, 0.85, 14);
  k.rod(C.bright, [0.25, y, z + 0.28], [0.25, y, z + 0.52], 0.085, 0.02, 0.3, 0.9, 14);
  return k.build();
}
