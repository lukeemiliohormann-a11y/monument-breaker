import type { Economy, ToolId } from './sim/Economy';
import type { Controls } from './ui/Controls';
import type { View } from './view/View';
import { IDLE, STEP, type Session } from './world/Session';

interface Parts {
  session(): Session; shots(): number; playing(): boolean; view: View; controls: Controls;
  advance(steps: number, input?: typeof IDLE): void;
  timing(): { fps: number; stepMs: number; stepMax: number };
}

/** Nur mit ?test=1 im Entwicklungsserver. Der normale Build enthaelt diese Datei nicht. */
export function attachTestHooks({ session, shots, playing, view, controls, advance, timing }: Parts) {
  const names = () => session().sim.graph.parts.filter((p) => session().sim.graph.isStanding(p.id)).map((p) => p.name);
  (window as unknown as Record<string, unknown>).__spoon = {
    skip: (seconds: number) => advance(Math.round(seconds / STEP)),
    breakPart: (name: string) => session().breakPart(session().sim.graph.parts.find((p) => p.name === name)!.id),
    /** Nimmt einem Bauteil einen Anteil seiner Festigkeit, nur fuer Bilder */
    hurt: (name: string, share: number) => { const { sim } = session(), p = sim.graph.parts.find((q) => q.name === name)!; sim.hurt(p.id, p.maxHp * share); },
    names,
    nearestHeap: () => { const { heaps, player } = session(); return [...heaps.list].sort((a, b) => Math.hypot(a.pos[0] - player.pos[0], a.pos[2] - player.pos[2]) - Math.hypot(b.pos[0] - player.pos[0], b.pos[2] - player.pos[2]))[0]?.pos; },
    look: (yaw: number, pitch: number) => { controls.yaw = yaw; controls.pitch = pitch; },
    teleport: (x: number, y: number, z: number) => session().player.teleport([x, y, z]),
    /** Nur fuer Bilder und spaete Knoten, der erste Kauf laeuft im Test ueber echte Eingaben */
    grant: (money: number, levels: Partial<Economy['levels']> = {}, tools = session().sim.economy.tools) => {
      const { economy } = session().sim;
      economy.money += money; Object.assign(economy.levels, levels); economy.tools = tools;
    },
    /** Stellt den Radlader um, nur fuer Bilder und kurze Tests */
    park: (x: number, z: number, yaw: number) => session().loader?.place([x, 0, z], yaw),
    selectTool: (id: ToolId) => session().selectTool(id),
    /** Verkauft alles, was herumliegt. Nur um ans Ende eines Bauwerks zu springen. */
    haul: () => {
      const { sim, heaps } = session();
      for (const h of heaps.list) { while (h.amount > 1e-9) { h.amount -= sim.stow(h.amount, h.chain); sim.sell(1); } }
    },
    state: () => {
      const { sim, physics, player, heaps, charge, target } = session();
      return {
      building: sim.building, stones: sim.economy.stones, combo: { count: sim.combo.count, left: sim.combo.left(sim.time), gain: sim.combo.gain }, records: { ...sim.economy.records }, rubbleAhead: session().rubbleAhead, finished: session().finished, shots: shots(), playing: playing(), options: { ...view.options },
      levels: { ...sim.economy.levels }, tools: [...sim.economy.tools], tool: sim.economy.tool, charge, standing: names().length,
      time: sim.time, money: sim.money, ledger: { ...sim.ledger }, total: sim.ledger.total(), pos: player.pos, bodies: physics.dynamicCount(),
      heaps: heaps.list.length, charges: session().charges.length, rockets: session().rockets.length, robots: session().fleet.list.map((r) => ({ task: r.task, load: r.load, pos: r.pos })), belts: session().belts().length, trucks: session().trucks.length, diggers: session().diggers.length, gate: session().site.props.find((p) => p.kind === 'parktor')!.pos, target, driving: session().driving, loader: session().loader && { pos: session().loader!.pos, yaw: session().loader!.yaw, speed: session().loader!.speed, load: session().loader!.load, lift: session().loader!.lift }, filming: view.filming, timeScale: view.timeScale, active: controls.active,
      yaw: controls.yaw, pitch: controls.pitch, shown: { ...view.shown }, ...view.stats(), ...timing(),
      };
    },
  };
}
