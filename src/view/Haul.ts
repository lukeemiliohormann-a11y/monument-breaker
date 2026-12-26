import * as THREE from 'three';
import balance from '../data/balance.json';
import type { Session } from '../world/Session';
import { bargeBoom, bargeGrab } from './bargeShapes';
import { swing } from './crane';
import { DIGGER, diggerCab, diggerChisel, diggerTracks } from './diggerShapes';
import { kitMaterial } from './kit';
import type { Look } from './looks';
import { TRUCK_HOIST, truckHull } from './truckShapes';

/** Zeichnet Muldenkipper und Abbruchbagger. Reine Anzeige. */
export class Haul {
  readonly group = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private wagons: THREE.Group[] = [];
  private diggers: THREE.Group[] = [];
  private aim: number[] = [];

  constructor(look: Look, most: number, digging = 0) {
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
    if (!digging) return;
    const tracks = diggerTracks(), cab = diggerCab(), chisel = diggerChisel();
    this.trash.push(tracks, cab, chisel);
    for (let i = 0; i < digging; i++) {
      const digger = new THREE.Group(), top = new THREE.Group();
      top.add(new THREE.Mesh(cab, paint), new THREE.Mesh(chisel, paint));
      top.position.y = DIGGER.deck;
      digger.add(new THREE.Mesh(tracks, paint), top);
      digger.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      digger.visible = false;
      this.diggers.push(digger);
      this.group.add(digger);
    }
  }

  /** Alles einmal zeigen, damit die Shader vor dem ersten Blick fertig sind */
  warm(on: boolean) { for (const w of [...this.wagons, ...this.diggers]) w.visible = on; }

  update(alpha: number, time: number, session: Session) {
    this.diggers.forEach((digger, i) => {
      const d = session.diggers[i];
      digger.visible = !!d;
      if (!d) return;
      const off = Math.atan2(Math.sin(d.yaw - d.yawFrom), Math.cos(d.yaw - d.yawFrom)), yaw = d.yawFrom + off * alpha, x = d.from[0] + (d.pos[0] - d.from[0]) * alpha, z = d.from[2] + (d.pos[2] - d.from[2]) * alpha;
      digger.position.set(x, d.tip ? 0.006 * Math.sin(time * 46 + i) : 0, z);
      digger.rotation.y = yaw;
      // Der Oberwagen dreht sich ruhig zum Ziel, der Meissel haemmert nur dort
      const want = d.tip ? Math.atan2(d.tip[0] - x, d.tip[2] - z) : this.aim[i] ?? yaw, now = this.aim[i] ?? want;
      this.aim[i] = now + Math.atan2(Math.sin(want - now), Math.cos(want - now)) * 0.12;
      const [, top] = digger.children;
      top.rotation.y = this.aim[i] - yaw;
      top.children[1].position.z = d.tip ? 0.07 * Math.abs(Math.sin(time * Math.PI / balance.digger.every * 4)) : 0;
    });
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
