import * as THREE from 'three';
import type { Site } from '../world/site';
import { hash } from './Blocks';
import { Grounds } from './Grounds';
import { plantHyde } from './hydePlan';
import type { Look } from './looks';
import { elm, linden } from './plants';

/** Hyde Park im Mai 1851: Kiesplatz, Rasen, alte Baeume und die drei Ulmen, um die der Palast gebaut wurde. Reine Kulisse. */
export class Hyde extends Grounds {
  constructor(site: Site, look: Look) {
    super(look);
    const [hx, hz] = site.half;
    this.trees(site, plantHyde(site), (t) => Math.max(Math.abs(t.x) - hx, Math.abs(t.z) - hz) > 30);
    site.props.filter((p) => p.kind === 'ulme').forEach(({ pos: [x, , z] }, i) => {
      const { wood, leaves } = elm(1 + i), here = [{ x, z, size: 1, yaw: hash(i * 7) * 6.3, tint: 1 }];
      this.plant(here, leaves, this.foliage(), false).renderOrder = 1;
      this.plant(here, wood, this.bark(), false);
    });
    this.furniture(site);
    this.horizon();
    this.turf(site);
  }

  /** Waldrand im Dunst hinter den Laengsfluegeln */
  private horizon() {
    const at = (a: number, k: number) => ({ x: Math.sin(a) * (345 * k), z: Math.cos(a) * (215 * k) });
    for (const k of [0, 1]) {
      const ring = Array.from({ length: 130 }, (_, i) => ({ ...at(((i + hash(i + k * 200)) / 130) * Math.PI * 2, 1 + 0.12 * hash(i * 3 + k)), size: 2 + 0.9 * hash(i * 7 + k), yaw: hash(i) * 6.3, tint: 0.72 + 0.3 * hash(i * 11 + k) }));
      this.plant(ring, linden(11 + k, true, true).leaves, this.foliage(), true);
    }
    const n = 200, pos: number[] = [], nor: number[] = [], index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const { x, z } = at((i / n) * Math.PI * 2, 1.13), l = Math.hypot(x, z), h = 11 * (0.75 + 0.3 * hash((i % n) + 500));
      pos.push(x, 0, z, x, h, z);
      nor.push((-x / l) * 0.8, 0.6, (-z / l) * 0.8, (-x / l) * 0.5, 0.85, (-z / l) * 0.5);
      if (i < n) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    }
    const geo = this.keep(new THREE.BufferGeometry()), mat = this.keep(new THREE.MeshStandardMaterial({ color: this.look.colors.leaves, roughness: 1, side: THREE.DoubleSide }));
    mat.color.multiplyScalar(0.45);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(index);
    this.group.add(new THREE.Mesh(geo, mat));
  }
}
