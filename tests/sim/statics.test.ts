import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { box, type PartDef } from '../../src/sim/part';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';
import { buildKassenhaus } from '../../src/sim/buildings/kassenhaus';
import { buildTor } from '../../src/sim/buildings/tor';
import { createRng } from '../../src/sim/rng';

const DT = 1 / 60;
const make = (defs: PartDef[]) => new StructuralGraph(defs, 1000, 1);
const id = (g: StructuralGraph, name: string) => {
  const p = g.parts.find((q) => q.name === name);
  if (!p) throw new Error(`Teil ${name} fehlt`);
  return p.id;
};
const run = (g: StructuralGraph, seconds: number) => {
  const clusters = [], crackStarted = [], broken = [];
  for (let t = 0; t < seconds; t += DT) {
    const r = g.step(DT);
    clusters.push(...r.clusters); crackStarted.push(...r.crackStarted); broken.push(...r.broken);
  }
  return { clusters, crackStarted, broken };
};
const standing = (g: StructuralGraph) => g.parts.filter((p) => g.isStanding(p.id));

/** Unabhaengige Nachrechnung: Was hat ueber support_below einen Weg zum Boden? */
const reachable = (g: StructuralGraph) => {
  const ok = new Set(standing(g).filter((p) => p.isGrounded).map((p) => p.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const l of g.supports) if (ok.has(l.lower) && g.isStanding(l.upper) && !ok.has(l.upper)) { ok.add(l.upper); grew = true; }
  }
  return ok;
};

describe('Grundregeln', () => {
  const tower = () => make([0, 1, 2, 3].map((i) => box(`b${i}`, 0, i, 0, 1, 1, 1)));
  const portal = () => make([
    box('l', -2, 0, 0, 1, 3, 1, { row: 'a' }), box('r', 2, 0, 0, 1, 3, 1, { row: 'a' }), box('beam', 0, 3, 0, 5, 1, 1),
  ]);

  it('was den Weg zum Boden verliert, faellt sofort als ein Verband', () => {
    const g = tower();
    g.break(1);
    const { clusters } = g.step(DT);
    expect(clusters.map((c) => c.parts)).toEqual([[2, 3]]);
    expect(clusters[0].cause).toBe('ground');
    expect(g.parts[2].state).toBe('detached');
    expect(g.step(DT).clusters).toEqual([]);
  });
  it('seitlicher Halt ist kein Weg zum Boden', () => {
    const g = make([box('a', 0, 0, 0, 1, 2, 1), box('b', 1, 0, 0, 1, 1, 1), box('c', 1, 1, 0, 1, 1, 1)]);
    expect(g.ties.length).toBeGreaterThan(0);
    g.break(id(g, 'b'));
    expect(g.step(DT).clusters.map((c) => c.parts)).toEqual([[2]]);
  });
  it('ein Ueberbau kippt samt allem darauf, die Stuetze bleibt stehen', () => {
    const g = make([
      box('l', -2, 0, 0, 1, 3, 1, { row: 'a' }), box('r', 2, 0, 0, 1, 3, 1, { row: 'a' }),
      box('beam', 0, 3, 0, 5, 1, 1), box('deko', 0, 4, 0, 1, 1, 1),
    ]);
    g.break(0);
    const { clusters } = g.step(DT);
    expect(clusters.map((c) => [c.cause, c.parts])).toEqual([['tip', [2, 3]]]);
    expect(g.isStanding(1)).toBe(true);
  });
  it('Last teilt sich auf und bleibt in Summe das Gesamtgewicht', () => {
    const g = portal();
    expect(g.parts[0].load).toBeCloseTo(g.parts[1].load);
    expect(g.parts[0].load + g.parts[1].load).toBeCloseTo(g.parts.reduce((a, p) => a + p.mass, 0));
  });
  it('ein geschwaechtes Teil unter Last knackt und bricht nach 0,7 s', () => {
    const g = make([
      box('l', -2, 0, 0, 1, 3, 1, { row: 'a' }), box('m', 0, 0, 0, 1, 3, 1, { row: 'a' }), box('r', 2, 0, 0, 1, 3, 1, { row: 'a' }),
      box('beam', 0, 3, 0, 5, 1, 1),
    ]);
    g.damage(1, g.parts[1].maxHp * 0.6);
    g.break(0);
    g.break(2);
    const first = g.step(DT);
    expect(first.crackStarted).toEqual([1]);
    expect(first.clusters).toEqual([]);
    expect(g.parts[1].state).toBe('cracking');
    expect(run(g, 0.6).broken).toEqual([]);
    const after = run(g, 0.2);
    expect(after.broken.map((b) => b.id)).toEqual([1]);
    expect(after.clusters.map((c) => c.parts)).toEqual([[3]]);
  });
  it('wird bei 50 % rissig und bricht bei 25 %', () => {
    const g = tower();
    const hp = g.parts[3].maxHp;
    expect(g.damage(3, hp * 0.4).broke).toBe(false);
    expect(g.parts[3].state).toBe('intact');
    g.damage(3, hp * 0.15);
    expect(g.parts[3].state).toBe('cracked');
    const r = g.damage(3, hp * 0.25);
    expect(r.broke).toBe(true);
    expect(r.rest).toBeCloseTo(hp * 0.2);
    expect(g.parts[3].state).toBe('destroyed');
  });
  it('das Dach haengt nur waehrend des Knackens schief, der Verband uebernimmt die Lage', () => {
    const g = make([
      box('v', 0, 0, 2, 1, 3, 1, { row: 'v' }), box('h', 0, 0, -2, 1, 3, 1, { row: 'h' }),
      box('dach', 0, 3, 0, 5, 1, 5),
    ]);
    expect(g.sagOf(2)).toBeNull();
    g.parts[0].maxLoad = g.parts[0].load * 0.5;
    g.touch(0);
    g.step(DT);
    run(g, 0.4);
    const sag = g.sagOf(2)!;
    expect(sag.angle).toBeGreaterThan(0);
    const { clusters } = run(g, 0.4);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].sag!.angle).toBeGreaterThan(sag.angle);
  });
});

