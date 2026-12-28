import type { ItemId, ToolId } from '../sim/Economy';
import type { Material, Vec3 } from '../sim/part';

export type WorldEvent =
  | { type: 'swing' }
  | { type: 'hit'; part: number; pos: Vec3; normal: Vec3; material: Material; damage: number; substance: number; weak: boolean; crit: boolean; power: number; tool: ToolId }
  /** Der Spieler zerschlaegt Schutt. `left` ist, was vom Haufen noch da ist. */
  | { type: 'smash'; pos: Vec3; amount: number; gain: number; left: number; power: number; tool: ToolId }
  | { type: 'neighbour'; part: number; pos: Vec3; material: Material; substance: number }
  | { type: 'crew'; pos: Vec3; material: Material }
  | { type: 'buy'; id: ItemId }
  | { type: 'cracked'; part: number; pos: Vec3; material: Material }
  | { type: 'crack'; part: number; pos: Vec3 }
  | { type: 'break'; part: number; pos: Vec3; half: Vec3; material: Material }
  /** Eine Scheibe zerspringt. Glas wird nie zum Koerper, sein Schutt faellt gleich als Haufen. */
  | { type: 'shatter'; part: number; pos: Vec3; half: Vec3 }
  | { type: 'crush'; part: number; name: string; pos: Vec3; half: Vec3; material: Material }
  | { type: 'release'; body: number; pos: Vec3; mass: number; parts: number; roof: boolean; share: number; half: Vec3 }
  /** Ein Einsturz in Folge. `record`: so lang war an diesem Bauwerk noch keine Kette. */
  | { type: 'combo'; count: number; factor: number; record: boolean }
  | { type: 'chain'; tier: number; share: number }
  /** first: erster Bodenkontakt eines noch ganzen Verbands */
  | { type: 'impact'; pos: Vec3; half: Vec3; mass: number; speed: number; roof: boolean; first: boolean; substance: number }
  | { type: 'land'; pos: Vec3; speed: number; size: number; material: Material; copper: boolean }
  | { type: 'settle'; pos: Vec3; size: number; copper: boolean }
  /** Die Quadriga reisst beim Aufschlag vom Gebaelk ab */
  | { type: 'torn'; pos: Vec3; figures: number }
  | { type: 'pickup'; amount: number }
  | { type: 'full' }
  /** `by` sagt, wer verkauft hat; nur der Spieler steht selbst an der Rutsche */
  | { type: 'sell'; amount: number; gain: number; by: 'spieler' | 'roboter' | 'schlauch' | 'band' | 'radlader' | 'kelle' | 'kahn' | 'kipper' | 'einsturz' | 'brocken'; pos: Vec3 }
  /** Dynamit klebt, zuendet, die Panzerfaust feuert, etwas geht hoch */
  | { type: 'plant'; pos: Vec3 }
  | { type: 'ignite'; pos: Vec3; count: number }
  | { type: 'launch'; pos: Vec3; dir: Vec3 }
  | { type: 'blast'; pos: Vec3; radius: number; tool: ToolId; hits: number; damage: number; crit: boolean;
      /** Nachbeben, Streubombe oder Wurf eines Lehrlings: kleiner als der eigentliche Knall */
      echo: boolean }
  /** Erschuetterung, die Nachbarteile trifft */
  /** Der Meissel eines Abbruchbaggers trifft */
  | { type: 'chisel'; part: number; pos: Vec3 }
  /** Ein Pfeiler am Ring bekommt den Schub der Boegen nur noch von einer Seite */
  | { type: 'thrust'; part: number; pos: Vec3 }
  | { type: 'wave'; pos: Vec3; radius: number }
  /** Der Radlader faehrt gegen etwas. `part` ist -1, wenn es nicht zum Bauwerk gehoert. */
  | { type: 'ram'; pos: Vec3; force: number; part: number }
  | { type: 'enter'; on: boolean }
  /** Ein Roboter hat geladen */
  | { type: 'grab'; pos: Vec3 }
  | { type: 'jump' }
  | { type: 'step' }
  | { type: 'milestone'; step: number; gain: number }
  | { type: 'done' }
  /** Der Spieler ist durch das offene Parktor gegangen */
  | { type: 'leave' };
