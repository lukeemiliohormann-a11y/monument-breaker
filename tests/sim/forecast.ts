import balance from '../../src/data/balance.json';
import { Economy, ITEM_IDS, type ItemId } from '../../src/sim/Economy';

/** Kauft, was sich am schnellsten bezahlt macht. Betrachtet auch Paare, weil Schlag und Transport sich gegenseitig bremsen. */
export function bestPurchase(e: Economy, skill = 1, pool: readonly ItemId[] = ITEM_IDS): ItemId | null {
  const income = e.forecast(skill).income;
  const open = (x: Economy) => pool.filter((id) => ['buyable', 'money'].includes(x.status(id)));
  let best: { id: ItemId; score: number } | null = null;
  const consider = (first: ItemId, cost: number, after: number) => {
    const gain = after - income;
    if (gain <= 1e-9) return;
    const score = cost / income + cost / gain;
    if (!best || score < best.score) best = { id: first, score };
  };
  const take = (x: Economy, id: ItemId) => { const c = x.clone(); c.money = Infinity; c.buy(id); return c; };
  for (const a of open(e)) {
    const one = take(e, a), costA = e.price(a);
    consider(a, costA, one.forecast(skill).income);
    for (const b of open(one)) consider(a, costA + one.price(b), take(one, b).forecast(skill).income);
  }
  return best ? (best as { id: ItemId }).id : null;
}

/** `pool` beschraenkt die Kaeufe auf eine Taktik, `until` die Zahl der Bauwerke */
export function forecastRun(skill: number, pool: readonly ItemId[] = ITEM_IDS, until = Infinity) {
  const e = new Economy();
  const bought: ItemId[] = [], minutes: number[] = [], where = new Map<ItemId, number>();
  let longestWait = 0;
  for (const [i, b] of Object.values(balance.buildings).entries()) {
    if (i >= until) break;
    e.building = i;
    let left = b.substance, time = 0, wait = 0, plan = bestPurchase(e, skill, pool);
    while (left > 0 && time < 36_000) {
      const f = e.forecast(skill);
      e.money += f.income;
      left -= f.removal;
      time++; wait++;
      while (plan && e.money >= e.price(plan) && e.buy(plan)) {
        bought.push(plan);
        if (!where.has(plan)) where.set(plan, i);
        longestWait = Math.max(longestWait, wait);
        wait = 0;
        plan = bestPurchase(e, skill, pool);
      }
    }
    minutes.push(time / 60);
  }
  return { minutes, bought, longestWait, at: (id: ItemId) => where.get(id) };
}