describe('Kassenhaus', () => {
  const posts = ['vl', 'vm', 'vr', 'hl', 'hm', 'hr'];
  const without = (gone: string[], seconds = 6) => {
    const g = make(buildKassenhaus());
    for (const p of gone) g.break(id(g, `stuetze-${p}-0`));
    const r = run(g, seconds);
    return { g, roof: r.clusters.filter((c) => c.parts.some((i) => g.parts[i].unit === 'dach')), ...r };
  };

  it('hat 80 bis 150 Bauteile, 6 m Hoehe und genau die Substanz', () => {
    const g = make(buildKassenhaus());
    expect(g.parts.length).toBeGreaterThanOrEqual(80);
    expect(g.parts.length).toBeLessThanOrEqual(150);
    expect(Math.max(...g.parts.map((p) => p.pos[1] + p.halfExtents[1]))).toBeCloseTo(6);
    expect(g.parts.reduce((a, p) => a + p.maxHp, 0)).toBeCloseTo(1000);
  });
  it('keine Bauteile stecken ineinander und jedes hat Halt', () => {
    const ps = buildKassenhaus();
    const bad: string[] = [];
    ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
      if ([0, 1, 2].every((k) => Math.abs(a.pos[k] - b.pos[k]) < a.halfExtents[k] + b.halfExtents[k] - 0.01)) bad.push(`${a.name}/${b.name}`);
    }));
    expect(bad).toEqual([]);
    const g = make(ps);
    expect(reachable(g).size).toBe(g.parts.length);
  });
  it('steht unbeschaedigt zehn Minuten, ohne zu knacken', () => {
    const r = run(make(buildKassenhaus()), 600);
    expect([r.clusters, r.crackStarted, r.broken]).toEqual([[], [], []]);
  });
  it('jede einzelne Stuetze darf fehlen, zwei einer Reihe nicht', () => {
    for (const p of posts) expect(without([p]).roof, p).toEqual([]);
    for (const row of ['v', 'h']) {
      const r = posts.filter((p) => p[0] === row);
      for (const spared of r) {
        const gone = r.filter((p) => p !== spared);
        const { g, roof, crackStarted } = without(gone);
        expect(crackStarted.length, gone.join()).toBeGreaterThan(0);
        expect(roof, gone.join()).toHaveLength(1);
        expect(roof[0].cause).toBe('tip');
        expect(roof[0].parts.length, 'das Dach faellt im Ganzen').toBe(g.parts.filter((p) => p.unit === 'dach').length);
      }
    }
  });
});

