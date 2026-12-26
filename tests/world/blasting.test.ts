import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import type { ToolId } from '../../src/sim/Economy';
import type { WorldEvent } from '../../src/world/events';
import type { Session } from '../../src/world/Session';
import { advance, counted, partId, start } from './helpers';

const arm = (s: Session, ...tools: ToolId[]) => { s.sim.economy.building = 1; s.sim.economy.money = 1e6; for (const t of tools) expect(s.buy(t)).toBe(true); };
const blasts = (events: WorldEvent[]) => events.filter((e) => e.type === 'blast') as Extract<WorldEvent, { type: 'blast' }>[];
const hp = (s: Session, name: string) => s.sim.graph.parts[partId(s, name)].hp;

describe('Panzerfaust', () => {
  it('trifft weit ausserhalb der Armlaenge und beschaedigt alles im Umkreis', async () => {
    const s = await start();
    arm(s, 'panzerfaust');
    s.player.teleport([-2.4, 0, 14]);
    const before = s.sim.graph.parts.map((p) => p.hp);
    s.step({ side: 0, forward: 0, yaw: 0, pitch: 0, jump: false, attack: true, trigger: false });
    expect(s.rockets).toHaveLength(1);
    expect(blasts(s.drain()), 'fliegt noch').toHaveLength(0);
    advance(s, 1);
    expect(s.rockets).toHaveLength(0);
    const [b, ...more] = blasts(s.drain());
    expect(more).toHaveLength(0);
    expect(b.tool).toBe('panzerfaust');
    expect(b.pos[2]).toBeLessThan(4);
    const hit = s.sim.graph.parts.filter((p, i) => p.hp < before[i] || !s.sim.graph.isStanding(p.id));
    expect(hit.length).toBeGreaterThan(1);
    expect(counted(s).total).toBeCloseTo(6100, 1);
  });
  it('der direkte Treffer wiegt schwerer als die Druckwelle daneben', async () => {
    const s = await start(1, 'brandenburger_tor');
    arm(s, 'panzerfaust');
    s.player.teleport([-3.7, 0, 24]);
    const before = s.sim.graph.parts.map((p) => p.hp), spec = s.sim.economy.blast('panzerfaust')!;
    advance(s, 0.05, { attack: true, pitch: 0.12 });
    advance(s, 1);
    const lost = s.sim.graph.parts.map((p, i) => before[i] - p.hp).sort((a, b) => b - a);
    expect(lost[0]).toBeCloseTo(spec.damage * spec.direct, 0);
    expect(lost[1]).toBeLessThanOrEqual(spec.damage);
    expect(lost[1]).toBeGreaterThan(0);
  });
  it('verschiesst den Vorrat und laedt dann nach', async () => {
    const s = await start();
    arm(s, 'panzerfaust');
    s.player.teleport([0, 0, 16]);
    const spec = s.sim.economy.blast('panzerfaust')!;
    let shots = 0;
    const count = () => { for (const e of s.drain()) if (e.type === 'launch') shots++; };
    advance(s, spec.pause * spec.shots + 0.5, { attack: true, yaw: Math.PI }, count);
    expect(shots).toBe(spec.shots);
    expect(s.ammo('panzerfaust').ready).toBeLessThan(1);
    advance(s, spec.reload, { attack: true, yaw: Math.PI }, count);
    expect(shots).toBe(spec.shots + 1);
  });
  it('laedt weiter, waehrend ein anderes Werkzeug in der Hand liegt', async () => {
    const s = await start();
    arm(s, 'panzerfaust');
    advance(s, 0.1, { attack: true, yaw: Math.PI });
    const { ready } = s.ammo('panzerfaust');
    s.selectTool('teeloeffel');
    advance(s, 3);
    expect(s.ammo('panzerfaust').ready).toBeGreaterThan(ready);
  });
  it('geht auch am Boden hoch und schleudert lose Brocken nach aussen', async () => {
    const s = await start();
    arm(s, 'panzerfaust');
    s.breakPart(partId(s, 'stuetze-vm-1'));
    advance(s, 0.2);
    s.drain();
    s.player.teleport([0, 0, 9]);
    advance(s, 0.6, { attack: true, pitch: -0.28 });
    const [b] = blasts(s.drain());
    expect(b).toBeDefined();
    expect(Math.max(0, ...s.physics.debris.map((d) => s.physics.speed(d)))).toBeGreaterThan(1.5);
  });
});

