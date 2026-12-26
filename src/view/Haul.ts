import * as THREE from 'three';
import type { Session } from '../world/Session';
import { bargeBoom, bargeGrab } from './bargeShapes';
import { swing } from './crane';
import { kitMaterial } from './kit';
import type { Look } from './looks';
import { TRUCK_HOIST, truckHull } from './truckShapes';

/** Zeichnet die Muldenkipper. Reine Anzeige. */
export class Haul {
  readonly group = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private wagons: THREE.Group[] = [];

  constructor(look: Look, most: number) {
    const paint = kitMaterial(look.finished ? look.colors.dust : 0xb5b5b3), hull = truckHull(), boom = bargeBoom(), grab = bargeGrab();
    this.trash.push(paint, hull, boom, grab);
    for (let i = 0; i < most; i++) {
      const wagon = new THREE.Group(), arm = new THREE.Mesh(boom, paint), claw = new THREE.Mesh(grab, paint);
      wagon.add(new THREE.Mesh(hull, paint), arm, claw);
      arm.position.set(TRUCK_HOIST[0], TRUCK_HOIST[1], TRUCK_HOIST[2]);
      wagon.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      wagon.visible = false;
      this.wagons.push(wagon);
      this.group.add(wagon);
    }
  }

  /** Alles einmal zeigen, damit die Shader vor dem ersten Blick fertig sind */
  warm(on: boolean) { for (const w of this.wagons) w.visible = on; }

  update(alpha: number, time: number, session: Session) {
    this.wagons.forEach((wagon, i) => {
      const t = session.trucks[i];
      wagon.visible = !!t;
      if (!t) return;
      const off = Math.atan2(Math.sin(t.yaw - t.yawFrom), Math.cos(t.yaw - t.yawFrom)), rolling = t.pos !== t.from;
      wagon.position.set(t.from[0] + (t.pos[0] - t.from[0]) * alpha, rolling ? 0.012 * Math.sin(time * 17 + i) : 0, t.from[2] + (t.pos[2] - t.from[2]) * alpha);
      wagon.rotation.y = t.yawFrom + off * alpha;
      swing(wagon, wagon.children[1], wagon.children[2], TRUCK_HOIST, t.grab, time + i * 1.7);
    });
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}
