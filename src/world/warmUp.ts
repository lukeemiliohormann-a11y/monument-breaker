import { IDLE, Session } from './Session';

/** Laesst unsichtbar ein Dach einstuerzen, damit der Browser den Code vor dem ersten echten Einsturz uebersetzt hat */
export function warmUp(steps = 150) {
  const s = new Session('kassenhaus', 1);
  for (const p of s.sim.graph.parts) if (/^stuetze-v[lm]-0$/.test(p.name)) s.breakPart(p.id);
  for (let i = 0; i < steps; i++) s.step(IDLE);
  s.dispose();
}
