import balance from '../../data/balance.json';
import { box, volume, type Material, type PartDef } from '../part';

export const FOOT = 0.3048;
/** Alles steht im 24-Fuss-Raster. `span` ist die halbe Breite des Querschiffs, `bays` die Zahl der Felder ueber die Tiefe von 408 Fuss. */
export const PALAST = { module: 24 * FOOT, bays: 17, span: 36 * FOOT, wide: 60 * FOOT, spring: 72 * FOOT, crown: 108 * FOOT } as const;
const M = PALAST.module, IN = PALAST.span, OUT = PALAST.wide, FRAMES = PALAST.bays + 1;
/** Oberkante der Traeger je Geschoss, 23, 43 und 63 Fuss. Die Traeger sind 3 Fuss hoch. */
export const DECKS = [23 * FOOT, 43 * FOOT, 63 * FOOT] as const;
const GIRDER = 3 * FOOT;
/** Glas und Bretter enden knapp unter dem Traeger und tragen nichts */
const GAP = 0.05;

type Group = keyof typeof balance.buildings.kristallpalast.shares;
/** Zwischen den Achsen 7 und 10 kreuzt das 72 Fuss breite Hauptschiff ohne Stuetzen */
const crossing = (bay: number) => bay >= 7 && bay <= 9;
const frameZ = (k: number) => (k - PALAST.bays / 2) * M;

/**
 * Querschiff des Kristallpalasts von 1851 samt den beiden 24 Fuss breiten Seitengaengen, ueber die ganze Tiefe des Baus.
 * Die Laengsfluegel sind schon abgetrennt und stehen als Kulisse daneben. Masse und Quellen: docs/references/dimensions.md
 */
