import balance from '../../data/balance.json';
import { box, volume, type PartDef } from '../part';

/**
 * Grundmasse nach Platner. `ring` sind Tiefen unter der Aussenkante: Wand, zweiter und dritter Pfeilerring, Sitzstufen bis zum Podium.
 * `floors` sind die Oberkanten der drei Bogengeschosse und der Attika.
 */
export const KOLOSSEUM = {
  a: 94, b: 78, bays: 80, pier: 2.4, deep: 2.7, spring: 4.95, open: 2.1,
  floors: [10.5, 22, 33.45, 48.5], sill: 1.95,
} as const;
const K = KOLOSSEUM, SECTORS = K.bays / 2;
type Group = keyof typeof balance.buildings.kolosseum.shares;

/** Punkt auf der Ellipse `d` Meter innerhalb der Aussenkante, mit der Drehung nach aussen */
interface Spot { x: number; z: number; yaw: number }

/** 80 Pfeilerachsen in gleichem Abstand auf der Mittellinie der Aussenwand. Die Achsen des Baus laufen durch Boegen. */
const AXES = (() => {
  const a = K.a - K.deep / 2, b = K.b - K.deep / 2, fine = 20_000, at = [0];
  const p = (i: number) => { const t = (i / fine) * 2 * Math.PI; return [a * Math.cos(t), b * Math.sin(t)]; };
  for (let i = 1; i <= fine; i++) at.push(at[i - 1] + Math.hypot(p(i)[0] - p(i - 1)[0], p(i)[1] - p(i - 1)[1]));
  return (k: number) => {
    const want = (((((k + 0.5) / K.bays) % 1) + 1) % 1) * at[fine];
    let lo = 0, hi = fine;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] < want) lo = m; else hi = m; }
    return ((lo + (want - at[lo]) / (at[hi] - at[lo])) / fine) * 2 * Math.PI;
  };
})();
/** `k` zaehlt Pfeilerachsen und darf dazwischen liegen. Jede Achse laeuft senkrecht zur Aussenwand nach innen, am Podium zur Arena hin. */
export function spot(k: number, d: number): Spot {
  const t = AXES(k), a = K.a - d, b = K.b - d;
  const nx = Math.cos(t) / a, nz = Math.sin(t) / b;
  return { x: a * Math.cos(t), z: b * Math.sin(t), yaw: Math.atan2(nx, nz) };
}

/**
 * Das Kolosseum im Zustand von etwa 80 n. Chr.: Aussenwand, zwei weitere Pfeilerringe, Keilwaende und Sitzstufen.
 * Ein Streifen der Aussenwand reicht ueber zwei Boegen und steht auf drei Pfeilern. Quellen und Vereinfachungen: docs/references/dimensions.md
 */
