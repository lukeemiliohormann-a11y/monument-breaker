import { FOOT, PALAST } from '../sim/buildings/kristallpalast';
import type { PartDef } from '../sim/part';
import type { Element } from './ornament';
import { lay, type Slat } from './panes';
import { SHAPES, type ShapeId } from './shapes';

const M = PALAST.module, R = PALAST.span, GIRDER = 3 * FOOT, QUARTER = Math.PI / 2;
/** Handlauf aus Mahagoni */
const MAHOGANY = 0x5a3529;

const at = (shape: ShapeId, x: number, y: number, z: number, w: number, h: number, d: number, more: Partial<Element> = {}): Element => ({ shape, x, y, z, w, h, d, ...more });
/** In der Groesse, in der die Form gezeichnet ist */
const drawn = (shape: ShapeId, x: number, y: number, z: number, more: Partial<Element> = {}) => { const [w, h, d] = SHAPES[shape].size; return at(shape, x, y, z, w, h, d, more); };
/** Ein laengs x gezeichnetes Stueck an der Stelle `s` eines Bauteils, das laengs x oder z liegt */
const run = (p: PartDef, shape: ShapeId, s: number, y: number, long: number, h: number, d: number, more: Partial<Element> = {}) =>
  p.halfExtents[2] > p.halfExtents[0] ? at(shape, 0, y, s, long, h, d, { yaw: QUARTER, ...more }) : at(shape, s, y, 0, long, h, d, more);

function column(p: PartDef): Element[] {
  const [a, b] = p.halfExtents, storey = Number(p.name.slice(-1)), list = [at('saeule', 0, 0, 0, 2 * a, 2 * b, 2 * a), drawn('kapitell', 0, b - 0.21, 0)];
  if (!storey) list.push(drawn('saeulenfuss', 0, 0.15 - b, 0));
  // Das Verbindungsstueck zwischen zwei Geschossen haelt die Traeger
  list.push(at('saeule', 0, b + GIRDER / 2, 0, 2 * a, GIRDER, 2 * a));
  if (storey === 2 && p.name.includes('aussen')) {
    const k = Number(p.name.split('-')[3]);
    list.push(drawn('fahne', 0, b + GIRDER + 2.6, 0, { yaw: 0.5 + 0.2 * Math.sin(k * 2.3), paint: (['blau', 'weiss', 'rot', 'gelb'] as const)[(k + (p.pos[0] > 0 ? 2 : 0)) % 4] }));
  }
  return list;
}

function girder(p: PartDef): Element[] {
  const [a, b, c] = p.halfExtents, long = 2 * Math.max(a, c), n = Math.round((3 * long) / M), list = Array.from({ length: n }, (_, i) => run(p, 'feld', ((i + 0.5) / n - 0.5) * long, 0, long / n, 2 * b, 2 * Math.min(a, c)));
  const [x, , z] = p.pos, storey = Number(p.name.slice(-1)), bay = Number(p.name.split('-')[3]);
  const outside = p.name.startsWith('giebel') ? (z > 0 ? 0 : Math.PI) : !p.name.includes('aussen') ? null : p.name.startsWith('fachwerk') || storey === 2 || (storey === 1 && (bay < 4 || bay > 12)) ? (x > 0 ? QUARTER : -QUARTER) : null;
  if (outside !== null) for (let i = 0; i < n / 3; i++) { const s = (((i + 0.5) * 3) / n - 0.5) * long, side = c > a; list.push(at('kranz', side ? 0 : s, b, side ? s : 0, M, 1, 0.4, { yaw: outside })); }
  return list;
}

/** Bohlenboden auf Balken mit rot gestrichener Unterseite, zum Schiff hin ein Gelaender */
function gallery(p: PartDef): Element[] {
  const [a, b, c] = p.halfExtents, inward = -Math.sign(p.pos[0]);
  return [
    at('bohle', 0, b - 0.03, 0, 2 * a, 0.06, 2 * c),
    ...[-1, -0.5, 0, 0.5, 1].map((k) => at('leiste', k * (a - 0.1), b - 0.105, 0, 2 * c, 0.09, 0.16, { yaw: QUARTER })),
    at('gelaender', inward * (a - 0.05), b + 0.5, 0, 2 * c, 1, 0.07, { yaw: QUARTER, paint: MAHOGANY }),
  ];
}

function gable(p: PartDef): Element[] {
  const [a, b] = p.halfExtents, front = at('fassade', 0, 0, 0, 2 * a, 2 * b, 0.1);
  // Unten schliessen Bretter das Feld, davor sitzt ein Sockel aus Lamellen
  return p.material === 'holz' ? [at('tafel', 0, 0, 0, 2 * a, 2 * b, 0.05, { paint: 'weiss' }), at('jalousie', 0, 0.61 - b, 0, 2 * a, 1.22, 0.12), front] : [front];
}

function roofGlass(p: PartDef): Element[] {
  const { turn } = p.bend!, c = p.halfExtents[2], k = Number(p.name.split('-')[1]);
  // Zwischen den Bindern laufen zwei schlanke Nebenrippen; an den Enden liegt nur ein halbes Feld
  const where = c > 2 ? [-M / 3, M / 3] : [((k ? -1 : 1) * M) / 12];
  return where.map((z) => at('bogen', 0, 0, z, SHAPES.bogen.size[0], 0.6, 0.07, { turn }));
}

