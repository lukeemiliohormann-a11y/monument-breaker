import { describe, expect, it } from 'vitest';
import { readSave } from '../../src/sim/save';
import { Session } from '../../src/world/Session';
import { advance, counted, partId, start } from './helpers';

const reload = (s: Session) => {
  const save = readSave(JSON.stringify(s.snapshot()));
  expect(save, 'Spielstand ist gueltig').not.toBeNull();
  return new Session(save!.building, save!.seed, undefined, save!);
};
/** Vor dem linken Frontpfeiler */
const atPost = (s: Session) => s.player.teleport([-2.4, 0, 3.4]);

describe('Speichern', () => {
  it('mitten im Einsturz: Substanz, Geld und Ausbau bleiben, fallende Teile werden Haufen', async () => {
    const s = await start();
    s.sim.economy.money = 500;
    s.buy('fester_griff'); s.buy('suppenkelle');
    for (const n of ['stuetze-vl-0', 'stuetze-vm-0']) s.breakPart(partId(s, n));
    advance(s, 1.4);
    expect(counted(s).falling).toBeGreaterThan(1000);
    const t = reload(s);
    expect(t.sim.ledger.falling).toBe(0);
    expect(counted(t).total).toBeCloseTo(6100, 1);
    expect(t.sim.ledger.total()).toBeCloseTo(6100, 1);
    expect(t.sim.economy).toEqual(s.sim.economy);
    let worst = 0;
    advance(t, 12, {}, () => { worst = Math.max(worst, Math.abs(counted(t).total - 6100) / 6100); });
    expect(worst).toBeLessThan(0.001);
    for (const h of t.heaps.list) if (h.resting) expect(h.pos[1] - t.physics.surfaceBelow(h.pos)).toBeLessThan(0.15);
    for (const p of t.sim.graph.parts) if (!s.sim.graph.isStanding(p.id)) expect(t.sim.graph.isStanding(p.id)).toBe(false);
  });
  it('eine knackende Stuetze knackt nach dem Laden weiter', async () => {
    const s = await start();
    for (const n of ['stuetze-vl-0', 'stuetze-vm-0']) s.breakPart(partId(s, n));
    advance(s, 0.3);
    const t = reload(s);
    advance(t, 1);
    expect(t.drain().some((e) => e.type === 'release' && e.roof)).toBe(true);
  });
  it('ein Spielstand von vor den neuen Knoten laedt mit Stufe 0', async () => {
    const s = await start();
    s.sim.economy.levels.fester_griff = 3;
    const old = s.snapshot();
    old.economy.levels = { fester_griff: 3, schnelles_handgelenk: 0, blick_fuer_risse: 0, volltreffer: 0, statikblick: 0, kettenreaktion: 0,
      groesserer_rucksack: 0, schnelle_schuhe: 0, truemmermagnet: 0, schuttrutsche: 0, erster_lehrling: 0, werkstatt_niveau: 0 } as typeof old.economy.levels;
    const save = readSave(JSON.stringify(old));
    expect(save).not.toBeNull();
    expect(save!.economy.levels).toMatchObject({ fester_griff: 3, raeumroboter: 0, sprengkraft: 0 });
    const t = new Session(save!.building, save!.seed, undefined, save!);
    expect(t.sim.economy.forecast().transport).toBeCloseTo(3.2);
    expect(readSave(JSON.stringify({ ...old, economy: { ...old.economy, levels: { fester_griff: -1 } } }))).toBeNull();
    for (const levels of [{ foerderband: 6 }, { raeumroboter: 1e9 }, { werkstatt_niveau: 1e9 }]) expect(readSave(JSON.stringify({ ...old, economy: { ...old.economy, levels } })), JSON.stringify(levels)).toBeNull();
    expect(readSave(JSON.stringify({ ...old, economy: { ...old.economy, tools: Array(50).fill('teeloeffel') } }))).toBeNull();
  });
  it('weist beschaedigte Spielstaende ab', async () => {
    const s = await start(), good = s.snapshot();
    expect(readSave(JSON.stringify(good))).not.toBeNull();
    for (const bad of ['', '{', '{}', JSON.stringify(good).slice(0, -20), JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, sold: 900 }),
      JSON.stringify({ ...good, economy: { ...good.economy, money: null } }), JSON.stringify({ ...good, hp: good.hp.slice(1) })]) expect(readSave(bad)).toBeNull();
  });
});

