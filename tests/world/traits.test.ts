import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import type { NodeId, ToolId } from '../../src/sim/Economy';
import type { WorldEvent } from '../../src/world/events';
import type { Session } from '../../src/world/Session';
import { advance, counted, partId, start } from './helpers';

const T = balance.traits;
const gate = async (tool: ToolId, levels: Partial<Record<NodeId, number>>, extra: ToolId[] = []) => {
  const s = await start(1, 'brandenburger_tor');
  s.sim.economy.building = 1;
  s.sim.economy.tools = ['teeloeffel', 'suppenkelle', tool, ...extra].filter((t, i, a) => a.indexOf(t) === i) as ToolId[];
  Object.assign(s.sim.economy.levels, levels);
  s.selectTool(tool);
  const [x, , z] = s.sim.graph.parts[partId(s, 'saeule-v3-0')].pos;
  s.player.teleport([x, 0, z + 2.6]);
  advance(s, 0.1);
  s.drain();
  return s;
};
const of = <K extends WorldEvent['type']>(s: Session, type: K) => s.drain().filter((e) => e.type === type) as Extract<WorldEvent, { type: K }>[];
const lost = (s: Session, before: number[]) => s.sim.graph.parts.map((p, i) => before[i] - (s.sim.graph.isStanding(p.id) ? p.hp : 0));
const hps = (s: Session) => s.sim.graph.parts.map((p) => p.hp);

describe('Eigenschaften der Meisterschaften', () => {
  it('Teeloeffel: tragende Teile nehmen mehr Schaden, jeder achte Schlag ist eine Welle', async () => {
    const [a, b] = [await gate('teeloeffel', { meister_teeloeffel: 4 }), await gate('teeloeffel', { meister_teeloeffel: 5 })];
    for (const s of [a, b]) advance(s, 0.05, { attack: true });
    const k = of(b, 'hit')[0].damage / of(a, 'hit')[0].damage;
    expect(k).toBeCloseTo(balance.nodes.meister_teeloeffel.effect * T.teeloeffel.bearing, 1);
    const c = await gate('teeloeffel', { meister_teeloeffel: 10 });
    advance(c, balance.tools.teeloeffel.interval * (T.teeloeffel.every + 0.5), { attack: true });
    expect(of(c, 'wave')).toHaveLength(1);
  });
  it('Suppenkelle: Geschaufeltes ist ab der zweiten Eigenschaft sofort verkauft', async () => {
    const s = await gate('suppenkelle', { meister_suppenkelle: 10 });
    advance(s, 1.5, { attack: true });
    expect(s.sim.ledger.sold).toBeGreaterThan(0);
  });
  it('Hammer: voll geladen trifft er haerter und schickt eine Druckwelle', async () => {
    const s = await gate('hammer', { meister_hammer: 10 }), before = hps(s);
    advance(s, 2.4, { attack: true });
    expect(of(s, 'wave').length).toBeGreaterThanOrEqual(1);
    expect(lost(s, before).filter((d) => d > 0).length).toBeGreaterThan(1);
  });
  it('Vorschlaghammer: jeder Treffer erschuettert die Nachbarn', async () => {
    const s = await gate('vorschlaghammer', { meister_vorschlaghammer: 5 }), before = hps(s);
    advance(s, 0.05, { attack: true });
    expect(of(s, 'wave')).toHaveLength(1);
    expect(lost(s, before).filter((d) => d > 0).length).toBeGreaterThan(1);
  });
  it('Presslufthammer: laeuft heiss und wird schneller', async () => {
    const count = async (level: number) => { const s = await gate('presslufthammer', { meister_presslufthammer: level }); s.sim.economy.levels.fester_griff = 0; let n = 0; advance(s, 4, { attack: true }, () => { n += of(s, 'swing').length; }); return n; };
    expect(await count(5)).toBeGreaterThan(await count(4) * 1.1);
  });
  it('Dynamit: gemeinsam gezuendete Stangen verstaerken sich, danach bebt es nach', async () => {
    const s = await gate('dynamit', { meister_dynamit: 10 });
    advance(s, 2, { attack: true });
    advance(s, 2, { trigger: true });
    const b = of(s, 'blast');
    expect(b.filter((e) => !e.echo)).toHaveLength(3);
    expect(b.filter((e) => e.echo).length).toBeGreaterThan(0);
    expect(counted(s).total).toBeCloseTo(430000, 0);
  });
  it('Panzerfaust: erst zwei Raketen je Schuss, dann streut jede Bomben', async () => {
    const s = await gate('panzerfaust', { meister_panzerfaust: 5 });
    advance(s, 0.02, { attack: true });
    expect(s.rockets).toHaveLength(2);
    const c = await gate('panzerfaust', { meister_panzerfaust: 10 });
    advance(c, 0.02, { attack: true });
    advance(c, 1.5);
    expect(of(c, 'blast').filter((e) => e.echo).length).toBeGreaterThanOrEqual(T.panzerfaust.bomblets);
    expect(counted(c).total).toBeCloseTo(430000, 0);
  });
  it('Lehrlinge werfen ab der zweiten Eigenschaft Sprengladungen, ohne etwas zum Einsturz zu bringen', async () => {
    const s = await gate('teeloeffel', { erster_lehrling: 1, ausbildung: 10 });
    const seen: WorldEvent[] = [];
    advance(s, T.ausbildung.every + 8, {}, () => { seen.push(...s.drain()); });
    expect(seen.some((e) => e.type === 'blast')).toBe(true);
    expect(seen.some((e) => e.type === 'release')).toBe(false);
  });
});

