import type { BuildingId } from '../sim/Economy';
import type { PartDef } from '../sim/part';
import { hall, hallCore } from './conservatory';
import { dress, type Element } from './ornament';
import type { ShapeId } from './shapes';

const RIGHT = 1, LEFT = 2, FRONT = 4, BACK = 8;
/** Farben gestrichener Teile gegen Weiss. Das Schild selbst nimmt die Farben des Aussehens. */
const LEDGERS = [0x4a2f33, 0x33445a, 0x49553c, 0x5b5148];

const at = (shape: ShapeId, x: number, y: number, z: number, w: number, h: number, d: number, more: Partial<Element> = {}): Element => ({ shape, x, y, z, w, h, d, ...more });
const whole = (shape: ShapeId, [a, b, c]: readonly number[], sides?: number): Element => at(shape, 0, 0, 0, 2 * a, 2 * b, 2 * c, { sides });
const single = (shape: ShapeId, x: number, y: number, z: number, more: Partial<Element> = {}) => at(shape, x, y, z, 1, 1, 1, more);

/** Ziegelpfeiler mit Steinsockel und Kaempfer */
function pier({ pos: [, y], halfExtents: [a, b, c] }: PartDef): Element[] {
  const foot = y - b < 0.1 ? 0.24 : 0, head = y + b > 3.9 ? 0.2 : 0;
  const list = [at('pfeiler', 0, (foot - head) / 2, 0, 2 * a, 2 * b - foot - head, 2 * c)];
  if (foot) list.push(at('sockel', 0, foot / 2 - b, 0, 2 * a, foot, 2 * c));
  if (head) list.push(at('kaempfer', 0, b - head / 2, 0, 2 * a, head, 2 * c));
  return list;
}

/** Verputzte Mauer auf einer Reihe sichtbarer Klinker, oben mit Abdeckplatte */
function wall(p: PartDef): Element[] {
  const [x, y, z] = p.pos, [a, b, c] = p.halfExtents, along = c < 0.16;
  let sides = along ? FRONT | BACK : LEFT | RIGHT;
  // Freie Enden der Rueckwand an der Tuer
  if (along) sides |= (Math.abs(x + a + 0.3) < 0.02 ? RIGHT : 0) | (Math.abs(x - a - 0.3) < 0.02 ? LEFT : 0);
  if (y - b < 0.1) return [whole('pfeiler', p.halfExtents, sides)];
  const cap = y + b > 2.65 ? 0.07 : 0, open = !along && x > 0 && z + c > -0.05;
  // An der offenen Seite endet der Putz gerade bei null, was weiter vorsteht, ist blanke Verzahnung
  const teeth = open ? Math.max(0, z + c) : 0, list = [at('wand', 0, -cap / 2, -teeth / 2, 2 * a, 2 * b - cap, 2 * c - teeth, { sides })];
  if (teeth > 0.01) list.push(at('pfeiler', 0, 0, c - teeth / 2, 2 * a - 0.02, 2 * b, teeth));
  if (cap) list.push(at('abdeckung', 0, b - cap / 2, 0, 2 * a, cap, 2 * c, { sides: open ? sides | FRONT : sides }));
  return list;
}

function roof(p: PartDef): Element[] {
  const [x, , z] = p.pos, [a, b, c] = p.halfExtents, n = p.name;
  if (n.startsWith('balken')) return [whole('bohle', p.halfExtents)];
  // Je zwei Sparren nebeneinander tragen die Schalung
  if (n.startsWith('sparren')) return [-1, 1].map((s) => at('bohle', s * 0.155, 0, 0, 0.17, 2 * b, 2 * c));
  const boards = 0.05, sides = (x > 0 ? RIGHT : LEFT) | (z > 1 ? FRONT : z < -1 ? BACK : 0);
  return [
    at('bohle', 0, boards / 2 - b, 0, 2 * a, boards, 2 * c),
    at('traufe', 0, boards / 2, 0, 2 * a, 2 * b - boards, 2 * c, { sides }),
    // Stehfalze des Kupferdachs
    ...[-1, 0, 1, 2].map((k) => at('falz', (k - 0.5) * 0.8, b + 0.02, 0, 0.022, 0.04, 2 * c)),
  ];
}

