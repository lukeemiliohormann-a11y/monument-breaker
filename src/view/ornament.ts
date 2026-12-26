import type { PartDef } from '../sim/part';
import type { Look } from './looks';
import type { ShapeId } from './shapes';

export interface Element {
  shape: ShapeId;
  /** Lage gegen die Mitte des Bauteils */
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  yaw?: number;
  /** Drehung in der Ansicht von vorn, fuer Bogenstuecke */
  turn?: number;
  /** Verhaeltnis von oben zu unten, in Breite und Tiefe */
  taper?: readonly [number, number];
  /** Welche Seiten das Profil zeigen: 1 rechts, 2 links, 4 vorne, 8 hinten. Verdeckte Stoesse bleiben glatt. */
  sides?: number;
  /** Anstrich: eine Farbe des Aussehens oder ein fester Ton */
  paint?: keyof Look['colors'] | number;
}

const RIGHT = 1, LEFT = 2, FRONT = 4, BACK = 8, ALL = 15;
/** Achsabstand der Triglyphen: je zwei stehen zwischen den Saeulen, drei ueber der mittleren Durchfahrt */
const GRID = 14.73 / 8;

/** Durchmesser der grossen Saeulen in der Hoehe y, unten 1,73 m, mit leichter Schwellung */
export const SHAFT = (y: number) => 1.73 - 0.26 * Math.pow((y - 0.5) / 12, 1.35) - 0.001 * (y - 0.5);
/** Dasselbe fuer die Torhaeuser */
const SLIM = (y: number) => 1.038 - 0.156 * (y / 5.6);

const drum = (y: number, h: number, bottom: number, top: number): Element => ({ shape: 'trommel', x: 0, y, z: 0, w: bottom, h, d: bottom, taper: [top / bottom, top / bottom] });
const whole = (shape: ShapeId, [a, b, c]: readonly number[], sides = ALL): Element => ({ shape, x: 0, y: 0, z: 0, w: 2 * a, h: 2 * b, d: 2 * c, sides });
const solid = (shape: ShapeId, x: number, y: number, z: number, scale = 1, yaw = 0): Element => ({ shape, x, y, z, w: scale, h: scale, d: scale, yaw });

/** Fuss einer Saeule: Platte, Basis und bei hohen Teilen der erste Rest des Schafts */
const foot = (h: number, width: number, plinth: number, scale: number): Element[] => [
  { shape: 'platte', x: 0, y: plinth / 2 - h, z: 0, w: width, h: plinth, d: width },
  solid('basis', 0, plinth + 0.165 * scale - h, 0, scale),
];
const capital = (h: number, width: number, scale: number): Element[] => {
  const slab = 0.3 * scale;
  return [solid('echinus', 0, h - slab - 0.19 * scale, 0, scale), { shape: 'abakus', x: 0, y: h - slab / 2, z: 0, w: width, h: slab, d: width }];
};

/** Kleidet ein Bauteil in seine Formen. Statik und Treffer rechnen weiter mit dem Quader. */
export function dress(p: PartDef): Element[] | null {
  const [x, y, z] = p.pos, half = p.halfExtents, [a, b, c] = half, n = p.name;
  if (p.label === 'pferd') return [solid('pferd', 0, 0, 0, 1, x < -1.5 ? -0.16 : x > 1.5 ? 0.16 : x < 0 ? -0.04 : 0.04)];
  if (p.label === 'wagen') return [solid('wagen', 0, 0, 0)];
  if (p.label === 'viktoria') return [solid('viktoria', 0, 0, 0)];

  if (p.shaft && p.round) return [drum(0, 2 * b, SHAFT(y - b), SHAFT(y + b))];
  if (n.startsWith('saeule') && n.endsWith('-fuss')) return foot(b, 2 * a, 0.17, 1);
  if (n.startsWith('saeule') && n.endsWith('-kopf')) return [drum(0.16 - b, 0.32, SHAFT(12.5), 1.47), ...capital(b, 1.9, 1)];

  if (n.startsWith('balken')) return [whole('architrav', half)];
  const rowSide = z > 0 ? FRONT : BACK, ends = (x + a > 15.7 ? RIGHT : 0) | (x - a < -15.7 ? LEFT : 0);
  if (n.startsWith('architrav')) {
    const list = [whole('fries', half, rowSide | ends)], front = Math.sign(z);
    for (let k = -8; k <= 8; k++) {
      const at = k * GRID;
      // Ueber einem Stoss gehoert der Triglyph dem rechten Feld
      if (at >= x - a - 1e-6 && at < x + a - 1e-6) list.push({ ...solid('triglyph', at - x, -0.05, front * (c + 0.045)), yaw: front > 0 ? 0 : Math.PI });
    }
    if (ends) { const side = ends & RIGHT ? 1 : -1; list.push({ ...solid('triglyph', side * (a + 0.045), -0.05, 0), yaw: (side * Math.PI) / 2 }); }
    return list;
  }
  if (n.startsWith('decke')) {
    const list = [whole('gesims', half, rowSide | ends)], front = Math.sign(z);
    for (let k = -16; k <= 16; k++) {
      const at = (k * GRID) / 2;
      if (at >= x - a - 1e-6 && at < x + a - 1e-6) list.push({ shape: 'platte', x: at - x, y: 0.4 - b, z: front * (c + 0.43), w: 0.7, h: 0.09, d: 0.36 });
    }
    return list;
  }
  if (n.startsWith('attika')) return [whole('attika', half, FRONT | BACK | (x > 10 ? RIGHT : 0) | (x < -10 ? LEFT : 0))];
  if (n.startsWith('podest')) return [whole('podest', half, FRONT | BACK | (x > 4 ? RIGHT : 0) | (x < -4 ? LEFT : 0))];

  if (!n.startsWith('haus')) return null;
  const side = Math.sign(x), inner = x - side * 23.6;
  if (p.kind === 'stuetze') {
    const base = y - b;
    if (base < 0.1) { const foothold = 0.12 + 0.198; return [...foot(b, 1.2, 0.12, 0.6), drum(foothold / 2, 2 * b - foothold, SLIM(0), SLIM(2))]; }
    if (base < 3) return [drum(0, 2 * b, SLIM(2), SLIM(4))];
    const top = 0.408;
    return [drum(-top / 2, 2 * b - top, SLIM(4), SLIM(5.6)), ...capital(b, 1.14, 0.6)];
  }
  if (n.includes('-balken-')) return [whole('hausbalken', half)];
  if (n.includes('-platte-')) return [whole('hausgesims', half, rowSide | (inner > 4 ? RIGHT : 0) | (inner < -4 ? LEFT : 0))];
  if (n.includes('-giebel-')) {
    // Die vier Stufen der Statik ergeben zusammen ein Dreieck
    const rise = 2.8, from = y - b - 7.5, wide = (at: number) => 14.9 * (1 - at / rise), low = wide(from);
    return [{ shape: 'keil', x: 0, y: 0, z: 0, w: low, h: 2 * b, d: 11, taper: [Math.max(0, wide(from + 2 * b)) / low, 1] }];
  }
  return null;
}
