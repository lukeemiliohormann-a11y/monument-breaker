import balance from '../../src/data/balance.json';
import type { WorldEvent } from '../../src/world/events';
import type { Session } from '../../src/world/Session';
import { advance, counted, partId } from './helpers';

/** Bricht Teile heraus und prueft jeden Schritt danach: schwebt etwas, stimmt die Substanz, bleibt das Koerperlimit? */
export function watchCollapse(s: Session, names: string[], seconds: number) {
  names.forEach((n) => s.breakPart(partId(s, n)));
  const total = s.sim.def.substance;
  const slow = new Map<number, number>(), floating = new Set<string>(), events: WorldEvent[] = [], times: { type: string; at: number }[] = [];
  let released = -1, maxBodies = 0, worst = 0;
  advance(s, seconds, {}, () => {
    for (const e of s.drain()) {
      events.push(e);
      times.push({ type: e.type, at: s.sim.time });
      if (e.type === 'release' && e.roof) released = s.sim.time;
    }
    maxBodies = Math.max(maxBodies, s.physics.dynamicCount());
    worst = Math.max(worst, Math.abs(counted(s).total - total) / total);
    if (released < 0 || s.sim.time < released + 3) return;
    const anchored = s.physics.anchoredBodies();
    for (const d of s.physics.debris) {
      const n = s.physics.speed(d) < 0.05 && !anchored.has(d.id) ? (slow.get(d.id) ?? 0) + 1 : 0;
      slow.set(d.id, n);
      if (n >= 10) floating.add(`${d.id}@${s.sim.time.toFixed(1)}`);
    }
    for (const h of s.heaps.list) if (h.resting && h.pos[1] - s.physics.surfaceBelow(h.pos) > 0.15) floating.add(`Haufen ${h.id}`);
  });
  return { events, times, released, floating: [...floating], maxBodies, worst, limit: balance.physics.maxBodies };
}
