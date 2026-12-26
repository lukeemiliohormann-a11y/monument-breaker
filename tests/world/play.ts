import balance from '../../src/data/balance.json';
import { Economy, type BuildingId, type ItemId } from '../../src/sim/Economy';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { Session } from '../../src/world/Session';
import { Bot } from './bot';
import { counted } from './helpers';

/** Laesst den Bot ein Bauwerk in beschleunigter Zeit abtragen und misst dabei */
export async function playBot(building: BuildingId, seed: number, shops = true, economy = new Economy(), pool?: readonly ItemId[]) {
  await initPhysics();
  const s = new Session(building, seed, economy), bot = new Bot(s, shops, pool);
  const total = s.sim.def.substance;
  const time = { schlagen: 0, sammeln: 0, verkaufen: 0, fahren: 0 };
  const by: Record<string, number> = {};
  let earned = -1, collapse = -1, bodies = 0, worst = 0, done = -1, stepMs = 0, income = 0, moved = 0, mark = '', event = 0, quiet = 0, lull = 0, buys = 0;
  while (s.sim.time < 60 * 120 && done < 0) {
    const input = bot.input();
    const t = performance.now();
    s.step(input);
    stepMs = Math.max(stepMs, performance.now() - t);
    time[bot.goal] += 1 / 60;
    const now = [s.sim.ledger.sold, s.sim.ledger.backpack, s.sim.ledger.standing, s.loader?.load ?? 0].join();
    if (now !== mark) { mark = now; moved = s.sim.time; }
    if (s.sim.time - moved > 60) break;
    const happened = () => { if (s.sim.time - event > quiet) { quiet = s.sim.time - event; lull = event; } event = s.sim.time; };
    if (bot.bought.length > buys) { buys = bot.bought.length; happened(); }
    for (const e of s.drain()) {
      // Ein Kauf, ein Meilenstein, ein Bruch oder ein Sturz: darauf wartet der Spieler
      if (e.type === 'milestone' || e.type === 'break' || e.type === 'release' || e.type === 'done') happened();
      if (e.type === 'release' && e.roof && collapse < 0) collapse = s.sim.time;
      if (e.type === 'sell') { income += e.gain; by[e.by] = (by[e.by] ?? 0) + e.amount; }
      if (e.type === 'done') done = s.sim.time;
    }
    if (earned < 0 && income >= balance.nodes.fester_griff.price) earned = s.sim.time;
    bodies = Math.max(bodies, s.physics.dynamicCount());
    worst = Math.max(worst, Math.abs(counted(s).total - total) / total);
  }
  console.log(`${building} Seed ${seed}${shops ? '' : ' ohne Kaeufe'}: erstes Geld ${earned.toFixed(1)} s, Einsturz ${collapse.toFixed(0)} s, fertig ${(done / 60).toFixed(1)} min, `
    + `verdient ${income.toFixed(0)}, Kaeufe ${bot.bought.length}, Koerper ${bodies}, laengste Ruhe ${(quiet / 60).toFixed(1)} min ab ${(lull / 60).toFixed(1)} min, laengster Schritt ${stepMs.toFixed(1)} ms, `
    + Object.entries(time).map(([k, v]) => `${k} ${v.toFixed(0)} s`).join(', ') + ' | ' + Object.entries(by).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  if (done < 0) console.log('haengt', bot.goal, s.player.pos, { ...s.sim.ledger }, s.sim.graph.parts.filter((p) => s.sim.graph.isStanding(p.id)).map((p) => p.name).slice(0, 20).join(' '));
  return { session: s, by, bought: bot.bought, earned, collapse, bodies, worst, done, stepMs, income, quiet };
}
