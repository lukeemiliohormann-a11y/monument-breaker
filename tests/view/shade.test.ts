import { describe, expect, it } from 'vitest';
import { fill, Shade, sweep } from '../../src/view/Shade';

const size = [20, 12, 20], at = (x: number, y: number, z: number) => (z * size[1] + y) * size[0] + x;

describe('Himmelslicht', () => {
  it('fuellt angeschnittene Zellen nur anteilig', () => {
    const full = fill(size, [0, 0, 0], 1, [{ pos: [5, 1, 5], half: [1.5, 1, 1] }]);
    expect(full[at(4, 0, 4)]).toBeCloseTo(1);
    expect(full[at(3, 0, 4)]).toBeCloseTo(0.5);
    expect(full[at(8, 0, 4)]).toBe(0);
  });

  it('unter einem Dach ist es dunkel, daneben hell, und jede Richtung wirft den Schatten zur Gegenseite', () => {
    const full = fill(size, [0, 0, 0], 1, [{ pos: [10, 8.5, 10], half: [4, 0.5, 4] }]), open = new Float32Array(full.length);
    sweep(size, full, [0, 1, 0], open);
    expect(open[at(10, 0, 10)]).toBeCloseTo(0);
    expect(open[at(1, 0, 1)]).toBeCloseTo(1);
    const lit = [1, -1].map((d) => { sweep(size, full, [d, 1, 0], open); return open[at(17, 4, 10)]; });
    expect(lit[0]).toBeCloseTo(1);
    expect(lit[1]).toBeLessThan(0.9);
  });

  it('wird wieder hell, wenn das Dach gefallen ist, und verteilt die Arbeit auf mehrere Bilder', () => {
    let roof = [{ pos: [10, 4.5, 10], half: [8, 0.5, 8] }];
    const shade = new Shade([0, 0, 0], [20, 12, 20], () => roof, 4800), data = shade.texture.image.data as Uint8Array, [nx, ny, nz] = [shade.texture.image.width, shade.texture.image.height, shade.texture.image.depth];
    const middle = (Math.floor(nz / 2) * ny + 1) * nx + Math.floor(nx / 2);
    expect(data[middle]).toBeLessThan(150);
    roof = [];
    shade.changed();
    shade.update();
    expect(data[middle]).toBeLessThan(150);
    for (let i = 0; i < 20; i++) shade.update();
    expect(data[middle]).toBe(255);
    shade.dispose();
  });

  it('rechnet je Bild hoechstens eine Richtung und ist nach einer Viertelsekunde fertig', () => {
    let roof = [{ pos: [10, 4.5, 10], half: [8, 0.5, 8] }];
    const shade = new Shade([0, 0, 0], [20, 12, 20], () => roof, 4800), inner = shade as unknown as { next: number }, version = shade.texture.version;
    roof = [];
    shade.changed();
    for (let i = 1; shade.texture.version === version; i++) { shade.update(); expect(inner.next).toBeLessThanOrEqual(i); expect(i).toBeLessThanOrEqual(15); }
    shade.dispose();
  });
});