/** Gestrichene Tafel mit Rahmen und plastischem Buchstaben, hinten zwei Stuetzen */
function sign(p: PartDef): Element[] {
  const [a, b] = p.halfExtents, x = p.pos[0], letter = `buchstabe_${p.label!.toLowerCase()}` as ShapeId;
  const list = [at('tafel', 0, 0, 0.07, 2 * a, 2 * b, 0.1, { paint: 'paint' }), single(letter, 0, 0, 0.12, { paint: 'letter' })];
  for (const s of [-1, 1]) list.push(at('tafel', 0, s * (b - 0.035), 0.09, 2 * a, 0.07, 0.12, { paint: 'letter' }));
  if (Math.abs(x) > 1.8) list.push(at('tafel', Math.sign(x) * (a - 0.035), 0, 0.09, 0.07, 2 * b, 0.12, { paint: 'letter' }));
  for (const s of [-1, 1]) list.push(at('bohle', s * 0.3, -0.12, -0.05, 0.07, 2 * b - 0.24, 0.14));
  return list;
}

function furniture(p: PartDef): Element[] {
  const [a, b, c] = p.halfExtents;
  if (p.name.endsWith('akten')) {
    const h = (2 * b) / 5;
    return Array.from({ length: 5 }, (_, i) => at('tafel', 0, h * (i + 0.5) - b, 0, 0.29 - (i % 2) * 0.03, h * 0.94, 0.23 - (i % 3) * 0.015, { yaw: ((i * 37) % 11) / 50 - 0.1, paint: LEDGERS[i % 4] }));
  }
  if (p.name.endsWith('platte')) return [at('bohle', 0, 0.01, 0, 2 * a, 2 * b - 0.02, 2 * c), at('bohle', 0, -0.03, 0, 2 * a - 0.12, 0.04, 2 * c - 0.12)];
  // Wange mit zwei Schubladen
  return [whole('bohle', p.halfExtents), ...[-1, 1].map((s) => at('bohle', 0, s * 0.15, c + 0.008, 2 * a - 0.05, 0.25, 0.016)), ...[-1, 1].map((s) => at('falz', 0, s * 0.15, c + 0.025, 0.08, 0.015, 0.02))];
}

function house(p: PartDef): Element[] {
  const n = p.name;
  if (p.kind === 'stuetze') return pier(p);
  if (p.kind === 'schild') return sign(p);
  if (p.kind === 'dach') return roof(p);
  if (p.kind === 'moebel') return furniture(p);
  if (n.startsWith('thekenbrett')) {
    const [, b] = p.halfExtents, list = [whole('bohle', p.halfExtents)];
    if (n.endsWith('-r')) list.push(single('klingel', -0.35, b + 0.035, 0.05));
    else list.push(at('tafel', 0.3, b + 0.02, 0.02, 0.13, 0.04, 0.07, { paint: 'letter', yaw: 0.25 }), at('tafel', 0.31, b + 0.05, 0.02, 0.13, 0.02, 0.07, { paint: 'letter', yaw: 0.12 }));
    return list;
  }
  if (n.startsWith('theke')) return [whole('pfeiler', p.halfExtents)];
  return wall(p);
}

/** Verkleidung eines Bauteils in seinem Bauwerk. Statik und Treffer rechnen weiter mit dem Quader. */
export function outfit(building: BuildingId, p: PartDef): Element[] | null {
  return building === 'kassenhaus' ? house(p) : building === 'kristallpalast' ? hall(p) : dress(p);
}

/** Woraus die Bruchstuecke bestehen: Ziegel, verputzte Ziegel, Holz oder Eisen. `null` heisst Sandstein. */
export function core(building: BuildingId, p: PartDef): ShapeId | null {
  if (building === 'kristallpalast') return hallCore(p);
  if (building !== 'kassenhaus') return null;
  if (p.kind === 'dach' || p.material === 'holz') return 'bohle';
  if (p.kind === 'schild') return 'tafel';
  return p.kind === 'stuetze' || p.name.startsWith('theke') || p.pos[1] < 0.3 ? 'pfeiler' : 'wand';
}