describe('Brandenburger Tor', () => {
  const columns = [0, 1, 2, 3, 4, 5];
  const fell = (row: 'v' | 'h', gone: number[], seconds = 8) => {
    const g = make(buildTor());
    for (const i of gone) g.break(id(g, `saeule-${row}${i}-0`));
    const cracks: { at: number; shaft: string }[] = [];
    const clusters = [];
    for (let t = 0; t < seconds; t += DT) {
      const r = g.step(DT);
      for (const c of r.crackStarted) cracks.push({ at: t, shaft: g.parts[c].shaft! });
      clusters.push(...r.clusters);
    }
    return { g, cracks, tipped: clusters.filter((c) => c.parts.some((i) => g.parts[i].unit === 'gebaelk')) };
  };
  const pick = (n: number, from = columns): number[][] => (n === 0 ? [[]] : from.flatMap((c, i) => pick(n - 1, from.slice(i + 1)).map((r) => [c, ...r])));

  it('hat 300 bis 600 Bauteile, die Originalmasse und genau die Substanz', () => {
    const ps = buildTor(), g = make(ps);
    expect(ps.length).toBeGreaterThanOrEqual(300);
    expect(ps.length).toBeLessThanOrEqual(600);
    const size = (k: number, of = ps) => Math.max(...of.map((p) => p.pos[k] + p.halfExtents[k])) - Math.min(...of.map((p) => p.pos[k] - p.halfExtents[k]));
    expect(size(0)).toBeCloseTo(62.5, 1);
    expect(size(2)).toBeCloseTo(11, 1);
    expect(size(1)).toBeCloseTo(26, 1);
    expect(size(1, ps.filter((p) => p.kind !== 'figur'))).toBeCloseTo(20.3, 1);
    const shafts = new Set(ps.flatMap((p) => p.shaft ?? []));
    expect(shafts.size).toBe(12);
    for (const s of shafts) expect(size(1, ps.filter((p) => p.shaft === s))).toBeCloseTo(13.5);
    expect(g.parts.reduce((a, p) => a + p.maxHp, 0)).toBeCloseTo(1000);
  });
  it('keine Bauteile stecken ineinander und jedes hat Halt', () => {
    const ps = buildTor(), bad: string[] = [];
    ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => {
      if ([0, 1, 2].every((k) => Math.abs(a.pos[k] - b.pos[k]) < a.halfExtents[k] + b.halfExtents[k] - 0.01)) bad.push(`${a.name}/${b.name}`);
    }));
    expect(bad).toEqual([]);
    const g = make(ps);
    expect(reachable(g).size).toBe(g.parts.length);
  });
  it('die Querwaende tragen hoechstens 10 % des Gebaelks', () => {
    const g = make(buildTor());
    const under = g.supports.filter((l) => g.parts[l.upper].unit === 'gebaelk' && g.parts[l.lower].unit !== 'gebaelk');
    const all = under.reduce((a, l) => a + l.force, 0);
    expect(all).toBeGreaterThan(0);
    expect(under.filter((l) => g.parts[l.lower].row === null).reduce((a, l) => a + l.force, 0)).toBeLessThanOrEqual(all * 0.1);
  });
  it('steht unbeschaedigt zehn Minuten, ohne zu knacken', () => {
    const r = run(make(buildTor()), 600);
    expect([r.clusters, r.crackStarted, r.broken]).toEqual([[], [], []]);
  });
  it('zwei fehlende Saeulen einer Reihe haelt es immer aus', () => {
    for (const row of ['v', 'h'] as const) for (const gone of pick(2)) {
      const r = fell(row, gone, 3);
      expect([r.cracks, r.tipped], row + gone.join()).toEqual([[], []]);
    }
  });
  it('bei drei gebrochenen brechen die uebrigen nacheinander und das Gebaelk kippt im Ganzen', () => {
    for (const row of ['v', 'h'] as const) for (const gone of pick(3)) {
      const { g, cracks, tipped } = fell(row, gone);
      const rest = columns.filter((c) => !gone.includes(c)).map((c) => row + c).sort();
      expect(cracks.map((c) => c.shaft).sort(), row + gone.join()).toEqual(rest);
      cracks.slice(1).forEach((c, i) => expect(c.at - cracks[i].at).toBeGreaterThan(0.3));
      expect(tipped).toHaveLength(1);
      expect(tipped[0].cause).toBe('tip');
      expect(tipped[0].parts).toHaveLength(g.parts.filter((p) => p.unit === 'gebaelk').length);
      const other = g.parts.filter((p) => p.shaft?.startsWith(row === 'v' ? 'h' : 'v'));
      expect(other.every((p) => g.isStanding(p.id)), 'die andere Reihe bleibt stehen').toBe(true);
    }
  });
});

