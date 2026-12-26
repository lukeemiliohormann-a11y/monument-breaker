import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import type { Session } from '../../src/world/Session';
import type { BuildingId, NodeId } from '../../src/sim/Economy';
import { Crew } from '../../src/world/Crew';
import { advance, counted, partId, start } from './helpers';

const heap = (s: Session, at: readonly [number, number, number], amount: number) => { s.sim.ledger.move('standing', 'heaps', amount); s.heaps.add(at, amount, -1); };
const gate = async (levels: Partial<Record<NodeId, number>>) => {
  const s = await start(1, 'brandenburger_tor');
  s.sim.economy.building = 1;
  Object.assign(s.sim.economy.levels, levels);
  return s;
};

describe('Raeumroboter bleiben nicht stehen, solange Schutt da ist', () => {
  it.each([0, 1, 4])('holen auch, was zwischen den Saeulensockeln liegt (Ladeflaeche %d)', async (ladeflaeche) => {
    const s = await gate({ raeumroboter: 3, ladeflaeche, werkstatt_niveau: 25 });
    s.player.teleport([30, 0, 28]);
    heap(s, [-4, 0.5, 4.2], 60);
    advance(s, 90);
    expect(s.sim.ledger.sold).toBeGreaterThan(ladeflaeche ? 59.9 : 30);
  });
});

describe('Foerderband und Roboter', () => {
  it('Roboter laden aufs naechste Band ab, statt bis zur Rutsche zu fahren', async () => {
    const s = await gate({ raeumroboter: 1, foerderband: 5, werkstatt_niveau: 25 }), b = s.belts()[0];
    s.player.teleport([30, 0, 28]);
    const away = b.reach + 3;
    heap(s, [b.chute[0] + away, 0, -11], 200);
    let onBelt = 0, near = Infinity;
    advance(s, 60, {}, () => {
      onBelt = Math.max(onBelt, s.heaps.flying.filter((c) => c.way === 'band').length);
      for (const r of s.fleet.list) if (r.task === 'kippen') near = Math.min(near, Math.hypot(r.pos[0] - b.chute[0], r.pos[2] - b.chute[2]));
    });
    expect(onBelt).toBeGreaterThan(0);
    expect(s.sim.ledger.sold, 'mehr als eine Ladung').toBeGreaterThan(s.sim.economy.robotLoad() * 1.5);
    expect(near, 'kippt fern der Rutsche').toBeGreaterThan(balance.robot.dumpReach + 2);
    expect(Math.abs(counted(s).heaps - s.sim.ledger.heaps)).toBeLessThan(0.01);
  });
  it('viele kleine Haufen bremsen das Band nicht', async () => {
    const s = await gate({ foerderband: 3, werkstatt_niveau: 25 }), b = s.belts()[0];
    s.player.teleport([30, 0, 28]);
    for (let i = 0; i < 60; i++) heap(s, [b.chute[0] + 1 + (i % 6) * 1.1, 0, b.chute[2] - 1 - Math.floor(i / 6) * 0.9], 6);
    advance(s, 8);
    expect(s.sim.ledger.sold).toBeGreaterThan(s.sim.economy.beltRate() * 0.6 * Math.min(8, 360 / s.sim.economy.beltRate()));
  });
});

describe('Lehrlinge', () => {
  it('schlagen an dem Teil mit, das der Spieler bearbeitet, und lassen ihm den Einsturz', async () => {
    const s = await gate({ erster_lehrling: 4, werkstatt_niveau: 25 }), id = partId(s, 'saeule-v3-0'), p = s.sim.graph.parts[id];
    s.player.teleport([p.pos[0], 0, p.pos[2] + p.halfExtents[2] + 1.2]);
    let own = 0, collapse = 0;
    const look = () => { for (const e of s.drain()) { if (e.type === 'hit') own += e.damage; if (e.type === 'release' || e.type === 'crack') collapse++; } };
    advance(s, 2, { attack: true }, look);
    const struck = s.sim.graph.parts.filter((q) => q.shaft && q.hp < q.maxHp).map((q) => q.id);
    expect(struck.length).toBeGreaterThan(0);
    advance(s, balance.crew.join - 3, {}, look);
    expect(s.crew.list.filter((a) => struck.includes(a.target)).length, 'stehen an der Saeule').toBeGreaterThan(1);
    const lost = s.sim.graph.parts.filter((q) => q.shaft).reduce((a, q) => a + q.maxHp - q.hp, 0);
    expect(lost).toBeGreaterThan(own * 1.5);
    advance(s, 200, {}, look);
    expect(collapse).toBe(0);
  });
  it.each(['kassenhaus', 'brandenburger_tor', 'leuchtturm', 'kristallpalast', 'kolosseum'] as BuildingId[])('loesen auch voll ausgebaut selbst keinen Einsturz aus: %s', async (building) => {
    const s = await start(1, building), { economy, graph } = s.sim;
    economy.building = balance.buildings[building].index;
    Object.assign(economy.levels, { erster_lehrling: 6, eingespielt: 8, abbruchroboter: 6, ausbildung: 4, werkstatt_niveau: 150 });
    // Die am staerksten belasteten Teile, die etwas tragen
    const loaded = graph.parts.filter((p) => p.row !== null).sort((a, b) => graph.stress(b.id) - graph.stress(a.id)).slice(0, 3);
    let collapse = 0, hits = 0;
    for (const p of loaded) {
      const crew = new Crew(s.sim, [p.pos[0] + 2, 0, p.pos[2] + 2]);
      const help = s as unknown as { crew: Crew; work: { part: number; time: number; from: number[] } | null };
      help.crew = crew;
      s.player.teleport([p.pos[0] + p.halfExtents[0] + 1.5, 0, p.pos[2]]);
      help.work = { part: p.id, time: s.sim.time, from: [...s.player.pos] };
      advance(s, balance.crew.join, {}, () => { for (const e of s.drain()) { if (e.type === 'release' || e.type === 'crack') collapse++; if (e.type === 'crew') hits++; } });
    }
    expect(hits).toBeGreaterThan(0);
    expect(collapse).toBe(0);
  }, 60_000);
  it('arbeiten zu mehreren am selben Teil, damit bald etwas faellt', async () => {
    const s = await gate({ erster_lehrling: 6, werkstatt_niveau: 25 });
    advance(s, 30);
    expect(new Set(s.crew.list.map((a) => a.target)).size).toBeLessThanOrEqual(2);
  });
});