describe('Dynamit', () => {
  const place = (s: Session, seconds: number) => { s.player.teleport([-2.4, 0, 3.4]); advance(s, seconds, { attack: true }); };
  it('klebt am Bauteil und geht erst auf Knopfdruck hoch, dann alles zusammen', async () => {
    const s = await start();
    arm(s, 'dynamit');
    const full = hp(s, 'stuetze-vl-1') + hp(s, 'stuetze-vl-2');
    place(s, 0.05);
    s.player.teleport([2.4, 0, 3.4]);
    advance(s, 0.6);
    advance(s, 0.05, { attack: true });
    expect(s.charges).toHaveLength(2);
    advance(s, 4);
    expect(s.charges).toHaveLength(2);
    expect(blasts(s.drain())).toHaveLength(0);
    advance(s, 0.05, { trigger: true });
    advance(s, 1);
    expect(blasts(s.drain())).toHaveLength(2);
    expect(s.charges).toHaveLength(0);
    expect(s.sim.graph.parts[partId(s, 'stuetze-vl-1')].hp + s.sim.graph.parts[partId(s, 'stuetze-vl-2')].hp).toBeLessThan(full);
    expect(counted(s).total).toBeCloseTo(6100, 1);
  });
  it('wer nur die Maus haelt, setzt alle Stangen und zuendet sie', async () => {
    const s = await start();
    arm(s, 'dynamit');
    place(s, 3.5);
    expect(blasts(s.drain())).toHaveLength(balance.tools.dynamit.blast.shots);
  });
  it('zuendet auch, wenn inzwischen ein anderes Werkzeug in der Hand liegt', async () => {
    const s = await start();
    arm(s, 'dynamit');
    place(s, 0.05);
    s.selectTool('teeloeffel');
    advance(s, 0.05, { trigger: true });
    advance(s, 1);
    expect(blasts(s.drain())).toHaveLength(1);
  });
  it('drei Ladungen an einem Frontpfeiler brechen ihn', async () => {
    const s = await start();
    arm(s, 'dynamit');
    s.sim.economy.levels.fester_griff = 5;
    place(s, 3.5);
    expect(s.drain().some((e) => e.type === 'break' && s.sim.graph.parts[e.part].name.startsWith('stuetze-vl'))).toBe(true);
    let worst = 0;
    advance(s, 20, {}, () => { worst = Math.max(worst, Math.abs(counted(s).total - 6100)); });
    expect(worst).toBeLessThan(6);
  });
});

describe('Am Brandenburger Tor', () => {
  it('eine voll ausgebaute Salve bleibt unter dem Koerperlimit und laesst keine Substanz verschwinden', async () => {
    const s = await start(1, 'brandenburger_tor');
    arm(s, 'panzerfaust');
    Object.assign(s.sim.economy.levels, { fester_griff: 10, sprengkraft: 8, sprengradius: 5, schnellladen: 6, munitionsgurt: 4, werkstatt_niveau: 20, kettenreaktion: 8 });
    s.player.teleport([-3.8, 0, 24]);
    let bodies = 0, worst = 0, slow = 0;
    advance(s, 12, { attack: true, pitch: 0.12 }, () => {
      bodies = Math.max(bodies, s.physics.dynamicCount());
      worst = Math.max(worst, Math.abs(counted(s).total - 430000) / 430000);
      slow++;
    });
    expect(slow).toBe(720);
    expect(s.drain().some((e) => e.type === 'break')).toBe(true);
    expect(bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
    expect(worst).toBeLessThan(0.001);
  });
});
