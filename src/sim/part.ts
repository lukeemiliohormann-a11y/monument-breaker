export type Vec3 = readonly [number, number, number];
export type Material = 'stein' | 'holz' | 'eisen' | 'glas';
export type PartKind = 'stuetze' | 'mauer' | 'dach' | 'schild' | 'moebel' | 'figur';

export interface PartDef {
  name: string;
  kind: PartKind;
  material: Material;
  pos: Vec3;
  halfExtents: Vec3;
  /** Teile einer Einheit sind starr verbunden und fallen im Ganzen */
  unit: string | null;
  /** Stuetzenreihe; eine Einheit verteilt ihre Last erst auf Reihen, dann innerhalb der Reihe */
  row: string | null;
  /** Anteil an der Substanz im Verhaeltnis zum Volumen */
  toughness: number;
  /** Teile derselben Saeule: Nur eines gibt nach, der Rest stuerzt darueber */
  shaft?: string;
  /** Trommel statt Quader */
  round?: boolean;
  label?: string;
  /** Welcher Teil des Quaders wirklich Stoff ist: Hohle Saeulen und Gitter wiegen weniger, als ihr Umriss vermuten laesst */
  fill?: number;
  /** Schraeg liegendes Stueck eines Bogens in der Ebene quer zur z-Achse. Nur Anzeige, sonst zaehlt der Quader darum. */
  bend?: { turn: number; length: number; thick: number; out: number };
  /** Drehung um die Hochachse. Die lokale z-Achse zeigt dann nach (sin, cos). */
  yaw?: number;
  /** Platz in einem Ring aus Boegen: `at` zaehlt die Pfeiler, bei Einheiten den mittleren. `of` ist ihre Zahl. */
  ring?: { name: string; at: number; of: number };
  /** Bogenoeffnung von unten: Zahl, halbe Breite und Hoehe. Nur Anzeige, sonst zaehlt der volle Quader. */
  arch?: { half: number; high: number };
}

/** Quader mit Unterkante `bottom`, Massen in Metern */
export function box(name: string, x: number, bottom: number, z: number, w: number, h: number, d: number,
  opts: Partial<PartDef> = {}): PartDef {
  return {
    name, kind: 'mauer', material: 'stein', unit: null, row: null, toughness: 1,
    pos: [x, bottom + h / 2, z], halfExtents: [w / 2, h / 2, d / 2], ...opts,
  };
}

/** Halbe Ausdehnung laengs der Weltachsen */
export function reachOf({ halfExtents: [a, b, c], yaw }: Pick<PartDef, 'halfExtents' | 'yaw'>): Vec3 {
  if (!yaw) return [a, b, c];
  const s = Math.abs(Math.sin(yaw)), k = Math.abs(Math.cos(yaw));
  return [a * k + c * s, b, a * s + c * k];
}

/** Naechster Punkt eines Bauteils, auch eines gedrehten */
export function nearestOnPart({ pos: [px, py, pz], halfExtents: [a, b, c], yaw }: Pick<PartDef, 'pos' | 'halfExtents' | 'yaw'>, at: Vec3): Vec3 {
  const clip = (v: number, h: number) => Math.max(-h, Math.min(h, v));
  if (!yaw) return [px + clip(at[0] - px, a), py + clip(at[1] - py, b), pz + clip(at[2] - pz, c)];
  const s = Math.sin(yaw), k = Math.cos(yaw), dx = at[0] - px, dz = at[2] - pz;
  const u = clip(dx * k - dz * s, a), w = clip(dx * s + dz * k, c);
  return [px + u * k + w * s, py + clip(at[1] - py, b), pz - u * s + w * k];
}

export const volume = (p: { halfExtents: Vec3 }) => 8 * p.halfExtents[0] * p.halfExtents[1] * p.halfExtents[2];

/** Kann das Bauteil ueberhaupt naeher als `r` sein? Schneller Vorabtest ueber die umschriebene Kugel. */
export function within({ pos: [x, y, z], halfExtents: [a, b, c] }: Pick<PartDef, 'pos' | 'halfExtents'>, at: Vec3, r: number) {
  const dx = at[0] - x, dy = at[1] - y, dz = at[2] - z;
  return dx * dx + dy * dy + dz * dz <= (Math.sqrt(a * a + b * b + c * c) + r) ** 2;
}