describe('Werkzeuge', () => {
  it('Suppenkelle legt Splitter direkt in den Rucksack', async () => {
    const s = await start();
    s.sim.economy.money = 49; s.buy('suppenkelle');
    atPost(s);
    advance(s, 0.1, { attack: true });
    expect(s.sim.ledger.backpack).toBeCloseTo(5 * 0.44);
  });
  it('Hammer sammelt beim Halten den Schaden der ganzen Ladezeit', async () => {
    const s = await start();
    s.sim.economy.building = 1; s.sim.economy.money = 11000; s.buy('hammer');
    atPost(s);
    const hits: { damage: number; power: number; at: number }[] = [];
    advance(s, 12, { attack: true }, () => { for (const e of s.drain()) if (e.type === 'hit') hits.push({ ...e, at: s.sim.time }); });
    expect(hits[1].power).toBeGreaterThan(2.5);
    const perSecond = hits.slice(1).reduce((a, h) => a + h.damage, 0) / (hits.at(-1)!.at - hits[0].at);
    expect(perSecond).toBeGreaterThan(11.5);
    expect(perSecond).toBeLessThan(12.5);
    s.player.teleport([2.4, 0, 3.4]); // der linke Pfeiler ist inzwischen gebrochen
    advance(s, 1);
    s.drain();
    advance(s, 0.05, { attack: true });
    advance(s, 0.6);
    const tap = s.drain().filter((e) => e.type === 'hit');
    expect(tap).toHaveLength(1);
    expect((tap[0] as { power: number }).power).toBeLessThan(1.3);
  });
  it('Vorschlaghammer schleudert geloeste Brocken weg', async () => {
    const speeds = [];
    for (const heavy of [false, true]) {
      const s = await start();
      if (heavy) { s.sim.economy.building = 1; s.sim.economy.money = 31000; s.buy('vorschlaghammer'); }
      s.breakPart(partId(s, 'stuetze-vm-1'));
      s.player.teleport([0, 0, 3.6]);
      advance(s, 1 / 60, { attack: true });
      speeds.push(Math.max(...s.physics.debris.map((d) => -d.body.linvel().z)));
    }
    expect(speeds[1]).toBeGreaterThan(speeds[0] + 3);
  });
});

describe('Knoten mit Wirkung in der Welt', () => {
  it('Lehrling traegt sichtbar ab, loest aber nie einen Einsturz aus', async () => {
    const s = await start();
    s.sim.economy.levels.erster_lehrling = 6;
    let collapse = 0;
    advance(s, 240, {}, () => { for (const e of s.drain()) if (e.type === 'release' || e.type === 'crack') collapse++; });
    expect(collapse).toBe(0);
    expect(s.crew.list).toHaveLength(6);
    expect(s.sim.graph.parts.filter((p) => !p.row && !p.unit && s.sim.graph.isStanding(p.id)).map((p) => p.name)).toEqual([]);
    expect(s.sim.graph.parts.filter((p) => p.row || p.unit).every((p) => p.hp === p.maxHp)).toBe(true);
    expect(counted(s).total).toBeCloseTo(6100, 1);
  });
  it('Kettenreaktion beschaedigt Nachbarn um 12 % der Truemmer je Stufe', async () => {
    const s = await start();
    s.sim.economy.levels.kettenreaktion = 2;
    const id = partId(s, 'rueckwand-l-5-1'), hp = s.sim.graph.parts[id].hp;
    s.breakPart(id);
    advance(s, 0.05);
    const hurt = s.drain().filter((e) => e.type === 'neighbour') as { substance: number }[];
    expect(hurt.length).toBeGreaterThan(1);
    expect(hurt.reduce((a, h) => a + h.substance, 0)).toBeCloseTo(hp * 0.24, 1);
  });
  it('jede Stufe der Schuttrutsche stellt einen Verkaufspunkt auf', async () => {
    const s = await start();
    s.sim.economy.levels.schuttrutsche = 1;
    advance(s, 0.1);
    s.sim.ledger.move('standing', 'heaps', 20); s.sim.stow(20, -1);
    s.player.teleport([s.site.chutes[1][0], 0, s.site.chutes[1][2] + 1.4]);
    advance(s, 1);
    expect(s.sim.money).toBeCloseTo(20);
  });
});
