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
}

/** Quader mit Unterkante `bottom`, Massen in Metern */
export function box(name: string, x: number, bottom: number, z: number, w: number, h: number, d: number,
  opts: Partial<PartDef> = {}): PartDef {
  return {
    name, kind: 'mauer', material: 'stein', unit: null, row: null, toughness: 1,
    pos: [x, bottom + h / 2, z], halfExtents: [w / 2, h / 2, d / 2], ...opts,
  };
}

export const volume = (p: { halfExtents: Vec3 }) => 8 * p.halfExtents[0] * p.halfExtents[1] * p.halfExtents[2];
