import RAPIER from '@dimforge/rapier3d-compat';
import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import { add, scale } from './math';
import { WALLS, type PhysicsWorld } from './PhysicsWorld';

const B = balance.player;
const HALF = B.height / 2;

export class Player {
  /** Fusspunkt */
  pos: Vec3;
  from: Vec3;
  grounded = true;
  private vy = 0;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;
  private walk: [number, number] = [0, 0];
  stride = 0;

  constructor(private physics: PhysicsWorld, spawn: Vec3) {
    this.pos = this.from = spawn;
    const { world } = physics;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn[0], spawn[1] + HALF, spawn[2]));
    // Gruppe Spieler trifft nur Boden, stehende Teile und Brocken, nicht ganze Verbaende
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF - B.radius, B.radius).setCollisionGroups((16 << 16) | 7), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.4, 0.15, false);
    this.controller.enableSnapToGround(0.3);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
  }

  eye(): Vec3 { return add(this.pos, [0, B.eyeHeight, 0]); }
  chest(): Vec3 { return add(this.pos, [0, 1.1, 0]); }

  teleport(pos: Vec3) {
    this.pos = this.from = pos;
    this.vy = 0;
    this.walk = [0, 0];
    const at = { x: pos[0], y: pos[1] + HALF, z: pos[2] };
    this.body.setTranslation(at, true);
    this.body.setNextKinematicTranslation(at);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
  }

  /** Sitzt im Fahrzeug und wird mitgenommen */
  ride(pos: Vec3) {
    this.from = this.pos;
    this.pos = pos;
    this.vy = 0;
    this.walk = [0, 0];
    this.body.setNextKinematicTranslation({ x: pos[0], y: pos[1] + HALF, z: pos[2] });
  }

  /** Gibt zurueck, ob gerade abgesprungen wurde */
  step(dt: number, side: number, forward: number, yaw: number, jump: boolean, speed: number) {
    const n = Math.max(1, Math.hypot(side, forward));
    const wx = ((side * Math.cos(yaw) - forward * Math.sin(yaw)) / n) * speed;
    const wz = ((-side * Math.sin(yaw) - forward * Math.cos(yaw)) / n) * speed;
    const grip = 1 - Math.exp(-dt * (this.grounded ? 16 : 5));
    this.walk = [this.walk[0] + (wx - this.walk[0]) * grip, this.walk[1] + (wz - this.walk[1]) * grip];
    const jumped = jump && this.grounded;
    if (jumped) this.vy = B.jumpSpeed;
    else if (this.grounded) this.vy = -1;
    this.vy -= balance.physics.gravity * 1.35 * dt;

    const push = this.shove();
    const wish = add(scale([this.walk[0], 0, this.walk[1]], dt), add(scale(push, dt), [0, this.vy * dt, 0]));
    // Brocken sperren den Weg nicht, sie druecken nur (siehe shove)
    this.controller.computeColliderMovement(this.collider, { x: wish[0], y: wish[1], z: wish[2] }, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, WALLS);
    const m = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded() && !(jumped);
    if (this.vy > 0 && m.y < wish[1] * 0.5) this.vy = 0;
    this.from = this.pos;
    this.pos = [this.pos[0] + m.x, Math.max(0, this.pos[1] + m.y), this.pos[2] + m.z];
    if (this.grounded) this.stride += Math.hypot(m.x, m.z);
    this.body.setNextKinematicTranslation({ x: this.pos[0], y: this.pos[1] + HALF, z: this.pos[2] });
    return jumped;
  }

  /** Brocken im Koerper des Spielers schieben ihn sanft hinaus */
  private shove(): Vec3 {
    let x = 0, z = 0;
    for (const d of this.physics.debris) {
      if (d.kind !== 'piece') continue;
      const [px, py, pz] = d.to.pos, half = d.pieces[0].half;
      if (py - half[1] > this.pos[1] + B.height || py + half[1] < this.pos[1] + 0.1) continue;
      const reach = B.radius + Math.min(half[0], half[2]);
      const dx = this.pos[0] - px, dz = this.pos[2] - pz, dist = Math.hypot(dx, dz);
      if (dist >= reach) continue;
      const depth = 1 - dist / reach;
      x += ((dx || 0.01) / (dist || 0.01)) * depth;
      z += (dz / (dist || 0.01)) * depth;
    }
    const len = Math.hypot(x, z);
    return len > 1e-4 ? scale([x / len, 0, z / len], Math.min(1, len * 2) * B.pushSpeed) : [0, 0, 0];
  }
}