describe.each([['Kassenhaus', buildKassenhaus, 160], ['Brandenburger Tor', buildTor, 260]] as const)('Zufaellige Zerstoerung: %s', (_, build, blows) => {
  const wreck = (seed: number, full: boolean) => {
    const g = make(build());
    const rng = createRng(seed);
    const log: string[] = [];
    for (let i = 0; i < blows; i++) {
      const alive = standing(g);
      if (!alive.length) break;
      const p = alive[Math.floor(rng() * alive.length)];
      g.damage(p.id, p.maxHp * (0.2 + rng() * 0.7));
      if (full) for (const q of standing(g)) g.touch(q.id);
      for (let k = 0; k < 9; k++) {
        const r = g.step(DT * 2);
        for (const c of r.clusters) log.push(`${i}:${c.cause}:${c.parts.join()}`);
        const ok = reachable(g);
        for (const q of standing(g)) if (!ok.has(q.id)) throw new Error(`${q.name} schwebt`);
      }
    }
    return { log, load: g.parts.map((p) => (g.isStanding(p.id) ? p.load : 0)) };
  };
  it('gleicher Seed, gleiche Einstuerze; nichts bleibt ohne Weg zum Boden', () => {
    for (const s of [1, 2, 3]) {
      const a = wreck(s, false);
      expect(a.log.length).toBeGreaterThan(5);
      expect(wreck(s, false).log).toEqual(a.log);
    }
  });
  it('die lokale Neuberechnung ergibt dasselbe wie die vollstaendige', () => {
    for (const s of [4, 5, 6, 7]) {
      const a = wreck(s, false), b = wreck(s, true);
      expect(a.log).toEqual(b.log);
      a.load.forEach((l, i) => expect(l).toBeCloseTo(b.load[i], 6));
    }
  });
  it('bricht mit Fehlermeldung ab statt endlos zu rechnen', () => {
    const g = make(buildKassenhaus());
    g.break(0);
    expect(() => g.step(DT, 0)).toThrow(/Statik/);
    expect(balance.statics.maxIterations).toBeGreaterThan(20);
  });
});
