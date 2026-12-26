import * as THREE from 'three';
import type { Vec3 } from '../sim/part';

const smooth = (t: number) => t * t * (3 - 2 * t);
const noise = (t: number, s: number) => Math.sin(t * 31.7 + s) * 0.55 + Math.sin(t * 57.3 + s * 2.1) * 0.3 + Math.sin(t * 93.1 + s * 3.7) * 0.15;

/** Ich-Sicht mit Ruck und Beben, dazu eine Einsturzkamera, die ein- und ausblendet */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(74, 1, 0.05, 2000);
  private trauma = 0;
  private kick = 0;
  private kickV = 0;
  private roll = 0;
  private film: { from: number; pos: THREE.Vector3; look: THREE.Vector3; end: number } | null = null;
  private clock = 0;
  private eyeQ = new THREE.Quaternion();
  private filmQ = new THREE.Quaternion();
  private helper = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  /** Uebergang zur Einsturzkamera, 0 Ich-Sicht, 1 ganz draussen */
  blend = 0;

  /** Kameraruck, in den Einstellungen abschaltbar */
  steady = false;

  shake(amount: number) { if (!this.steady) this.trauma = Math.min(1, this.trauma + amount); }
  punch(amount: number) { if (this.steady) return; this.kickV -= amount; this.roll += (Math.random() - 0.5) * amount * 0.05; }

  /** Blickt schraeg von der Seite des Spielers, abgewandt von `avoid` */
  startFilm(focus: Vec3, avoid: Vec3, span: number, hall = false) {
    const dx = this.eye.x - focus[0], dz = this.eye.z - focus[2];
    const r = Math.max(11.5, 6 + span * 1.75), front = Math.atan2(dx, dz);
    const free = (a: number) => Math.hypot(focus[0] + Math.sin(a) * r * 0.6 - avoid[0], focus[2] + Math.cos(a) * r * 0.6 - avoid[2]);
    let a = free(front + 0.75) > free(front - 0.75) ? front + 0.75 : front - 0.75;
    // Vor breiten Bauten bleibt die Kamera auf der Laengsseite, sonst stuende sie im Nachbarhaus
    if (span > 5) { const side = Math.cos(front) >= 0 ? 0 : Math.PI; a = side + Math.sign(Math.sin(front - side) || 1) * 0.42; }
    // Eine lange Halle steht quer dazu, dort liegt die Laengsseite links und rechts
    if (hall) { const side = Math.sin(front) >= 0 ? 1 : -1; a = side * (Math.PI / 2 - (Math.cos(front) >= 0 ? 0.42 : -0.42)); }
    this.film = {
      from: this.clock, end: Infinity,
      pos: new THREE.Vector3(focus[0] + Math.sin(a) * r, 1.2 + focus[1] * 0.3, focus[2] + Math.cos(a) * r), look: new THREE.Vector3(focus[0], focus[1] * 0.48, focus[2]),
    };
  }
  /** Ein Streifen aus einem runden Bau: von aussen schraeg an der Wand entlang, damit die Welle ins Bild laeuft */
  startRing([x, , z]: Vec3) {
    const l = Math.hypot(x, z) || 1, ox = x / l, oz = z / l, side = (this.eye.x - x) * oz - (this.eye.z - z) * ox >= 0 ? 1 : -1;
    this.film = {
      from: this.clock, end: Infinity,
      pos: new THREE.Vector3(x + ox * 36 + oz * side * 30, 7, z + oz * 36 - ox * side * 30), look: new THREE.Vector3(x, 17, z),
    };
  }
  /** Ein fallender Turm: weit von der Seite, damit er vom Fuss bis zur Spitze ins Bild passt. `dir` ist seine Fallrichtung. */
  startFall([x, z]: readonly [number, number], [a, b]: readonly [number, number], height: number) {
    const side = (this.eye.x - x) * b - (this.eye.z - z) * a >= 0 ? 1 : -1, on = height * 0.38, out = height * 1.08;
    this.film = {
      from: this.clock, end: Infinity,
      pos: new THREE.Vector3(x + a * on + b * side * out, height * 0.13, z + b * on - a * side * out), look: new THREE.Vector3(x + a * height * 0.26, height * 0.4, z + b * height * 0.26),
    };
  }
  /** Laesst die Einsturzkamera nach `delay` echten Sekunden auslaufen */
  endFilm(delay: number) { if (this.film) this.film.end = Math.min(this.film.end, this.clock + delay); }
  get filming() { return this.film !== null; }

  update(dt: number, eye: Vec3, yaw: number, pitch: number, stride: number, moving: number) {
    this.clock += dt;
    const t = this.clock;
    this.kickV += (-this.kick * 420 - this.kickV * 26) * dt;
    this.kick += this.kickV * dt;
    this.roll *= Math.exp(-dt * 11);
    this.trauma = Math.max(0, this.trauma - dt * 0.85);
    const s = this.trauma * this.trauma;

    this.eye.set(eye[0], eye[1] + Math.abs(Math.sin(stride * 1.65)) * 0.028 * moving, eye[2]);
    this.eyeQ.setFromEuler(new THREE.Euler(pitch + this.kick, yaw, this.roll, 'YXZ'));
    this.blend = 0;
    if (this.film) {
      const f = this.film;
      const inn = Math.min(1, (t - f.from) / 0.35), out = Math.max(0, Math.min(1, (t - f.end) / 0.5));
      this.blend = smooth(inn) * (1 - smooth(out));
      if (out >= 1) this.film = null;
      else {
        f.pos.addScaledVector(new THREE.Vector3(f.look.z - f.pos.z, 0, f.pos.x - f.look.x).normalize(), dt * 0.35);
        this.filmQ.setFromRotationMatrix(this.helper.lookAt(f.pos, f.look, this.up));
        this.eye.lerp(f.pos, this.blend);
        this.eyeQ.slerp(this.filmQ, this.blend);
      }
    }
    this.camera.position.copy(this.eye).add(new THREE.Vector3(noise(t, 1), noise(t, 5), noise(t, 9)).multiplyScalar(s * 0.12));
    this.camera.quaternion.copy(this.eyeQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(t, 2) * s * 0.045, noise(t, 4) * s * 0.045, noise(t, 7) * s * 0.05)));
    const fov = 74 - this.blend * 20;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }
}
