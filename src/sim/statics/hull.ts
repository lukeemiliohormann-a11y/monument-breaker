export type Point2 = [number, number];

const cross = (o: Point2, a: Point2, b: Point2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function convexHull(points: Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point2[]) => {
    const h: Point2[] = [];
    for (const p of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Wie weit liegt (x, z) ausserhalb der Standflaeche? 0 heisst innerhalb. */
export function outsideDistance(points: Point2[], x: number, z: number): number {
  const hull = convexHull(points);
  let inside = hull.length > 2;
  let best = Infinity;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    if (cross(a, b, [x, z]) < 0) inside = false;
    const ex = b[0] - a[0], ez = b[1] - a[1], len = ex * ex + ez * ez;
    const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / len)) : 0;
    best = Math.min(best, Math.hypot(x - a[0] - t * ex, z - a[1] - t * ez));
  });
  return inside ? 0 : best;
}
