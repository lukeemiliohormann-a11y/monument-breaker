import { describe, expect, it } from 'vitest';
import { buildKristallpalast } from '../../src/sim/buildings/kristallpalast';
import { glazing, lay } from '../../src/view/panes';

const parts = buildKristallpalast(), glass = parts.filter((p) => p.material === 'glas' && !p.round);

describe('Glas des Kristallpalasts', () => {
  it('jedes Feld hat Scheiben und Sprossen, die in sein Bauteil passen', () => {
    expect(glass.length).toBeGreaterThan(100);
    for (const p of glass) {
      const { panes, bars } = glazing(p);
      expect(panes.length, p.name).toBeGreaterThan(0);
      for (const s of [...panes, ...bars]) {
        expect(Math.min(s.w, s.h, s.d), p.name).toBeGreaterThan(0);
        if (p.bend) continue;
        const long = (Math.abs(Math.cos(s.turn)) * s.w + Math.abs(Math.sin(s.turn)) * s.h) / 2;
        expect(Math.abs(s.x) + long, p.name).toBeLessThanOrEqual(p.halfExtents[0] + 0.15);
      }
    }
  });
  it('die Faecher im Giebel sind Viertelkreise und stossen in der Mitte aneinander', () => {
    for (const side of ['l', 'r'] as const) {
      const p = parts.find((q) => q.label === `faecher-${side}`)!, { panes } = glazing(p), out = side === 'l' ? -1 : 1;
      const inner = panes.reduce((a, b) => (a.x * out < b.x * out ? a : b)), outer = panes.reduce((a, b) => (a.x * out > b.x * out ? a : b));
      expect(inner.h).toBeGreaterThan(outer.h * 2);
      expect(Math.abs(p.pos[0] + inner.x)).toBeLessThan(1);
    }
  });
  it('die Bogenstuecke schliessen ohne Luecke aneinander an', () => {
    const ribs = parts.filter((p) => /^rippe-0-\d+$/.test(p.name));
    expect(ribs.length).toBeGreaterThan(5);
    const ends = ribs.map((p) => { const s = lay(p), dx = (Math.cos(s.turn) * s.w) / 2, dy = (Math.sin(s.turn) * s.w) / 2; const x = p.pos[0] + s.x, y = p.pos[1] + s.y; return [[x - dx, y - dy], [x + dx, y + dy]]; });
    for (let i = 1; i < ends.length; i++) {
      const gap = Math.min(...ends[i - 1].flatMap((a) => ends[i].map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
      expect(gap, ribs[i].name).toBeLessThan(0.7);
    }
  });
});
