import { expect, it } from 'vitest';
import { readSave } from '../../src/sim/save';
import { Session } from '../../src/world/Session';
import { advance, start } from './helpers';

const marks = (s: Session) => s.drain().flatMap((e) => (e.type === 'milestone' ? [e] : []));
const breakUntil = (s: Session, share: number) => {
  for (const p of s.sim.graph.parts) if (s.sim.standingShare() > share && s.sim.graph.isStanding(p.id)) s.breakPart(p.id);
  advance(s, 1 / 60);
};

it('fertiges Kassenhaus nach dem Laden: Tor offen, Loeffelstein und Geld nur einmal', async () => {
  const s = await start();
  for (const p of s.sim.graph.parts) if (s.sim.graph.isStanding(p.id)) s.breakPart(p.id);
  advance(s, 15);
  for (const h of s.heaps.list) while (h.amount > 1e-9) { h.amount -= s.sim.stow(h.amount, h.chain); s.sim.sell(1); }
  advance(s, 2);
  expect(s.finished).toBe(true);
  expect(s.sim.economy.stones).toBe(1);

  const save = readSave(JSON.stringify(s.snapshot()))!;
  const t = new Session(save.building, save.seed, undefined, save);
  t.player.teleport([0, 0, s.site.exit!.z + 2]);
  const events: string[] = [];
  for (let i = 0; i < 180; i++) { advance(t, 1 / 60, { forward: 1 }); events.push(...t.drain().map((e) => e.type)); }
  expect(events.filter((e) => e === 'leave')).toHaveLength(1);
  expect(events).not.toContain('done');
  expect(events).not.toContain('milestone');
  expect(t.sim.economy.stones).toBe(1);
  expect(t.sim.money).toBeCloseTo(s.sim.money);
});

it('zahlt je zehn Prozent genau einmal eine Praemie, auch nach Speichern und Laden', async () => {
  const s = await start();
  advance(s, 0.5);
  expect(marks(s)).toEqual([]);
  breakUntil(s, 0.86);
  const first = marks(s);
  expect(first[0].step).toBeGreaterThanOrEqual(1);
  // Der Einsturz selbst zahlt seinen Teil sofort aus, alles Weitere sind Praemien
  const fallen = () => s.sim.chains.chains.reduce((a, c, i) => a + (c.cashed ?? 0) * s.sim.chains.bonus(i), 0) * s.sim.def.value;
  const paid = s.sim.money - fallen();
  expect(paid).toBeCloseTo(first.reduce((a, m) => a + m.gain, 0));
  expect(paid).toBeCloseTo(first.at(-1)!.step * 0.005 * 6100);

  const save = readSave(JSON.stringify(s.snapshot()))!;
  const t = new Session(save.building, save.seed, undefined, save);
  advance(t, 1);
  expect(marks(t).filter((m) => m.step <= first.at(-1)!.step)).toEqual([]);

  breakUntil(s, -1);
  advance(s, 1);
  expect(marks(s).at(-1)!.step).toBe(10);
  expect(s.sim.money - fallen()).toBeCloseTo(10 * 0.005 * 6100);
});
