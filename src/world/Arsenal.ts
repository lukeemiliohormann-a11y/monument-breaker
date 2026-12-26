import balance from '../data/balance.json';
import { TOOL_IDS, type Economy, type ToolId } from '../sim/Economy';
import type { Vec3 } from '../sim/part';
import type { WorldEvent } from './events';
import { add, distance, scale, sub } from './math';
import type { PhysicsWorld } from './PhysicsWorld';

const F = balance.fuse, R = balance.rocket;

/** Angeklebte Dynamitstange. `fuse` laeuft erst nach dem Zuenden, vorher ist sie null. */
export interface Charge { readonly id: number; pos: Vec3; readonly normal: Vec3; part: number; fuse: number | null; vy: number; readonly tool: ToolId;
  /** Wie viele gemeinsam hochgehen */
  salvo: number }
export interface Rocket { readonly id: number; pos: Vec3; from: Vec3; velocity: Vec3; readonly dir: Vec3; age: number; readonly tool: ToolId;
  /** Anteil am vollen Schaden, zwei Raketen teilen sich einen Schuss */
  readonly share: number }

/** Vorrat, angeklebte Ladungen und fliegende Geschosse. Meldet nur, wo etwas hochgeht; den Schaden rechnet die Session. */
export class Arsenal {
  readonly charges: Charge[] = [];
  readonly rockets: Rocket[] = [];
  private stock = new Map<ToolId, number>();
  private pause = 0;
  private nextId = 1;

  constructor(private economy: Economy, private physics: PhysicsWorld) {}

  /** Fertige Schuesse mit Bruchteil des naechsten, dazu das Magazin */
  ammo(tool: ToolId) {
    const spec = this.economy.blast(tool), shots = spec?.shots ?? 0;
    return { ready: Math.min(shots, this.stock.get(tool) ?? shots), shots };
  }

  /** Alles laedt nach, auch was gerade nicht in der Hand liegt */
  private reload(dt: number) {
    for (const id of TOOL_IDS) {
      const spec = this.stock.has(id) ? this.economy.blast(id) : null;
      if (spec) this.stock.set(id, Math.min(spec.shots, this.stock.get(id)! + dt / spec.reload));
    }
    this.pause = Math.max(0, this.pause - dt);
  }

  /** Abzug gedrueckt. Dynamit klebt, die Panzerfaust schiesst. */
  use(tool: ToolId, eye: Vec3, dir: Vec3, events: WorldEvent[]) {
    const spec = this.economy.blast(tool);
    if (!spec || this.pause > 0) return;
    const { ready } = this.ammo(tool);
    if (tool === 'dynamit') {
      if (ready < 1) { if (this.charges.length) this.ignite(events); return; }
      const aim = this.physics.aim(eye, dir, balance.player.reach);
      if (!aim) return;
      const pos = add(aim.pos, scale(aim.normal, 0.04));
      this.charges.push({ id: this.nextId++, pos, normal: aim.normal, part: aim.part, fuse: null, vy: 0, tool, salvo: 1 });
      events.push({ type: 'swing' }, { type: 'plant', pos });
    } else {
      if (ready < 1) return;
      const pos = add(eye, scale(dir, 0.6));
      const twin = this.economy.trait('meister_panzerfaust', 1), P = balance.traits.panzerfaust;
      for (const side of twin ? [-1, 1] : [0]) {
        const at = add(pos, [-dir[2] * side * 0.16, 0, dir[0] * side * 0.16]), way = add(dir, [-dir[2] * side * P.spread, 0, dir[0] * side * P.spread]);
        this.rockets.push({ id: this.nextId++, pos: at, from: at, velocity: scale(way, R.speed / Math.hypot(...way)), dir, age: 0, tool, share: twin ? P.twin : 1 });
      }
      events.push({ type: 'swing' }, { type: 'launch', pos, dir });
    }
    this.stock.set(tool, ready - 1);
    this.pause = spec.pause;
  }

  /** Alle Ladungen gehen kurz nacheinander hoch, in der Reihenfolge, in der sie geklebt wurden */
  ignite(events: WorldEvent[], near?: { at: Vec3; radius: number }) {
    const cold = this.charges.filter((c) => c.fuse === null && (!near || distance(c.pos, near.at) < near.radius));
    if (!cold.length) return;
    cold.forEach((c, i) => { c.fuse = F.delay + i * F.ripple; c.salvo = cold.length; });
    events.push({ type: 'ignite', pos: cold[0].pos, count: cold.length });
  }

  step(dt: number, stands: (part: number) => boolean, boom: (at: Vec3, tool: ToolId, dir: Vec3, share: number) => void, seek?: (at: Vec3, dir: Vec3) => Vec3 | null) {
    this.reload(dt);
    for (const c of [...this.charges]) {
      if (c.part >= 0 && !stands(c.part)) c.part = -1;
      if (c.part < 0) {
        const floor = this.physics.surfaceBelow(c.pos) + 0.05;
        c.vy -= balance.physics.gravity * dt;
        c.pos = [c.pos[0], Math.max(floor, c.pos[1] + c.vy * dt), c.pos[2]];
        if (c.pos[1] === floor) c.vy = 0;
      }
      if (c.fuse === null || (c.fuse -= dt) > 0) continue;
      this.charges.splice(this.charges.indexOf(c), 1);
      boom(c.pos, c.tool, scale(c.normal, -1), this.economy.trait('meister_dynamit', 1) ? 1 + balance.traits.dynamit.salvo * (c.salvo - 1) : 1);
    }
    for (const r of [...this.rockets]) {
      r.age += dt;
      r.from = r.pos;
      const goal = seek?.(r.pos, scale(r.velocity, 1 / Math.hypot(...r.velocity)));
      if (goal) {
        // Zieht die Flugbahn sanft nach, das Tempo bleibt
        const v = Math.hypot(...r.velocity), to = sub(goal, r.pos), n = Math.hypot(...to) || 1, k = Math.min(1, balance.traits.zielfernrohr.turn * dt);
        const next = add(scale(r.velocity, 1 - k), scale(to, (v / n) * k));
        r.velocity = scale(next, v / Math.hypot(...next));
      } else r.velocity = add(r.velocity, [0, -R.drop * dt, 0]);
      const way = Math.hypot(...r.velocity) * dt, dir = scale(r.velocity, dt / way);
      const hit = this.physics.trace(r.pos, dir, way);
      r.pos = hit ?? add(r.pos, scale(dir, way));
      if (!hit && r.age < R.life) continue;
      this.rockets.splice(this.rockets.indexOf(r), 1);
      if (hit) boom(hit, r.tool, dir, r.share);
    }
  }
}
