import * as THREE from 'three';
import { FOOT, PALAST } from '../sim/buildings/kristallpalast';
import type { Site } from '../world/site';
import { BlockMesh, createBlockMaterial } from './blockMaterial';

const M = PALAST.module;
/** Halbe Breite und Hoehe der drei Stufen in Fuss. Hoehen nach dem Plan von 1851, die Breiten sind geschaetzt. */
const TIERS = [[204, 23], [132, 43], [60, 63]] as const;

/** Die beiden Laengsfluegel des Kristallpalasts als Kulisse. Sie sind schon vom Querschiff getrennt und haben keine Statik. */
export class Wings {
  readonly group = new THREE.Group();
  private mats: THREE.Material[] = [];
  private meshes: BlockMesh[] = [];

  constructor({ wings }: Site) {
    const { from, to } = wings!, bays = Math.floor((to - from) / M), m = new THREE.Matrix4();
    const mat = createBlockMaterial(), frame = new BlockMesh(4200, mat, false), body = new BlockMesh(40, mat, false);
    this.mats.push(mat);
    this.meshes.push(frame, body);
    frame.begin(); body.begin();
    const put = (to: BlockMesh, x: number, y: number, z: number, w: number, h: number, d: number, tone: number) => to.push(m.makeScale(w, h, d).setPosition(x, y, z), tone, 0, 0, 0);
    for (const s of [-1, 1]) {
      const long = bays * M, mid = s * (from + long / 2);
      TIERS.forEach(([half, high], i) => {
        const z = half * FOOT, h = high * FOOT, low = i ? TIERS[i - 1][1] * FOOT : 0;
        put(body, mid, h / 2, 0, long - 0.4, h - 0.2, 2 * z - 0.4, 0.87);
        for (const e of [-1, 1]) {
          put(frame, mid, h - 0.45, e * z, long, 0.9, 0.3, 0.7);
          for (let b = 0; b <= bays * 3; b++) put(frame, s * (from + (b * M) / 3), (low + h) / 2, e * z, b % 3 ? 0.12 : 0.32, h - low, b % 3 ? 0.16 : 0.32, 0.7);
          put(frame, s * (from + (e > 0 ? 0 : long)), h - 0.45, 0, 0.3, 0.9, 2 * z, 0.7);
          for (let c = 0; c <= Math.round((2 * z) / M) * 3; c++) put(frame, s * (from + (e > 0 ? 0 : long)), (low + h) / 2, -z + (c * M) / 3, c % 3 ? 0.16 : 0.32, h - low, c % 3 ? 0.12 : 0.32, 0.7);
        }
      });
    }
    frame.end(); body.end();
    this.group.add(frame.mesh, body.mesh);
  }

  dispose() { for (const m of this.meshes) m.dispose(); for (const m of this.mats) m.dispose(); }
}
