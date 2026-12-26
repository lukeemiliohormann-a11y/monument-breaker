import type { StructuralPart } from '../sim/statics/StructuralGraph';
import { createBlockMaterial } from './blockMaterial';

/** Klares Glas aus demselben Shader wie die Quader: Kanten und Risse decken, die Flaeche laesst durchsehen */
export function createGlass() {
  const mat = createBlockMaterial(), base = mat.onBeforeCompile;
  Object.assign(mat, { transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.12 });
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    const crack = 'clamp(max(crack, fine), 0.0, 1.0));';
    if (!s.fragmentShader.includes(crack)) throw new Error('Risse im Glas: Stelle im Shader fehlt');
    s.fragmentShader = s.fragmentShader.replace(crack, `${crack}\ndiffuseColor.a = mix(diffuseColor.a, 0.94, clamp(max(crack, fine), 0.0, 1.0));`);
  };
  mat.customProgramCacheKey = () => 'glas';
  return mat;
}

/** Ein Stueck einer Zeichnung: Mitte im Bauteil, Drehung um z, Groesse */
export interface Slat { x: number; y: number; z: number; turn: number; w: number; h: number; d: number }

/** Schraeg liegende Bogenstuecke stehen im Bauplan als Quader und werden hier gerade gerueckt */
export function lay(p: Pick<StructuralPart, 'bend' | 'halfExtents'>): Slat {
  const [a, b, c] = p.halfExtents;
  if (!p.bend) return { x: 0, y: 0, z: 0, turn: 0, w: 2 * a, h: 2 * b, d: 2 * c };
  const { turn, length, thick, out } = p.bend;
  return { x: -Math.sin(turn) * out, y: Math.cos(turn) * out, z: 0, turn, w: length, h: thick, d: 2 * c };
}

/** Scheiben eines Glasfelds und seine Sprossen im Raster von 8 Fuss */
export function glazing(p: Pick<StructuralPart, 'bend' | 'halfExtents' | 'label'>): { panes: Slat[]; bars: Slat[] } {
  const [a, b, c] = p.halfExtents, whole = lay(p), panes: Slat[] = [whole], bars: Slat[] = [];
  const side = p.label === 'faecher-l' ? -1 : p.label === 'faecher-r' ? 1 : 0;
  if (side) {
    // Viertelkreis aus schmalen Streifen, darin Speichen und zwei Boegen
    const R = 2 * a, foot = -b, hub = -side * a, n = 14, top = Math.min(1, (2 * b) / R);
    panes.length = 0;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, h = R * Math.sqrt(1 - u * u) * top;
      panes.push({ x: hub + side * u * R, y: foot + h / 2, z: 0, turn: 0, w: R / n, h, d: 2 * c });
    }
    const at = (t: number, r: number) => [hub + side * Math.cos(t) * r, foot + Math.sin(t) * r * top] as const;
    const bar = (p0: readonly [number, number], p1: readonly [number, number], thick: number) => bars.push({
      x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, z: 0, turn: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), w: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), h: thick, d: 0.16,
    });
    for (let i = 0; i <= 6; i++) { const t = (i / 6) * (Math.PI / 2) * 0.985; bar(at(t, R * 0.3), at(t, R * 0.97), 0.14); }
    for (const r of [0.3, 0.64, 0.985]) for (let i = 0; i < 8; i++) bar(at((i / 8) * (Math.PI / 2), R * r), at(((i + 1) / 8) * (Math.PI / 2), R * r), 0.18);
    return { panes, bars };
  }
  if (p.bend) { for (const t of [-1, 1]) if (c > 2) bars.push({ ...whole, z: (t * c) / 1.5 * 0.5, d: 0.07, h: whole.h + 0.05 }); return { panes, bars }; }
  const alongX = a > c;
  for (const t of [-1, 1]) { const at = (t * 2 * (alongX ? a : c)) / 6; bars.push({ x: alongX ? at : 0, y: 0, z: alongX ? 0 : at, turn: 0, w: alongX ? 0.07 : 2 * a + 0.06, h: 2 * b, d: alongX ? 2 * c + 0.06 : 0.07 }); }
  return { panes, bars };
}
