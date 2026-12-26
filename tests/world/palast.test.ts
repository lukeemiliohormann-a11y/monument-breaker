import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy } from '../../src/sim/Economy';
import { readSave } from '../../src/sim/save';
import { Session } from '../../src/world/Session';
import { SITES } from '../../src/world/site';
import type { WorldEvent } from '../../src/world/events';
import { advance, counted, start } from './helpers';

const near = (s: Session) => { const c = counted(s).total, t = s.sim.def.substance; return Math.abs(c - t) / t; };
const id = (s: Session, name: string) => s.sim.graph.parts.find((p) => p.name === name)!.id;
/** Laesst laufen und sammelt Ereignisse */
const watch = (s: Session, seconds: number) => { const events: WorldEvent[] = []; advance(s, seconds, {}, () => { events.push(...s.drain()); expect(s.physics.dynamicCount()).toBeLessThanOrEqual(balance.physics.maxBodies); }); return events; };
const joch = (s: Session, side: string, k: number) => { for (const n of [`saeule-innen-${side}-${k}-0`, `saeule-aussen-${side}-${k}-0`]) s.breakPart(id(s, n)); };

describe('Glas im Spiel', () => {
  it('eine Scheibe zerspringt ohne Koerper: Der Schutt liegt gleich als Haufen da', async () => {
    const s = await start(1, 'kristallpalast');
    s.breakPart(id(s, 'dachglas-5-1'));
    expect(s.physics.dynamicCount()).toBe(0);
    const events = watch(s, 4);
    expect(events.filter((e) => e.type === 'shatter')).toHaveLength(1);
    expect(s.heaps.list.some((h) => h.resting && h.amount > 0)).toBe(true);
    expect(near(s)).toBeLessThan(1e-9);
    s.dispose();
  }, 60_000);
  it('Schlaege bringen das Glas in der Naehe zum Schwingen, der Resonanz-Knoten macht daraus eine Welle in einer Kette', async () => {
    const run = async (level: number) => {
      const s = await start(1, 'kristallpalast');
      s.sim.economy.levels.resonanz = level;
      for (let i = 0; i < 6; i++) s.resonance.ring(s.sim.graph.parts[id(s, `dachglas-0-${i}`)].pos, 0.5);
      const events = watch(s, 8), panes = events.filter((e) => e.type === 'shatter').length;
      const chain = Math.max(...s.sim.chains.chains.map((c) => c.amount));
      expect(near(s)).toBeLessThan(1e-9);
      s.dispose();
      return { panes, share: chain / s.sim.def.substance };
    };
    const [none, full] = [await run(0), await run(6)];
    expect(full.panes).toBeGreaterThan(none.panes * 2);
    expect(full.share).toBeGreaterThan(0.15);
  }, 60_000);
});

describe('Joche', () => {
  it('brechen alle Stuetzen auf einmal, bleiben Koerperlimit und Substanz erhalten', async () => {
    const s = await start(1, 'kristallpalast');
    for (const p of s.sim.graph.parts) if (/^saeule-.*-0$/.test(p.name)) s.breakPart(p.id);
    watch(s, 25);
    expect(s.sim.standingShare()).toBeLessThan(0.02);
    expect(near(s)).toBeLessThan(1e-9);
    s.dispose();
  }, 60_000);
  it('Schutt bleibt auf Galerien liegen, von schmalen Traegern rutscht er herunter', async () => {
    const s = await start(1, 'kristallpalast'), part = (kind: string) => s.sim.graph.parts.find((p) => p.name.startsWith(kind))!;
    const over = (p: { pos: readonly number[]; halfExtents: readonly number[] }) => [p.pos[0], p.pos[1] + p.halfExtents[1] + 0.5, p.pos[2]] as [number, number, number];
    const top = (p: { pos: readonly number[]; halfExtents: readonly number[] }) => p.pos[1] + p.halfExtents[1];
    const beam = s.sim.graph.parts.find((p) => p.material === 'eisen' && Math.min(p.halfExtents[0], p.halfExtents[2]) < 0.35 && p.pos[1] > 5 && Math.abs(s.physics.surfaceBelow([p.pos[0], top(p) + 0.5, p.pos[2]]) - top(p)) < 0.02)!, deck = part('galerie-');
    s.heaps.add(over(beam), 5, 1);
    s.heaps.add(over(deck), 5, 2);
    advance(s, 6);
    const [a, b] = [1, 2].map((c) => s.heaps.list.find((h) => h.chain === c)!);
    expect(a.resting).toBe(true);
    expect(a.pos[1]).toBeLessThan(beam.pos[1] - 0.5);
    expect(b.resting).toBe(true);
    expect(b.pos[1]).toBeGreaterThan(deck.pos[1]);
    s.dispose();
  }, 60_000);
  it('ein gefallenes Joch laesst Glas daneben klingen und bleibt unter dem Koerperlimit', async () => {
    const s = await start(1, 'kristallpalast');
    joch(s, 'l', 4);
    const events = watch(s, 10);
    expect(events.some((e) => e.type === 'release' && e.roof)).toBe(true);
    expect(s.sim.standingShare()).toBeGreaterThan(0.6);
    expect(near(s)).toBeLessThan(1e-9);
    s.dispose();
  }, 60_000);
  it('mit Schwerem Aufprall faellt mehr als ohne', async () => {
    const run = async (level: number) => {
      const s = await start(1, 'kristallpalast');
      s.sim.economy.levels.schwerer_aufprall = level;
      joch(s, 'l', 4);
      watch(s, 16);
      const left = s.sim.standingShare();
      s.dispose();
      return left;
    };
    expect(await run(6)).toBeLessThan(await run(0) - 0.1);
  }, 60_000);
});