export function buildKristallpalast(): PartDef[] {
  const list: { group: Group; tons: number; part: PartDef }[] = [];
  /** Hohle Saeulen, Gitter und Sprossen wiegen viel weniger als ihr Quader, deshalb steht das Gewicht in Tonnen dabei */
  const put = (group: Group, tons: number, part: PartDef) => {
    const material: Material = group === 'brunnen' ? part.material : group;
    list.push({ group, tons, part: { ...part, material, fill: tons / (volume(part) * balance.physics.density[material]) } });
  };
  const LINES = [['aussen-l', -OUT], ['innen-l', -IN], ['innen-r', IN], ['aussen-r', OUT]] as const;

  // Saeulen: unten 20 Fuss bis zum Traeger, darueber zweimal 17 Fuss
  const foot = (s: number) => (s ? DECKS[s - 1] : 0);
  const column = (name: string, x: number, k: number, s: number) =>
    put('eisen', s ? 0.5 : 0.6, box(`saeule-${name}-${s}`, x, foot(s), frameZ(k), 0.3, DECKS[s] - GIRDER - foot(s), 0.3, { kind: 'stuetze', row: `achse-${k}`, round: true }));
  for (const [line, x] of LINES) for (let k = 0; k < FRAMES; k++) if (k !== 8 && k !== 9) for (let s = 0; s < 3; s++) column(`${line}-${k}`, x, k, s);

  // Laengstraeger von Achse zu Achse. Ueber dem Hauptschiff liegt nur oben einer, 72 Fuss weit gespannt.
  for (const [line, x] of LINES) for (let s = 0; s < 3; s++) for (let b = 0; b < PALAST.bays; b++) {
    if (crossing(b)) continue;
    put('eisen', 0.6, box(`traeger-${line}-${b}-${s}`, x, DECKS[s] - GIRDER, frameZ(b) + M / 2, 0.2, GIRDER, M));
  }
  for (const [line, x] of LINES) put('eisen', 4, box(`fachwerk-${line}`, x, DECKS[2] - GIRDER, 0, 0.3, GIRDER, 3 * M));

  for (const [side, s] of [['l', -1], ['r', 1]] as const) {
    const mid = s * 2 * M, wide = M - 0.2;
    for (let k = 0; k < FRAMES; k++) if (k !== 8 && k !== 9) for (let d = 0; d < 2; d++) put('eisen', 0.55, box(`riegel-${side}-${k}-${d}`, mid, DECKS[d] - GIRDER, frameZ(k), wide, GIRDER, 0.2));
    for (let b = 0; b < PALAST.bays; b++) {
      if (crossing(b)) continue;
      const z = frameZ(b) + M / 2;
      put('holz', 1.6, box(`galerie-${side}-${b}`, mid, DECKS[0], z, M - 0.32, 0.15, M - 0.04, { kind: 'dach' }));
      // Aussen steht Glas nur dort, wo kein Nachbarschiff anschliesst: ganz oben ueberall, im ersten Stock an den niedrigen Enden
      for (const d of [1, 2]) if (d === 2 || b < 4 || b > 12) put('glas', 0.7, box(`wand-${side}-${b}-${d}`, s * OUT, DECKS[d - 1], z, 0.1, DECKS[d] - GIRDER - GAP - DECKS[d - 1], M - 0.32));
    }
  }

  // Je Achse ein starres Joch: flaches Dach ueber den Gaengen, Bogenbinder und das Glas bis zur halben Entfernung der Nachbarn
  const R = PALAST.span, steps = 6;
  for (let k = 0; k < FRAMES; k++) {
    const u = { unit: `joch-${k}` } as const, lo = k ? -M / 2 : 0, hi = k < PALAST.bays ? M / 2 : 0, z = frameZ(k) + (lo + hi) / 2, d = hi - lo, share = d / M;
    for (const [side, s] of [['l', -1], ['r', 1]] as const) {
      put('holz', 2.2 * share, box(`flachdach-${side}-${k}`, s * (IN + OUT) / 2, DECKS[2], z, OUT - IN + 0.2, 0.3, d, { ...u, kind: 'dach' }));
      put('holz', 0.3, box(`fuss-${side}-${k}`, s * IN, DECKS[2] + 0.3, frameZ(k), 0.46, PALAST.spring - DECKS[2] - 0.3, 0.2, u));
      put('holz', 0.5 * share, box(`jalousie-${side}-${k}`, s * (IN + 0.3), DECKS[2] + 0.3, z, 0.1, PALAST.spring - DECKS[2] - 0.3, d, u));
    }
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI, b = ((i + 1) / steps) * Math.PI, xs = [Math.cos(a) * R, Math.cos(b) * R], ys = [Math.sin(a) * R, Math.sin(b) * R];
      // Die Quader ueberlappen seitlich, damit jedes Stueck auf der Rippe darunter liegt. Scheiben ruhen auf Rippen, nie auf Scheiben.
      const y0 = Math.min(...ys), h = Math.max(...ys) - y0, x = (xs[0] + xs[1]) / 2, w = Math.abs(xs[0] - xs[1]) + 0.3;
      const bend = (thick: number, out: number) => ({ turn: (a + b) / 2 - Math.PI / 2, length: 2 * (R + out) * Math.sin((b - a) / 2), thick, out });
      put('holz', 0.35, box(`rippe-${k}-${i}`, x, PALAST.spring + y0, frameZ(k), w, h, 0.2, { ...u, kind: 'dach', bend: bend(0.46, -0.25) }));
      put('glas', 0.75 * share, box(`dachglas-${k}-${i}`, x, PALAST.spring + y0, z, w, h, d, { ...u, kind: 'dach', bend: bend(0.1, 0.05) }));
    }
  }

  // Beide Giebel: unten Bretter und in der Mitte der Eingang, darueber Glas, im Halbkreis das Faecherwerk
  for (const [end, e] of [['n', -1], ['s', 1]] as const) {
    const z = e * PALAST.bays * M / 2;
    for (let s = 0; s < 3; s++) {
      for (const [side, x] of [['l', -M / 2], ['r', M / 2]] as const) column(`giebel-${end}${side}`, x, e < 0 ? 0 : FRAMES - 1, s);
      for (const i of [-1, 0, 1]) put('eisen', 0.55, box(`giebeltraeger-${end}-${s}-${i}`, i * M, DECKS[s] - GIRDER, z, i ? M - 0.1 : M, GIRDER, 0.2));
      for (const i of [-2, -1, 0, 1, 2]) {
        if (s === 0 && i === 0) continue;
        put(s ? 'glas' : 'holz', s ? 0.7 : 0.8, box(`giebelfeld-${end}-${s}-${i}`, i * M, foot(s), z, M - 0.32, DECKS[s] - GIRDER - GAP - foot(s), 0.1));
      }
    }
    for (const i of [-1, 0, 1]) put('glas', 0.4, box(`giebelband-${end}-${i}`, i * M, DECKS[2], z + e * 0.1, M - 0.04, PALAST.spring - DECKS[2], 0.1));
    for (const [side, s] of [['l', -1], ['r', 1]] as const) put('glas', 1.4, box(`faecher-${end}-${side}`, s * R / 2, PALAST.spring, z + e * 0.1, R - 0.04, R - 0.6, 0.1, { label: `faecher-${side}` }));
  }

  // Oslers Brunnen aus vier Tonnen Glas, 27 Fuss hoch
  const tiers: [number, number, number, 'glas' | 'stein'][] = [[7.3, 0.6, 9, 'stein'], [2, 2.2, 1.4, 'glas'], [2.6, 0.35, 0.8, 'glas'], [1.1, 2.1, 0.8, 'glas'], [1.6, 0.3, 0.4, 'glas'], [0.6, 27 * FOOT - 5.55, 0.6, 'glas']];
  tiers.reduce((y, [w, h, tons, material], i) => { put('brunnen', tons, box(`brunnen-${i}`, 0, y, 0, w, h, w, { material, round: true, kind: 'moebel' })); return y + h; }, 0);

  const total = (g: Group) => list.reduce((a, p) => a + (p.group === g ? p.tons : 0), 0);
  const sums = { eisen: total('eisen'), glas: total('glas'), holz: total('holz'), brunnen: total('brunnen') };
  return list.map(({ group, tons, part }) => ({ ...part, toughness: (balance.buildings.kristallpalast.shares[group] * tons) / (sums[group] * volume(part)) }));
}
