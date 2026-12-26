import balance from './data/balance.json';
import { Economy, type BuildingId, type ToolId } from './sim/Economy';
import { EVENING, GREY, MAYDAY, MORNING, type Look } from './view/looks';
import { IDLE, Session, STEP } from './world/Session';

/** `?probe=1` zeigt das Tor und `kassenhaus` das Kassenhaus wie im Spiel, `alt` und `alt-kassenhaus` das fruehere Aussehen ohne Aufnahmen, `grau` das Tor in Grau, `kristallpalast` den Palast wie im Spiel und `kristall` sein neues Aussehen vor der Freigabe. Fehlt im Build. */
export function preview(which: string | null): { session: Session; looks: Partial<Record<BuildingId, Look>> } {
  if (which === 'leuchtturm') return { session: lighthouse(), looks: {} };
  if (which === 'kristall') return { session: palace(), looks: { kristallpalast: MAYDAY } };
  if (which === 'kristallpalast') return { session: palace(), looks: {} };
  if (which?.endsWith('kassenhaus')) return { session: ticketHouse(), looks: which.startsWith('alt') ? { kassenhaus: MORNING } : {} };
  return { session: gate(), looks: which === 'grau' ? { brandenburger_tor: GREY } : which === 'alt' ? { brandenburger_tor: EVENING } : {} };
}

/** Ein frisches Kassenhaus, aber schon mit allem Werkzeug */
function ticketHouse() {
  const economy = new Economy();
  economy.tools = Object.keys(balance.tools) as ToolId[];
  return new Session('kassenhaus', 7, economy);
}

/** Ein frischer Leuchtturm mit allem Werkzeug, einem Lastkahn und der Fallrichtung */
function lighthouse() {
  const economy = new Economy();
  economy.building = 2;
  economy.tools = Object.keys(balance.tools) as ToolId[];
  Object.assign(economy.levels, { statikblick: 1, fallrichtung: 1, lastkahn: 4 });
  return new Session('leuchtturm', 7, economy);
}

/** Ein frischer Kristallpalast mit allem Werkzeug, zwei Muldenkippern und schwingendem Glas */
function palace() {
  const economy = new Economy();
  economy.building = 3;
  economy.tools = Object.keys(balance.tools) as ToolId[];
  Object.assign(economy.levels, { statikblick: 1, muldenkipper: 4, resonanz: 3, schwerer_aufprall: 3 });
  return new Session('kristallpalast', 7, economy);
}

/** die zweite Saeule von links ist heil, die dritte rissig, die rechte zerbrochen. */
function gate() {
  const economy = new Economy();
  economy.building = 1;
  economy.tools = Object.keys(balance.tools) as ToolId[];
  const session = new Session('brandenburger_tor', 7, economy);
  const { sim, heaps } = session, { parts } = sim.graph;
  /** Traegt einen Anteil bis zur Bruchschwelle ab, unten am meisten. Der Abraum ist schon verkauft. */
  const wear = (shaft: string, bottom: number, perMetre: number) => {
    for (const p of parts) if (p.shaft === shaft) sim.hurt(p.id, p.maxHp * (1 - balance.statics.breakAt) * Math.max(0, bottom - p.pos[1] * perMetre));
  };
  wear('v2', 0.42, 0.05);
  wear('v5', 0.9, 0.01);
  sim.ledger.move('heaps', 'sold', sim.ledger.heaps);
  session.breakPart(parts.find((p) => p.name === 'saeule-v5-1')!.id);
  for (let i = 0; i < 8 / STEP; i++) session.step(IDLE);
  session.drain();
  heaps.recheck();
  session.player.teleport([-6.5, 0, 14]);
  session.view = { yaw: 0, pitch: 0.12 };
  return session;
}
