import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../sim/part';
import type { Site } from '../world/site';
import type { Session } from '../world/Session';
import { bargeBoom, bargeGrab, bargeHull, HOIST } from './bargeShapes';
import { kitMaterial } from './kit';
import type { Look } from './looks';

/** Hoehe des Wasserspiegels ueber dem Grund. Das Becken ist flach, der Spieler watet darin. */
export const WATER = 0.22;
/** Wie weit das Meer reicht, ehe der Dunst es schliesst */
const SEA = 450;

/** Hafenbecken mit Lastkaehnen und der Pfeil, der die Fallrichtung zeigt. Reine Anzeige. */
export class Harbor {
  readonly group = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private time = { value: 0 };
  private hulls: THREE.Group[] = [];
  private arrow: THREE.Mesh;
  private asked = 0;
  private stood = -Infinity;
  private tilt: ReturnType<Session['sim']['graph']['lean']> = null;
  private v = new THREE.Vector3();

  constructor(site: Site, look: Look, most: number) {
    const { edge } = site.basin!, sea = this.keep(new THREE.PlaneGeometry(2 * SEA, SEA + edge));
    const water = new THREE.Mesh(sea, this.keep(this.surface(look)));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, WATER, (edge - SEA) / 2);
    water.receiveShadow = true;
    this.group.add(water);

    const paint = this.keep(kitMaterial(look.finished ? look.colors.dust : 0xb5b5b3)), hull = this.keep(bargeHull()), boom = this.keep(bargeBoom()), grab = this.keep(bargeGrab());
    for (let i = 0; i < most; i++) {
      const ship = new THREE.Group(), arm = new THREE.Mesh(boom, paint), claw = new THREE.Mesh(grab, paint);
      ship.add(new THREE.Mesh(hull, paint), arm, claw);
      arm.position.set(HOIST[0], HOIST[1], HOIST[2]);
      ship.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      ship.visible = false;
      this.hulls.push(ship);
      this.group.add(ship);
    }

    // Rund, damit er auch vom Boden aus als Pfeil zu lesen ist
    const shaft = new THREE.CylinderGeometry(0.7, 0.7, 11, 12).translate(0, 5.5, 0), tip = new THREE.ConeGeometry(2.4, 6, 20).translate(0, 14, 0);
    this.arrow = new THREE.Mesh(this.keep(mergeGeometries([shaft, tip])!.rotateX(Math.PI / 2)), this.keep(new THREE.MeshStandardMaterial({ color: 0x1b1f21, roughness: 0.7 })));
    shaft.dispose(); tip.dispose();
    this.arrow.visible = false;
    this.arrow.castShadow = true;
    this.group.add(this.arrow);
  }

  private keep<T extends { dispose(): void }>(x: T) { this.trash.push(x); return x; }

  /** Kleine Wellen aus drei Sinusreihen, weit weg geglaettet, damit nichts flimmert */
  private surface(look: Look) {
    const mat = new THREE.MeshStandardMaterial({ color: look.finished ? 0x2f5560 : 0x7d868b, roughness: 0.16, metalness: 0, transparent: true, opacity: 0.86, depthWrite: false });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vSea;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec2 w = vSea.xz; float calm = 1.0 / (1.0 + 0.0009 * dot(w - cameraPosition.xz, w - cameraPosition.xz));
          vec2 slope = 0.05 * vec2(0.8, 0.6) * cos(dot(w, vec2(0.8, 0.6)) * 0.9 + uTime * 0.9)
            + 0.045 * vec2(-0.5, 0.87) * cos(dot(w, vec2(-0.5, 0.87)) * 2.3 - uTime * 1.3)
            + 0.04 * vec2(0.96, -0.28) * cos(dot(w, vec2(0.96, -0.28)) * 5.1 + uTime * 2.1);
          normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x * calm, 1.0, -slope.y * calm)), 0.0)).xyz);`);
    };
    return mat;
  }

  /** Alles einmal zeigen, damit die Shader vor dem ersten Blick fertig sind */
  warm(on: boolean) { for (const h of [...this.hulls, this.arrow]) h.visible = on; }

  update(alpha: number, time: number, session: Session) {
    this.time.value = time;
    this.hulls.forEach((ship, i) => {
      const b = session.barges[i];
      ship.visible = !!b;
      if (!b) return;
      const off = Math.atan2(Math.sin(b.yaw - b.yawFrom), Math.cos(b.yaw - b.yawFrom)), yaw = b.yawFrom + off * alpha;
      ship.position.set(b.from[0] + (b.pos[0] - b.from[0]) * alpha, WATER + 0.04 * Math.sin(time * 0.9 + i * 2), b.from[2] + (b.pos[2] - b.from[2]) * alpha);
      ship.rotation.set(0.008 * Math.sin(time * 0.7 + i), yaw, 0.012 * Math.sin(time * 0.8 + i * 3), 'YXZ');
      this.reach(ship, b.grab, time + i * 1.7);
    });
    if (time < this.asked && this.asked - time < 1) return;
    this.asked = time + 0.25;
    const { sim } = session;
    const tilt = sim.graph.lean();
    if (tilt) { this.tilt = tilt; this.stood = time; }
    this.arrow.visible = !!tilt && tilt.pull > 0.04 && sim.economy.levels.fallrichtung > 0;
    if (!this.tilt || !this.arrow.visible) return;
    const { pivot: [x, z], dir: [a, b], pull } = this.tilt;
    this.arrow.position.set(x + a * 18, 9.5, z + b * 18);
    this.arrow.rotation.y = Math.atan2(a, b);
    this.arrow.scale.set(1, 1, 0.35 + 0.65 * pull);
  }

  /** Fusspunkt und Fallrichtung, wenn gerade der Turm selbst abgerissen ist und nicht bloss die Rampe: Eben stand er noch und hing schon ueber */
  falls(time: number) { return this.tilt && this.tilt.pull > 0.5 && time - this.stood < 1 ? this.tilt : null; }

  /** Der Ausleger schwenkt zum letzten Haufen, der Greifer pendelt zwischen Wasser und Deck */
  private reach(ship: THREE.Group, grab: Vec3 | null, time: number) {
    const [, arm, claw] = ship.children, cycle = grab ? (time * 0.35) % 1 : 0, side = grab ? 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2) : 0;
    let turn = Math.PI;
    if (grab) {
      ship.updateMatrixWorld();
      ship.worldToLocal(this.v.set(...grab));
      turn = Math.atan2(this.v.x - HOIST[0], this.v.z - HOIST[2]);
    }
    const at = Math.PI + Math.atan2(Math.sin(turn - Math.PI), Math.cos(turn - Math.PI)) * side;
    arm.rotation.y = at;
    claw.position.set(HOIST[0] + Math.sin(at) * HOIST[3], 3.2 - 2.6 * side ** 4, HOIST[2] + Math.cos(at) * HOIST[3]);
    claw.rotation.y = at;
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}
