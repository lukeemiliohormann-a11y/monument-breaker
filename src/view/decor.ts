import type { StructuralPart } from '../sim/statics/StructuralGraph';

export interface Decor { x: number; y: number; z: number; w: number; h: number; d: number }

const GLYPHS: Record<string, string> = {
  K: '101101110101101', A: '010101111101101', S: '111100111001111', E: '111100110100111',
};
const box = (x: number, y: number, z: number, w: number, h: number, d: number): Decor => ({ x, y, z, w, h, d });

/** Platzhalter der Quadriga. Sie ersetzen den Quader, mit dem die Statik rechnet. */
export const FIGURES: Record<string, Decor[]> = {
  pferd: [box(0, 0.1, -0.15, 0.62, 0.72, 1.7), box(0, 0.68, 0.72, 0.34, 0.95, 0.45), box(0, 1.02, 1, 0.28, 0.34, 0.62), box(0, 0.1, -1.1, 0.16, 0.7, 0.16),
    ...[-1, 1].flatMap((s) => [box(s * 0.2, -0.75, 0.5, 0.17, 1, 0.19), box(s * 0.2, -0.75, -0.8, 0.17, 1, 0.19)])],
  wagen: [box(0, -0.35, 0, 1.5, 0.18, 1.7), box(0, 0.15, 0.75, 1.5, 0.95, 0.14), ...[-1, 1].flatMap((s) => [
    box(s * 0.7, 0.05, 0.1, 0.12, 0.75, 1.25), box(s * 0.9, -0.42, -0.1, 0.14, 1.05, 0.62), box(s * 0.9, -0.42, -0.1, 0.13, 0.62, 1.05)])],
  // Zeus Soter mit Zepter, Tritonen mit Muschelhorn, beide nach alexandrinischen Muenzen
  zeus: [box(0, -2.75, 0, 2.2, 0.5, 1.8), box(0, -1.2, 0, 1.15, 2.6, 0.95), box(0, 0.9, 0, 1.4, 1.7, 0.85), box(0, 2.2, 0, 0.62, 0.8, 0.62), box(1.05, 0.4, 0.2, 0.16, 5.4, 0.16),
    box(0.8, 1.2, 0.15, 0.7, 0.35, 0.35), box(-0.85, 0.75, 0.3, 0.38, 1.3, 0.38)],
  triton: [box(0, -1.45, 0, 1.6, 0.5, 1.6), box(0, -0.75, 0, 1.2, 0.95, 1.2), box(0, 0.35, 0, 0.85, 1.3, 0.55), box(0, 1.3, 0, 0.42, 0.55, 0.42), box(0.3, 1.2, 0.55, 0.22, 0.24, 0.9), box(0.62, -1.05, -0.45, 0.4, 0.5, 0.7)],
  viktoria: [box(0, -1.05, 0, 0.74, 1.7, 0.62), box(0, 0.25, 0, 0.56, 0.95, 0.42), box(0, 0.95, 0, 0.3, 0.36, 0.3), box(0.5, 0.45, 0.3, 0.07, 2.7, 0.07),
    box(0.5, 1.62, 0.3, 0.52, 0.12, 0.1), box(0.5, 1.4, 0.3, 0.12, 0.5, 0.1), ...[-1, 1].map((s) => box(s * 0.46, 0.55, -0.28, 0.42, 1.3, 0.12))],
};

/** Buchstaben auf dem Schild, 3 mal 5 Felder */
export function glyph(p: StructuralPart): Decor[] {
  const u = 0.16;
  return [...(GLYPHS[p.label!] ?? '')].flatMap((b, i) => (b === '1' ? [box(((i % 3) - 1) * u, (2 - Math.floor(i / 3)) * u, p.halfExtents[2] + 0.02, u, u, 0.05)] : []));
}