describe('Eigenschaften der Synergien', () => {
  it('Schmiedefeuer: auch der Vorschlaghammer laedt auf', async () => {
    const s = await gate('vorschlaghammer', { schmiedefeuer: 1 });
    advance(s, 1.4, { attack: true });
    expect(s.charge).toBeGreaterThan(0);
  });
  it('Sollbruch: rissige Teile nehmen mehr Schaden', async () => {
    const hit = async (level: number) => {
      const s = await gate('vorschlaghammer', { sollbruch: level }), p = s.sim.graph.parts[partId(s, 'saeule-v3-0')];
      s.sim.hurt(p.id, p.maxHp * 0.55); advance(s, 0.05, { attack: true });
      return of(s, 'hit')[0].damage;
    };
    expect(await hit(1) / await hit(0)).toBeCloseTo(balance.nodes.sollbruch.effect * T.sollbruch.cracked, 1);
  });
  it('Druckluft: Beim Bohren verschwindet der Schutt vor den Fuessen', async () => {
    const s = await gate('presslufthammer', { druckluft: 1, saugkraft: 2 }, ['schuttsauger']);
    let sold = 0;
    advance(s, 3, { attack: true, pitch: -0.3 }, () => { for (const e of of(s, 'sell')) if (e.by === 'schlauch') sold += e.amount; });
    expect(sold).toBeGreaterThan(0);
  });
  it('Sprengmeister: eine Rakete zuendet das Dynamit in der Naehe', async () => {
    const s = await gate('dynamit', { sprengmeister: 1 }, ['panzerfaust']);
    advance(s, 0.05, { attack: true });
    expect(s.charges).toHaveLength(1);
    s.selectTool('panzerfaust');
    advance(s, 1);
    advance(s, 0.05, { attack: true });
    advance(s, 1.5);
    expect(s.charges).toHaveLength(0);
  });
  it('Zielfernrohr: Raketen ziehen zum schwaechsten tragenden Teil', async () => {
    const s = await gate('panzerfaust', { zielfernrohr: 1 });
    s.player.teleport([s.player.pos[0], 0, 26]);
    const weak = s.sim.graph.parts[partId(s, 'saeule-v2-1')];
    s.sim.hurt(weak.id, weak.maxHp * 0.6);
    const goal = s.homing([s.player.pos[0], 1.6, 26], [0, 0, -1]);
    expect(goal).not.toBeNull();
    expect(Math.abs(goal![0] - weak.pos[0])).toBeLessThan(0.2);
  });
});
