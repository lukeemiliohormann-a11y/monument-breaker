import * as THREE from 'three';
import { locale } from '../data/i18n';
import type { Vec3 } from '../sim/part';
import type { Session } from '../world/Session';

const POOL = 14, MARKERS = 6;

/** Schadenszahlen und die orangen Warnzeichen an ueberlasteten Stuetzen */
export class Labels {
  readonly group = new THREE.Group();
  private free: { sprite: THREE.Sprite; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; life: number; v: THREE.Vector3; size: number }[] = [];
  private next = 0;
  private markers: THREE.Sprite[] = [];
  private warnTex: THREE.CanvasTexture;

  constructor() {
    for (let i = 0; i < POOL; i++) {
      const c = document.createElement('canvas');
      c.width = 160; c.height = 80;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 10;
      this.group.add(sprite);
      this.free.push({ sprite, ctx: c.getContext('2d')!, tex, life: 0, v: new THREE.Vector3(), size: 1 });
    }
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ff6b00';
    g.beginPath(); g.moveTo(48, 6); g.lineTo(92, 88); g.lineTo(4, 88); g.closePath(); g.fill();
    g.strokeStyle = '#1b1c1d'; g.lineWidth = 7; g.lineJoin = 'miter';
    g.beginPath(); g.moveTo(50, 32); g.lineTo(42, 50); g.lineTo(54, 60); g.lineTo(46, 80); g.stroke();
    this.warnTex = new THREE.CanvasTexture(c);
    this.warnTex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < MARKERS; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.warnTex, depthTest: false, fog: false, toneMapped: false }));
      m.visible = false;
      m.renderOrder = 9;
      this.group.add(m);
      this.markers.push(m);
    }
  }

  /** Was ein zerschlagener Brocken oder ein Einsturz gerade eingebracht hat */
  cash(pos: Vec3, gain: number, size: number) {
    this.show(pos, [0, 1, 0], `+${gain.toLocaleString(locale(), { notation: 'compact', maximumSignificantDigits: 3 })} €`, size, false);
  }
  damage(pos: Vec3, normal: Vec3, amount: number, size: number, crit: boolean) {
    const text = amount.toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: amount < 10 ? 1 : 0 });
    this.show(pos, normal, crit ? `${text}!` : text, size, crit);
  }
  private show(pos: Vec3, normal: Vec3, label: string, size: number, crit: boolean) {
    const f = this.free[this.next++ % POOL];
    f.ctx.clearRect(0, 0, 160, 80);
    f.ctx.font = '700 58px "Barlow Condensed", sans-serif';
    f.ctx.textAlign = 'center'; f.ctx.textBaseline = 'middle';
    f.ctx.lineWidth = 9; f.ctx.strokeStyle = 'rgba(24,25,26,.85)';
    f.ctx.strokeText(label, 80, 42);
    f.ctx.fillStyle = '#fff';
    f.ctx.fillText(label, 80, 42);
    f.tex.needsUpdate = true;
    f.life = crit ? 0.95 : 0.7;
    f.size = size * (crit ? 1.7 : 1);
    f.v.set(normal[0] * 0.5 + (Math.random() - 0.5) * 0.7, 1.05, normal[2] * 0.5 + (Math.random() - 0.5) * 0.7);
    f.sprite.position.set(pos[0] + normal[0] * 0.12, pos[1] + 0.12, pos[2] + normal[2] * 0.12);
    f.sprite.visible = true;
  }

  update(dt: number, time: number, session: Session, alarmAt: number) {
    for (const f of this.free) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.sprite.visible = f.life > 0;
      f.v.y -= 2.1 * dt;
      f.sprite.position.addScaledVector(f.v, dt);
      const pop = 1 + 0.35 * Math.max(0, (f.life - 0.6) / 0.1);
      f.sprite.scale.set(f.size * 2 * pop, f.size * pop, 1);
      f.sprite.material.opacity = Math.min(1, f.life * 4);
    }
    const { graph } = session.sim;
    const seen = new Set<string>();
    const hot = graph.parts.filter((p) => p.row && graph.isStanding(p.id) && graph.stress(p.id) >= alarmAt)
      .sort((a, b) => graph.stress(b.id) - graph.stress(a.id))
      .filter((p) => { const k = p.name.replace(/-\d+$/, ''); return !seen.has(k) && seen.add(k); });
    this.markers.forEach((m, i) => {
      const p = hot[i];
      m.visible = !!p;
      if (!p) return;
      const out = p.halfExtents[2] + 0.12;
      if (p.yaw !== undefined) m.position.set(p.pos[0] + Math.sin(p.yaw) * out, 1.7, p.pos[2] + Math.cos(p.yaw) * out);
      else m.position.set(p.pos[0] + Math.sign(p.pos[0]) * 0.28, p.shaft ? 1.7 : p.pos[1], p.pos[2] + Math.sign(p.pos[2]) * (p.halfExtents[2] + 0.05));
      m.scale.setScalar(0.4 + Math.sin(time * (p.state === 'cracking' ? 30 : 6)) * 0.035);
    });
  }

  dispose() {
    for (const f of this.free) { f.tex.dispose(); f.sprite.material.dispose(); }
    for (const m of this.markers) m.material.dispose();
    this.warnTex.dispose();
  }
}
