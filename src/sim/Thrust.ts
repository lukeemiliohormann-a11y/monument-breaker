import balance from '../data/balance.json';
import type { StructuralGraph } from './statics/StructuralGraph';

const T = balance.thrust;

interface Push { part: number; wait: number }

/**
 * Bogenschub: Jeder Bogen drueckt auf seine Pfeiler, im heilen Ring hebt sich das auf. Faellt ein Streifen, drueckt der Nachbar
 * nur noch von einer Seite. Angeschlagene Pfeiler geben nach, ihr Streifen faellt, und die Welle laeuft weiter.
 */
export class Thrust {
  /** Pfeiler und Streifen je Ring, nach ihrem Platz */
  private piers = new Map<string, number>();
  private strips = new Map<string, number[]>();
  private due: Push[] = [];

  constructor(private graph: StructuralGraph) {
    for (const p of graph.parts) if (p.ring) {
      const key = `${p.ring.name}${p.ring.at}`;
      if (p.unit === null) this.piers.set(key, p.id); else this.strips.set(key, [...(this.strips.get(key) ?? []), p.id]);
    }
  }

  /** Meldet geloeste Teile. Gehoert ein Streifen dazu, bekommen beide Nachbarn den Schub ab. */
  fell(parts: readonly number[]) {
    const gone = new Map(parts.flatMap((id) => { const { ring, unit } = this.graph.parts[id]; return ring && unit !== null ? [[`${ring.name}${ring.at}`, ring] as const] : []; }));
    for (const { name, at, of } of gone.values()) for (const side of [-1, 1]) {
      const place = (n: number) => `${name}${(at + side * n + of) % of}`;
      if (!this.strips.get(place(2))?.some((id) => this.graph.isStanding(id))) continue;
      // Der gemeinsame Pfeiler am Rand und der mittlere des Nachbarn
      for (const n of [1, 2]) {
        const part = this.piers.get(place(n));
        if (part !== undefined && this.graph.isStanding(part)) this.due.push({ part, wait: T.delay });
      }
    }
  }

  /** Pfeiler, die in diesem Schritt den Schub spueren, mit dem Anteil ihrer Lebenspunkte, den er kostet */
  step(dt: number, push: number): { part: number; share: number }[] {
    if (!this.due.length) return [];
    for (const d of this.due) d.wait -= dt;
    const now = this.due.filter((d) => d.wait <= 0);
    this.due = this.due.filter((d) => d.wait > 0);
    return now.filter((d) => this.graph.isStanding(d.part)).map((d) => ({ part: d.part, share: push }));
  }
}
