import * as THREE from 'three';
import type { Vec3 } from '../sim/part';

const v = new THREE.Vector3();

/** Der Ausleger schwenkt zum letzten Haufen, der Greifer pendelt zwischen Boden und Ladung. `hoist`: Drehpunkt und Reichweite */
export function swing(body: THREE.Object3D, arm: THREE.Object3D, claw: THREE.Object3D, hoist: readonly [number, number, number, number], grab: Vec3 | null, time: number) {
  const cycle = grab ? (time * 0.35) % 1 : 0, side = grab ? 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2) : 0;
  let turn = Math.PI;
  if (grab) {
    body.updateMatrixWorld();
    body.worldToLocal(v.set(...grab));
    turn = Math.atan2(v.x - hoist[0], v.z - hoist[2]);
  }
  const at = Math.PI + Math.atan2(Math.sin(turn - Math.PI), Math.cos(turn - Math.PI)) * side;
  arm.rotation.y = at;
  claw.position.set(hoist[0] + Math.sin(at) * hoist[3], hoist[1] + 1.9 - 2.6 * side ** 4, hoist[2] + Math.cos(at) * hoist[3]);
  claw.rotation.y = at;
}