function fountain(p: PartDef): Element[] {
  const [a, b] = p.halfExtents, tier = Number(p.name.slice(-1)), body = (shape: ShapeId) => at(shape, 0, 0, 0, 2 * a, 2 * b, 2 * a, { paint: 'kristall' });
  if (!tier) return [at('becken', 0, 0, 0, 1, 1, 1), drawn('wasser', 0, 0.12, 0, { paint: 'wasser' })];
  return [body(tier === 5 ? 'kristallspitze' : tier % 2 ? 'kristallschaft' : 'kristallschale')];
}

/** Verkleidung des Kristallpalasts. Quellen zu Farben und Formen: docs/references/dimensions.md */
export function hall(p: PartDef): Element[] {
  const [a, b, c] = p.halfExtents, n = p.name;
  if (n.startsWith('brunnen')) return fountain(p);
  if (n.startsWith('saeule')) return column(p);
  if (p.material === 'eisen') return girder(p);
  if (n.startsWith('galerie')) return gallery(p);
  if (n.startsWith('flachdach')) return [at('tafel', 0, -0.06, 0, 2 * a, 2 * b - 0.12, 2 * c, { paint: 'weiss' }), at('bleidach', 0, b - 0.06, 0, 2 * a, 0.12, 2 * c)];
  if (n.startsWith('fuss')) return [at('pfosten', 0, 0, 0, 2 * a, 2 * b, 2 * c)];
  if (n.startsWith('jalousie')) return [...[-1, 1].map((k) => at('jalousie', 0, (k * b) / 2, 0, 2 * c, b, 2 * a, { yaw: QUARTER })),
    // Schwelle, auf der die Nebenrippen des Dachs stehen
    at('leiste', -Math.sign(p.pos[0]) * 0.22, b - 0.07, 0, 2 * c, 0.14, 0.62, { yaw: QUARTER })];
  if (n.startsWith('rippe')) return [drawn('bogen', 0, 0, 0, { turn: p.bend!.turn })];
  if (n.startsWith('dachglas')) return roofGlass(p);
  if (n.startsWith('wand')) return [at('fassade', 0, 0, 0, 2 * c, 2 * b, 2 * a, { yaw: QUARTER })];
  if (n.startsWith('giebelfeld')) return gable(p);
  if (n.startsWith('giebelband')) return [...[-1, 1].map((k) => at('leiste', 0, k * (b - 0.06), 0, 2 * a, 0.12, 0.16)), ...[-1, -1 / 3, 1 / 3, 1].map((k) => at('pfosten', k * (a - 0.05), 0, 0, 0.1, 2 * b - 0.24, 0.14))];
  // Viertelkreis samt Masswerk, links gespiegelt
  const yaw = p.label === 'faecher-l' ? Math.PI : 0;
  return [drawn('faecherglas', 0, 0, 0, { yaw }), drawn('masswerk', 0, 0, 0, { yaw })];
}

/** Kleiner Schmuck, hundertfach verbaut: Sein Schatten faellt nicht auf, er kostet aber zwei weitere Durchgaenge */
export const TRIFLES: ReadonlySet<ShapeId> = new Set<ShapeId>(['kapitell', 'saeulenfuss', 'kranz', 'gelaender', 'fahne']);
/** Das orange Zeichen steht einmal am Schaft, nicht auch an Kapitell, Fuss und Zwischenstueck. Sonst laese es sich als Anstrich. */
export const signed = (e: Pick<Element, 'shape' | 'h'>) => !TRIFLES.has(e.shape) && !(e.shape === 'saeule' && e.h < 1);

/** Woraus ein Bruchstueck besteht. Scheiben zerspringen und brauchen keines. */
export function hallCore(p: PartDef): ShapeId | null {
  if (p.name.startsWith('brunnen')) return p.material === 'glas' ? 'kristallschaft' : 'keil';
  if (p.material === 'glas') return null;
  if (p.material === 'eisen') return p.round ? 'saeule' : 'feld';
  // Dach und Giebel sind weiss gestrichen, Galerien und Binder rohes Holz
  return /^(flachdach|giebelfeld|jalousie)/.test(p.name) ? 'tafel' : 'bohle';
}

/** Scheiben fuer das fertige Aussehen: Ueber dem Schiff folgen sie dem Bogen in fuenf Streifen je Bauteil */
export function crystal(p: Pick<PartDef, 'bend' | 'halfExtents' | 'label'>): Slat[] {
  if (p.label?.startsWith('faecher')) return [];
  const [a, , c] = p.halfExtents;
  if (!p.bend) return [{ ...lay(p), w: a > c ? 2 * a : 0.04, d: a > c ? 0.04 : 2 * c }];
  const { turn, out } = p.bend, n = 5, step = Math.PI / 6 / n, r = R + out, down = R * Math.cos(Math.PI / 12);
  return Array.from({ length: n }, (_, i) => {
    const t = turn + (i - (n - 1) / 2) * step, far = r * Math.cos(step / 2);
    return { x: -Math.sin(t) * far + Math.sin(turn) * down, y: Math.cos(t) * far - Math.cos(turn) * down, z: 0, turn: t, w: 2 * r * Math.sin(step / 2), h: 0.04, d: 2 * c };
  });
}