describe('Muldenkipper', () => {
  it('fahren auf dem Ring um den Bau, holen auch Schutt aus der Mitte und verkaufen ihn', async () => {
    const e = new Economy();
    e.building = 3; e.levels.muldenkipper = 7;
    const s = new Session('kristallpalast', 1, e), { ring, half } = s.site;
    for (const p of s.sim.graph.parts) if (p.name.startsWith('brunnen') || p.name.startsWith('galerie')) s.breakPart(p.id);
    const heaps = () => s.sim.ledger.heaps, before = s.sim.ledger.sold;
    watch(s, 5);
    const full = heaps(), events = watch(s, 60);
    expect(s.trucks).toHaveLength(3);
    for (const t of s.trucks) {
      expect(Math.abs(t.pos[0])).toBeLessThanOrEqual(ring!.x + 1e-6);
      expect(Math.abs(t.pos[2])).toBeLessThanOrEqual(ring!.z + 1e-6);
      expect(Math.max(Math.abs(t.pos[0]) - ring!.x, Math.abs(t.pos[2]) - ring!.z)).toBeCloseTo(0, 3);
    }
    expect(ring!.x + 3).toBeLessThan(half[0]);
    expect(heaps()).toBeLessThan(full);
    expect(s.sim.ledger.sold).toBeGreaterThan(before);
    expect(events.some((x) => x.type === 'sell' && x.by === 'kipper')).toBe(true);
    expect(near(s)).toBeLessThan(1e-9);
    s.dispose();
  }, 60_000);
  it('stehen am Leuchtturm nicht herum, dort laden weiter die Kaehne', async () => {
    const s = await start(1, 'leuchtturm');
    s.sim.economy.levels.muldenkipper = 3;
    advance(s, 1);
    expect(s.trucks).toHaveLength(0);
    s.dispose();
  }, 60_000);
});

describe('Weg vom Leuchtturm', () => {
  it('ein fertiger Leuchtturm aus einem alten Spielstand laedt, und durch sein Tor geht es weiter', async () => {
    const s = await start(1, 'leuchtturm'), save = s.snapshot();
    const levels = Object.fromEntries(Object.entries(save.economy.levels).filter(([k]) => !['materialkunde', 'schwerer_aufprall', 'resonanz', 'abbruchroboter', 'hydraulik', 'grosse_schaufel', 'muldenkipper'].includes(k)));
    const old = { ...save, economy: { ...save.economy, building: 2, levels }, hp: save.hp.map(() => 0), sold: s.sim.def.substance, heaps: [], bag: [] };
    s.dispose();
    const read = readSave(JSON.stringify(old));
    expect(read).not.toBeNull();
    const t = new Session(read!.building, read!.seed, undefined, read!);
    expect(t.finished).toBe(true);
    expect(SITES.leuchtturm.exit!.next).toBe('kristallpalast');
    expect(t.sim.economy.levels.muldenkipper).toBe(0);
    t.player.teleport([0, 0, SITES.leuchtturm.exit!.z - 2]);
    const events: WorldEvent[] = [];
    advance(t, 3, { forward: -1 }, () => events.push(...t.drain()));
    expect(events.some((e) => e.type === 'leave')).toBe(true);
    t.dispose();
  }, 60_000);
});
