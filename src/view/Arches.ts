import * as THREE from 'three';
import type { PartDef } from '../sim/part';
import { BlockMesh } from './blockMaterial';

type Arched = Pick<PartDef, 'arch' | 'halfExtents'>;
/** Oeffnung im Verhaeltnis zum Bauteil: halbe Breite, Hoehe und Hoehe des Kaempfers. Fast gleiche Boegen teilen sich eine Form. */
const shapeOf = ({ arch, halfExtents: [w, h] }: Arched) => {
  const { half, high } = arch!, round = (v: number) => Math.round(v * 40) / 40;
  return [round(half / (2 * w)), round(high / (2 * h)), round((high - half) / (2 * h))] as const;
};
const keyOf = (p: Arched) => shapeOf(p).join();

/** Einheitswuerfel mit einer Bogenoeffnung, die unten offen ist */
export function archGeometry([half, high, spring]: readonly [number, number, number]) {
  const s = new THREE.Shape(), y = spring - 0.5;
  s.moveTo(-0.5, -0.5).lineTo(-half, -0.5);
  if (spring > 0) s.lineTo(-half, y);
  s.absellipse(0, y, half, high - spring, Math.PI, 0, true, 0);
  if (spring > 0) s.lineTo(half, -0.5);
  s.lineTo(0.5, -0.5).lineTo(0.5, 0.5).lineTo(-0.5, 0.5).closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.5);
}

/** Bogenfelder: je Form ein Netz. Statik und Treffer rechnen weiter mit dem Quader. */
export class Arches {
  readonly meshes: BlockMesh[] = [];
  private of = new Map<string, BlockMesh>();

  constructor(parts: readonly Arched[], material: THREE.Material, shadow = true) {
    const count = new Map<string, { n: number; first: Arched }>();
    for (const p of parts) if (p.arch) { const k = keyOf(p), c = count.get(k); if (c) c.n++; else count.set(k, { n: 1, first: p }); }
    for (const [k, { n, first }] of count) {
      const mesh = new BlockMesh(n, material, shadow, archGeometry(shapeOf(first)));
      this.of.set(k, mesh);
      this.meshes.push(mesh);
    }
  }
  /** Netz fuer dieses Bauteil, `undefined` ohne Bogen */
  mesh(p: Arched) { return p.arch && this.of.get(keyOf(p)); }
  begin() { for (const m of this.meshes) m.begin(); }
  end() { for (const m of this.meshes) m.end(); }
  dispose() { for (const m of this.meshes) m.dispose(); }
}
