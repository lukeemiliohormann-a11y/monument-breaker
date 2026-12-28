import balance from '../../src/data/balance.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { watchCollapse } from './collapse';
import { Session } from '../../src/world/Session';
import { readSave } from '../../src/sim/save';
import { advance, counted, partId, start } from './helpers';

beforeAll(initPhysics);

describe.each([['v', [1, 2, 3]], ['h', [0, 2, 5]], ['v', [3, 4, 5]]] as const)('Tor: Reihe %s ohne die Saeulen %j', (row, gone) => {
  it.each([1, 2])('kippt im Ganzen ueber die stehende Reihe, nichts schwebt, Substanz bleibt (Seed %d)', async (seed) => {
    const s = await start(seed, 'brandenburger_tor');
    const g = s.sim.graph;
    const r = watchCollapse(s, gone.map((i) => `saeule-${row}${i}-0`), 20);
    const falls = r.events.filter((e) => e.type === 'release' && e.roof);
    expect(falls).toHaveLength(1);
    expect(falls[0]).toMatchObject({ parts: g.parts.filter((p) => p.unit === 'gebaelk').length });
    const impact = r.events.find((e) => e.type === 'impact' && e.roof && e.first);
    expect(impact, 'schlaegt als Ganzes auf').toBeDefined();
    expect(r.floating).toEqual([]);
    expect(r.maxBodies).toBeLessThanOrEqual(r.limit);
    expect(r.worst).toBeLessThan(0.001);
    expect(s.physics.dynamicCount(), 'am Ende liegt alles').toBe(0);
  });
});

it('Speichern und Laden mitten im Einsturz: Substanz stimmt, danach liegt alles', async () => {
  const s = await start(2, 'brandenburger_tor');
  for (const i of [0, 1, 2]) s.breakPart(partId(s, `saeule-v${i}-0`));
  advance(s, 2.6);
  expect(s.physics.debris.some((d) => d.kind === 'cluster' && d.roof), 'das Gebaelk faellt gerade').toBe(true);
  const save = readSave(JSON.stringify(s.snapshot()))!;
  expect(save).not.toBeNull();
  const again = new Session(save.building, save.seed, undefined, save);
  let worst = 0;
  advance(again, 12, {}, () => { worst = Math.max(worst, Math.abs(counted(again).total - 430000) / 430000); });
  expect(worst).toBeLessThan(0.001);
  expect(again.physics.dynamicCount()).toBe(0);
  expect(again.sim.graph.parts.some((p) => p.unit === 'gebaelk' && again.sim.graph.isStanding(p.id))).toBe(false);
});

describe.each([[1, ['v1', 'v2', 'v3']], [2, ['h0', 'h2', 'h5']], [3, ['v3', 'v4', 'v5']]] as const)('Quadriga beim Einsturz (Seed %d, ohne %j)', (seed, gone) => {
  it('loest sich beim Aufschlag, faellt in ganzen Figuren und bleibt eine Weile als Wrack liegen', async () => {
    const s = await start(seed, 'brandenburger_tor'), { parts } = s.sim.graph;
    const figures = parts.filter((p) => p.kind === 'figur').map((p) => p.id);
    for (const n of gone) s.breakPart(partId(s, `saeule-${n}-0`));
    const seen = new Map<number, { from: number; to: number; low: number }>();
    let copper = 0, clangs = 0, most = 0;
    advance(s, 20, {}, () => {
      for (const e of s.drain()) if (e.type === 'land' && e.copper) clangs++;
      most = Math.max(most, s.physics.dynamicCount());
      for (const d of s.physics.debris) {
        const id = d.pieces[0].part, whole = d.pieces.length === 1 && d.pieces[0].half.every((h, k) => h === parts[id].halfExtents[k]);
        if (!figures.includes(id) || !whole) continue;
        const now = seen.get(id) ?? { from: s.sim.time, to: 0, low: 99 };
        seen.set(id, { from: now.from, to: s.sim.time, low: Math.min(now.low, d.to.pos[1]) });
      }
      copper = Math.max(copper, s.heaps.list.reduce((a, h) => a + h.amount * h.copper, 0));
    });
    expect([...seen.keys()].sort(), 'alle sechs Figuren bleiben ganz').toEqual([...figures].sort());
    for (const { from, to, low } of seen.values()) { expect(to - from).toBeGreaterThan(3); expect(low, 'liegt im Schutt statt oben').toBeLessThan(8); }
    expect(clangs).toBeGreaterThanOrEqual(4);
    const share = figures.reduce((a, id) => a + s.sim.graph.parts[id].maxHp, 0) / s.sim.def.hardness;
    // Was beim Aufschlag sofort zu Geld wird, bleibt nicht als Schutt liegen
    expect(copper / (share * (1 - balance.collapse.cash)), 'der Schutt ist aus Kupfer').toBeGreaterThan(0.95);
    expect(copper / share).toBeLessThan(1.01);
    expect(most).toBeLessThanOrEqual(200);
    expect(s.physics.dynamicCount()).toBe(0);
  });
});

it('gleicher Seed, gleicher Einsturz des Tors', async () => {
  const once = async () => {
    const s = await start(4, 'brandenburger_tor');
    watchCollapse(s, ['saeule-v0-0', 'saeule-v1-0', 'saeule-v2-0'], 9);
    return s.heaps.list.map((h) => [h.amount.toFixed(3), ...h.pos.map((v) => v.toFixed(3))].join());
  };
  expect(await once()).toEqual(await once());
});

it('der Spieler laeuft auch im Sprung nicht durch eine Saeule', async () => {
  const s = await start(1, 'brandenburger_tor');
  s.player.teleport([-3.69, 0, 8]);
  advance(s, 3, { forward: 1, jump: true });
  expect(s.player.pos[2]).toBeGreaterThan(4.45 + 0.865 + 0.25);
  expect(s.player.pos[2]).toBeLessThan(6.2);
  s.player.teleport([0, 0, 8]);
  advance(s, 4, { forward: 1 });
  expect(s.player.pos[2], 'durch die mittlere Durchfahrt kommt er').toBeLessThan(-6);
});