export function buildKolosseum(): PartDef[] {
  const list: { group: Group; part: PartDef }[] = [];
  const put = (group: Group, name: string, { x, z, yaw }: Spot, bottom: number, w: number, h: number, d: number, opts: Partial<PartDef> = {}) =>
    list.push({ group, part: box(name, x, bottom, z, w, h, d, { yaw, ...opts }) });
  /** Quader zwischen zwei Achsen, von Tiefe `d0` bis `d1`. Er ist so lang, wie er innen hineinpasst, und liegt an der Sehne. */
  const wall = (group: Group, name: string, k0: number, k1: number, d0: number, d1: number, bottom: number, h: number, opts: Partial<PartDef> = {}) => {
    const p = spot(k0, d1), q = spot(k1, d1), o = spot(k0, d0), r = spot(k1, d0);
    const mid = { x: (p.x + q.x + o.x + r.x) / 4, z: (p.z + q.z + o.z + r.z) / 4 }, yaw = Math.atan2(o.x + r.x - p.x - q.x, o.z + r.z - p.z - q.z);
    put(group, name, { ...mid, yaw }, bottom, Math.hypot(p.x - q.x, p.z - q.z) - 0.02, h, d1 - d0, opts);
  };
  const share = (w: number, h: number, high: number) => 1 - (2 * K.open * (high - K.open) + (Math.PI * K.open ** 2) / 2) / (w * h);
  /** Bogenfeld: unten offen, `high` hoch */
  const arch = (group: Group, name: string, k: number, d0: number, d1: number, bottom: number, h: number, high: number, opts: Partial<PartDef>) =>
    wall(group, name, k, k + 1, d0, d1, bottom, h, { ...opts, arch: { half: K.open, high }, fill: share(6.4, h, high) });
  const [L1, L2, L3, L4] = K.floors;
  /** Wo die Raenge aneinanderstossen. Neben den vier Achsen ruecken sie ein halbes Bogenfeld weg, damit der Gang zur Arena frei bleibt. */
  const seam = (k: number) => (k % 20 ? k : k + 0.5);

  for (let i = 0; i < K.bays; i++) {
    const ring = (name: string) => ({ kind: 'stuetze', row: `ring-${name}`, ring: { name, at: i, of: K.bays } }) as const;
    put('pfeiler', `pfeiler-a-${i}`, spot(i, K.deep / 2), 0, K.pier, K.spring, K.deep, ring('a'));
    put('pfeiler', `pfeiler-b-${i}`, spot(i, 9.7), 0, 2.1, K.spring, 2.4, ring('b'));
    put('pfeiler', `pfeiler-c-${i}`, spot(i, 16.4), 0, 1.8, L1, 2, ring('c'));
  }

  for (let j = 0; j < SECTORS; j++) {
    const k = 2 * j, ring = (name: string) => ({ name, at: k + 1, of: K.bays });
    // Aussenwand: drei Bogengeschosse, jedes etwas duenner als das untere, darueber die geschlossene Attika
    const a = { unit: `aussen-${j}`, ring: ring('a') } as const;
    for (const s of [0, 1]) arch('aussen', `bogen-a-${k + s}-0`, k + s, 0, K.deep, K.spring, L1 - K.spring, K.open, a);
    ([[1, L1, 6.45, L2, 2.4], [2, L2, 6.4, L3, 2.1]] as const).forEach(([s, floor, high, top, deep]) => {
      const spring = floor + K.sill + high - K.open, half = K.pier / 4 / 6.66;
      put('aussen', `pfeiler-a-${k}r-${s}`, spot(k + half, deep / 2), floor, K.pier / 2 - 0.02, spring - floor, deep, a);
      put('aussen', `pfeiler-a-${k + 1}-${s}`, spot(k + 1, deep / 2), floor, K.pier, spring - floor, deep, a);
      put('aussen', `pfeiler-a-${k + 2}l-${s}`, spot(k + 2 - half, deep / 2), floor, K.pier / 2 - 0.02, spring - floor, deep, a);
      for (const n of [0, 1]) arch('aussen', `bogen-a-${k + n}-${s}`, k + n, 0, deep, spring, top - spring, K.open, a);
    });
    for (const n of [0, 1]) wall('aussen', `attika-${k + n}`, k + n, k + n + 1, 0, 1.8, L3, L4 - L3, a);

    // Zweiter Ring: unten Pfeiler und Boegen, darueber eine Bogenwand bis zum obersten Rang
    const b = { unit: `mitte-${j}`, ring: ring('b') } as const;
    for (const n of [0, 1]) {
      arch('gaenge', `bogen-b-${k + n}-0`, k + n, 8.5, 10.9, K.spring, L1 - K.spring, K.open, b);
      arch('gaenge', `bogen-b-${k + n}-1`, k + n, 8.8, 10.6, L1, L2 - L1, 6.45, b);
    }
    // Dritter Ring: Pfeiler, darueber geschlossen
    wall('gaenge', `innenwand-${j}`, k, k + 2, 15.7, 17.4, L1, L2 - L1, { unit: `innen-${j}`, ring: ring('c') });

    // Gewoelbe der Umgaenge liegen auf den Absaetzen der Ringe
    const flat = { kind: 'dach' } as const;
    wall('gaenge', `gewoelbe-ab-${j}-1`, k, k + 2, 2.4, 8.8, L1, 0.8, flat);
    wall('gaenge', `gewoelbe-ab-${j}-2`, k, k + 2, 2.1, 9.1, L2, 0.8, flat);
    wall('gaenge', `gewoelbe-bc-${j}-1`, k, k + 2, 10.6, 15.7, L1, 0.8, flat);
    wall('raenge', `oberrang-${j}`, k, k + 2, 9.4, 17.4, L2, 4, flat);

    // Keilwaende tragen die mittleren Raenge. Jede Stufe liegt auf zwei Waenden.
    const wide = 1.6;
    for (const [n, d0, d1, h, name] of [[1, 17.5, 27, 17.5, 'd'], [0, 27, 36, 12.5, 'e']] as const) {
      put('raenge', `keilwand-${j}-${n}`, spot(seam(k), (d0 + d1) / 2), 0, wide, h, d1 - d0 - 0.1, { ring: ring(name) });
      wall('raenge', `rang-${j}-${n}`, seam(k), seam(k + 2), d0, d1 - 0.05, h, 2.5, flat);
    }
    // Die unteren Raenge sind massiv. An den vier Achsen fehlen sie, dort liegen die Eingaenge zur Arena.
    if (j % 10 !== 9) {
      wall('raenge', `unterrang-${j}-0`, seam(k), seam(k + 2), 36.05, 43.5, 0, 9, { ring: ring('f') });
      wall('raenge', `unterrang-${j}-1`, seam(k), seam(k + 2), 43.55, 51, 0, 4.5, { ring: ring('g') });
    }
  }

  const tons = (p: PartDef) => volume(p) * (p.fill ?? 1), sums: Record<string, number> = {};
  for (const { group, part } of list) sums[group] = (sums[group] ?? 0) + tons(part);
  return list.map(({ group, part }) => ({ ...part, toughness: (balance.buildings.kolosseum.shares[group] * tons(part)) / (sums[group] * volume(part)) }));
}
