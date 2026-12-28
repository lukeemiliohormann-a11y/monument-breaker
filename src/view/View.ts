import * as THREE from 'three';
import balance from '../data/balance.json';
import type { BuildingId } from '../sim/Economy';
import { nearestOnPart, type Vec3 } from '../sim/part';
import type { WorldEvent } from '../world/events';
import type { Session } from '../world/Session';
import { AudioEngine } from './AudioEngine';
import { Blocks } from './Blocks';
import { CameraRig } from './CameraRig';
import { FEEL, type HandTool } from './feel';
import { Flames } from './Flames';
import { Harbor } from './Harbor';
import { Haul } from './Haul';
import { Gear } from './Gear';
import { Hand } from './Hand';
import { Labels } from './Labels';
import { GREY, LOOKS, type Look, wide } from './looks';
import type { DustFront } from './DustFront';
import { crop, Pace } from './Pace';
import { Particles } from './Particles';
import { loadPhotos, uploadPhotos } from './photos';
import { TONE } from './palette';
import { Shade, shaded, type Occluder } from './Shade';
import { Stage } from './Stage';
import { veil } from './veil';

/** Setzt Weltereignisse in Bild, Ton und Zeitgefuehl um. Aendert nie den Spielstand. */
export class View {
  readonly audio = new AudioEngine();
  readonly renderer: THREE.WebGLRenderer;
  private stage!: Stage;
  private blocks!: Blocks;
  private particles!: Particles;
  private labels!: Labels;
  private gear!: Gear;
  /** Nur am Leuchtturm */
  private harbor: Harbor | null = null;
  /** Nur auf Baustellen mit Ringstrasse */
  private haul: Haul | null = null;
  private flames!: Flames;
  private shade: Shade | null = null;
  private stood = -1;
  /** Bis wohin der Rauch jeder Rakete schon steht */
  private trails = new Map<number, Vec3>();
  private session!: Session;
  /** Heller Blitz bei kritischen Treffern und grossen Aufschlaegen */
  private flash = 0;
  private hand = new Hand();
  private rig = new CameraRig();
  private pace = new Pace();
  private ratio = 1;
  private room = new THREE.Vector2();
  /** Ab hier wartet der Prozessor womoeglich nur noch auf die Grafik */
  private prepared = 0;
  private time = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private moving = 0;
  /** Zeitlupe: `floor` haelt fuer `hold` echte Sekunden, danach laeuft die Zeit wieder an */
  private slow = { floor: 1, hold: 0 };
  private scale = 1;
  private filmTimeout = 0;
  /** Sekunden seit Beginn der Einsturzkamera */
  private filmed = 0;
  /** Wie dicht es gerade um die Kamera staubt */
  private haze = 0;
  /** Rest des Schwenks beim Ein- und Aussteigen */
  private hop: Vec3 = [0, 0, 0];
  private seen: Vec3 | null = null;
  /** Abschaltbar in den Einstellungen */
  options = { shake: true, slowmo: true, flashes: true };
  /** Vorschau eines Aussehens, das noch nicht freigegeben ist */
  preview: Partial<Record<BuildingId, Look>> = {};
  private look: Look = GREY;
  /** Splitter der Quadriga: Gruenspan, umgerechnet auf die Grundfarbe des Steins */
  private copper = new THREE.Color();
  /** Wann der erste Treffer sichtbar wurde, fuer die Abnahme */
  readonly shown = { hits: 0, first: 0, smashes: 0 };
  /** Geld aus zerschlagenem Schutt, gesammelt bis zur naechsten Zahl: Der Presslufthammer trifft sechzehnmal je Sekunde */
  private till = { sum: 0, at: 0 };
  /** Kette, deren Klang noch auf den Aufschlag wartet */
  private streak = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(window.devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
  }

  private lookOf(id: BuildingId) { return this.preview[id] ?? LOOKS[id]; }
  /** Holt die Aufnahmen fuer ein Bauwerk. Wer nicht wartet, sieht sie nachtraeglich erscheinen. */
  prepare(id: BuildingId) { return loadPhotos(this.lookOf(id)); }

  /** Baut die Buehne fuer ein Bauwerk auf und gibt die alte frei */
  load(session: Session) {
    this.clear();
    this.session = session;
    const look = this.lookOf(session.sim.building);
    this.look = (session.site.basin || session.site.wings || session.site.ring?.round) && !look.finished ? wide(look) : look;
    void this.prepare(session.sim.building);
    uploadPhotos(this.look, this.renderer);
    this.stage = new Stage(session.site, this.look, this.renderer);
    this.blocks = new Blocks(session, this.look);
    this.particles = new Particles(this.look);
    this.hand.light(this.look, this.stage.scene.environment);
    const { patina, stone } = this.look.colors, a = new THREE.Color(patina), b = new THREE.Color(stone);
    this.copper.setRGB(a.r / b.r, a.g / b.g, a.b / b.b);
    this.labels = new Labels();
    this.gear = new Gear(this.look);
    this.harbor = session.site.basin ? new Harbor(session.site, this.look, balance.barge.most) : null;
    this.haul = session.site.ring ? new Haul(this.look, balance.truck.most, session.site.ring.round ? balance.digger.most : 0) : null;
    this.flames = new Flames(this.look);
    this.trails.clear();
    this.haze = 0;
    this.audio.place(this.look.finished ? this.look.place : null);
    if (session.resonance.panes.length) this.audio.hall();
    this.stage.scene.add(this.blocks.group, this.particles.group, this.labels.group, this.gear.group, this.flames.mesh, this.flames.light);
    if (this.harbor) this.stage.scene.add(this.harbor.group);
    if (this.haul) this.stage.scene.add(this.haul.group);
    if (this.look.finished) {
      const solid = new Set<THREE.Material>();
      this.stage.scene.traverse((o) => { const { material } = o as THREE.Mesh; if (material instanceof THREE.MeshStandardMaterial) solid.add(material); });
      solid.forEach(veil);
      if (this.look.photo) {
        this.shade = this.shadow();
        const { uniforms } = this.shade;
        solid.forEach((m) => shaded(m, uniforms));
      }
    }
    this.stage.stock(session.chutes);
    this.rig.endFilm(0);
    this.slow = { floor: 1, hold: 0 };
    this.warm();
  }

  /** Gitter fuer das Himmelslicht rund um alles, was steht, samt Baeumen und Kiosk */
  private shadow() {
    const { site, sim: { graph } } = this.session, low = [-site.half[0], 0, -site.half[1]], high = [site.half[0], 0, site.half[1]];
    for (const p of graph.parts) for (const k of [0, 1, 2]) { low[k] = Math.min(low[k], p.pos[k] - p.halfExtents[k] - 1.5); high[k] = Math.max(high[k], p.pos[k] + p.halfExtents[k] + 1.5); }
    low[1] = 0;
    const fixed = site.props.flatMap((p): Occluder[] => (p.kind === 'baum' ? [{ pos: [p.pos[0], 5.4, p.pos[2]], half: [2.2, 2, 2.2], solid: 0.45 }] : p.kind === 'kiosk' ? [{ pos: p.pos, half: p.half }] : []));
    this.stood = -1;
    return new Shade(low, high, () => [...fixed, ...graph.parts.filter((p) => graph.isStanding(p.id) && p.kind !== 'figur').map((p) => ({ pos: p.pos, half: p.halfExtents, solid: p.material === 'glas' ? 0.05 : p.material === 'eisen' ? 0.3 : p.bend ? 0.4 : 1 }))]);
  }

  /** Uebersetzt alle Shader, solange noch der Startbildschirm steht. Sonst ruckelt der erste Blick auf jedes neue Ding. */
  private warm() {
    const { scene } = this.stage, culled: THREE.Object3D[] = [];
    this.gear.warm(true);
    this.harbor?.warm(true);
    this.haul?.warm(true);
    this.flames.mesh.geometry.instanceCount = 1;
    // Jedes Material braucht einen Shader ohne und einen mit Blitzlicht. Beide vorab anstossen, dann uebersetzt der Treiber sie nebeneinander.
    for (const lit of [false, true]) { this.flames.light.visible = lit; this.renderer.compile(scene, this.rig.camera); }
    this.hand.warm(this.renderer, true);
    scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    this.renderer.render(scene, this.rig.camera);
    this.flames.light.visible = false;
    this.renderer.render(scene, this.rig.camera);
    this.gear.warm(false);
    this.harbor?.warm(false);
    this.haul?.warm(false);
    this.hand.warm(this.renderer);
    for (const o of culled) o.frustumCulled = true;
  }
  private clear() { this.blocks?.dispose(); this.particles?.dispose(); this.labels?.dispose(); this.gear?.dispose(); this.harbor?.dispose(); this.haul?.dispose(); this.flames?.dispose(); this.stage?.dispose(); this.shade?.dispose(); this.shade = null; }

  /** Faktor fuer die Spielzeit in diesem Bild */
  get timeScale() { return this.options.slowmo ? this.scale : 1; }
  get filming() { return this.rig.filming; }
  /** Der Spieler darf die Einsturzkamera jederzeit abbrechen */
  skipFilm() { if (this.filmed > 1) this.rig.endFilm(0); }

  private slowdown(floor: number, hold: number) {
    if (this.slow.hold <= 0 || floor < this.slow.floor) this.slow = { floor, hold };
  }

  handle(events: WorldEvent[]) {
    const { audio, particles, rig } = this;
    let roof: Vec3 | null = null, last: Vec3 | null = null, span = this.session.site.span, tier = 0;
    /** Ein Haeuschen staubt nicht wie ein Tor */
    const small = this.look.finished && span < 5;
    for (const e of events) {
      switch (e.type) {
        case 'swing': this.hand.swing(); break;
        case 'hit': {
          const wood = e.material === 'holz', f = FEEL[e.tool as HandTool], grip = this.session.sim.economy.levels.fester_griff;
          const heavy = Math.min(1.6, 0.8 + e.power * 0.2) * (e.crit ? 1.3 : 1);
          this.hand.strike();
          audio.hit(e.material, e.pos, e.weak, f, grip, e.power);
          particles.chips(e.pos, e.normal, Math.round(f.chips * heavy * (1 + grip * 0.12) * (e.weak ? 1.35 : 1)), f.speed * heavy, f.size, wood ? 0.5 : 0.75, 0, undefined, wood);
          particles.puff(e.pos, Math.round(f.puffs * heavy), 0.05 + f.dust * 0.12, f.dust, 0.7 + f.dust * 0.4, 0.5, [e.normal[0] * 0.8, 0.25, e.normal[2] * 0.8], 0.72);
          rig.punch(f.kick * heavy);
          rig.shake(f.shake * heavy);
          this.labels.damage(e.pos, e.normal, e.damage, f.label * (e.weak ? 1.2 : 1), e.crit);
          if (e.crit) { audio.crit(e.pos); this.flash = Math.max(this.flash, 0.22); }
          if (!this.shown.hits++) this.shown.first = performance.now();
          break;
        }
        case 'smash': {
          const f = FEEL[e.tool as HandTool], heavy = Math.min(1.6, 0.8 + e.power * 0.2), wood = this.session.sim.building === 'kassenhaus' && Math.random() < 0.4;
          this.hand.strike();
          this.shown.smashes++;
          audio.hit(wood ? 'holz' : 'stein', e.pos, false, f, 0, e.power);
          particles.chips(e.pos, [0, 1, 0], Math.round(f.chips * heavy * 1.5), f.speed * heavy * 1.15, f.size * 1.35, wood ? TONE.moebel : 0.7, 0, undefined, wood);
          particles.puff(e.pos, Math.round(f.puffs * heavy) + 1, 0.12 + f.dust * 0.2, f.dust * 1.2, 0.9 + f.dust * 0.4, 0.55, [0, 0.6, 0]);
          rig.punch(f.kick * heavy);
          rig.shake(f.shake * heavy);
          this.till.sum += e.gain;
          if (this.time - this.till.at > 0.16) { this.labels.cash(e.pos, this.till.sum, f.label * 1.15); this.till = { sum: 0, at: this.time }; }
          if (e.left <= 1e-6) { audio.burst(e.pos, wood ? 'holz' : 'stein'); particles.chips(e.pos, [0, 1, 0], 16, 3.6, 0.07, 0.7); particles.puff(e.pos, 6, 0.5, 0.8, 1.6, 0.55); }
          break;
        }
        case 'combo': this.streak = e.count; break;
        case 'cracked':
          audio.crackOpen(e.pos);
          particles.chips(e.pos, [0, 0.4, 0], 14, 2, 0.05, 0.7);
          particles.puff(e.pos, 7, 0.25, 0.45, 1.1, 0.5);
          rig.shake(0.22);
          break;
        case 'crack':
          audio.strain(e.pos);
          rig.shake(0.16);
          particles.puff(e.pos, 5, 0.35, 0.4, 1.2, 0.45, [0, -0.2, 0]);
          this.trickle(e.pos);
          break;
        case 'break': case 'crush': {
          const size = Math.max(...e.half), wood = e.material === 'holz';
          audio.burst(e.pos, e.material);
          particles.chips(e.pos, [0, 0.5, 0], 12, 2.6, 0.065, wood ? TONE.moebel : 0.68, 0, undefined, wood);
          particles.puff(e.pos, 6, size * 0.8, 0.75, 1.7, 0.55);
          rig.shake(0.2);
          break;
        }
        case 'shatter': {
          const size = Math.max(...e.half);
          audio.shatter(e.pos);
          for (let i = 0; i < 4; i++) particles.chips(e.half.map((h, k) => e.pos[k] + h * (Math.random() * 1.6 - 0.8)) as unknown as Vec3, [0, 0.2, 0], 7, 2.4, 0.06, 1.15);
          particles.puff(e.pos, 2, size * 0.5, 0.5, 1.1, 0.3);
          break;
        }
        case 'neighbour':
          audio.tap(e.pos, e.material);
          particles.chips(e.pos, [0, 0.5, 0], 5, 2, 0.05, 0.7, 0, undefined, e.material === 'holz');
          break;
        case 'crew':
          audio.tap(e.pos, e.material);
          particles.chips(e.pos, [0, 1, 0], 4, 1.8, 0.035, 0.7, 0, undefined, e.material === 'holz');
          break;
        case 'chisel':
          audio.chisel(e.pos);
          particles.chips(e.pos, [0, 0.4, 0], 5, 2, 0.05, 0.7);
          particles.puff(e.pos, 1, 0.15, 0.3, 0.9, 0.35);
          break;
        case 'thrust':
          // Der Bogen nebenan drueckt: Der Pfeiler reisst auf, bevor er nachgibt
          audio.thrust(e.pos);
          particles.chips(e.pos, [0, 0.5, 0], 12, 2.6, 0.08, 0.7);
          particles.puff(e.pos, 5, 0.6, 0.6, 1.5, 0.5);
          rig.shake(0.12);
          break;
        case 'buy': audio.chalk(); break;
        case 'chain': tier = Math.max(tier, e.tier); break;
        case 'release':
          if (e.roof) {
            if (e.share >= balance.collapse.tiers[1].share) { roof = e.pos; span = e.half[0]; audio.heave(e.pos); }
            last = e.pos;
            audio.hush(0.5);
          }
          break;
        case 'impact': {
          if (e.mass < 6) { audio.land(e.pos, 6, 1); particles.puff(e.pos, 8, 0.5, 0.8, 1.6, 0.5); rig.shake(0.2); break; }
          const at: Vec3 = [e.pos[0], 0, e.pos[2]];
          if (!e.roof) {
            audio.boom(e.pos, 0.6);
            particles.wall(at, [1.6, 1.6], small ? 0.2 : 0.3);
            particles.chips([at[0], 0.4, at[2]], [0, 1, 0], 20, 4, 0.1, 0.65);
            rig.shake(0.5);
            break;
          }
          if (e.substance < balance.collapse.grandShare * this.session.sim.def.substance) {
            // Ein Joch von vielen: Sonst staende das Spiel beim Dominosturz nur noch in Zeitlupe
            audio.boom(e.pos, 0.85);
            particles.wall(at, [Math.min(6, Math.max(1.5, e.half[0])), Math.min(6, Math.max(1.5, e.half[2]))], 0.4);
            particles.chips([at[0], 0.4, at[2]], [0, 1, 0], 24, 4.4, 0.09, 0.7);
            rig.shake(0.5);
            break;
          }
          audio.boom(e.pos, (e.first ? 1.2 : 0.95) * (e.mass > 500 ? 1.25 : 1));
          // Die Ausdehnung des Verbands enthaelt seine Hoehe, die Grundflaeche ist schmaler
          particles.wall(at, [Math.min(16, Math.max(1.5, e.half[0])), Math.min(7, Math.max(1.5, e.half[2]))], (e.first ? 1 : 0.8) * (small ? 0.62 : 1));
          particles.chips([at[0], 0.4, at[2]], [0, 1, 0], 50, 5, 0.1, 0.65);
          rig.shake(0.95);
          this.flash = Math.max(this.flash, e.first ? 0.75 : 0.35);
          this.slowdown(0.12, e.first ? 0.16 : 0.1);
          if (!e.first) {
            rig.endFilm(2.2);
            // Das Dach zerspringt in seiner eigenen Wolke, nicht im Blickfeld
            if (this.look.finished) {
              const n = small ? 5 : 8, k = small ? 0.45 : 1;
              for (let i = 0; i < 2 * n; i++) particles.puff([at[0] + ((i % n) / ((n - 1) / 2) - 1) * e.half[0], (2.5 + Math.floor(i / n) * 4) * k, at[2]], 1, 2 * k, 3 * k, 3, 0.85, [0, -0.8, 0]);
            }
          }
          break;
        }
        case 'torn': rig.shake(0.35); break;
        case 'land':
          if (e.copper) {
            audio.clang(e.pos, e.speed, e.size);
            particles.chips(e.pos, [0, 0.6, 0], Math.min(16, Math.round(e.speed)), 3.4, 0.07, 1, 0, this.copper);
            if (e.size > 1) rig.shake(0.2);
          } else audio.land(e.pos, e.speed, e.size);
          particles.puff([e.pos[0], Math.max(0.05, e.pos[1] - e.size), e.pos[2]], 2, 0.15, 0.4 + e.size * 0.5, 1, 0.42);
          break;
        case 'settle':
          // Zerfaellt etwas in der Luft, faellt der Schutt in seiner eigenen Wolke
          if (this.look.finished && e.pos[1] > 2.5) particles.puff(e.pos, 1, 0.5, 1.5 + e.size * 0.9, 2.6, 0.8, [0, -1.6, 0]);
          else particles.puff(e.pos, 1, 0.1, 0.35, 0.8, 0.25);
          if (e.copper && e.size > 0.4) { audio.clang(e.pos, 2.5, 0.6); particles.chips(e.pos, [0, 0.5, 0], 6, 2, 0.08, 1, 0, this.copper); }
          break;
        case 'pickup': audio.pickup(); break;
        case 'plant': audio.plant(e.pos); particles.puff(e.pos, 2, 0.04, 0.12, 0.6, 0.35); break;
        case 'ignite': audio.ignite(e.count); break;
        case 'launch': {
          const back: Vec3 = [-e.dir[0], -e.dir[1], -e.dir[2]], { pos: p } = e;
          audio.launch(p);
          rig.punch(-1.5);
          rig.shake(0.34);
          for (let i = 0; i < 3; i++) this.flames.jet([p[0] + e.dir[0] * 0.35 * i, p[1] + e.dir[1] * 0.35 * i - 0.04, p[2] + e.dir[2] * 0.35 * i], 0.26, e.dir);
          particles.puff([p[0] + back[0] * 1.6, p[1] + back[1] * 1.6, p[2] + back[2] * 1.6], 9, 0.3, 0.6, 1.8, 0.5, [back[0] * 4, 0.3, back[2] * 4]);
          this.flash = Math.max(this.flash, 0.16);
          break;
        }
        case 'blast': this.explosion(e.pos, e.radius, e.damage, e.crit, e.echo); break;
        case 'wave': {
          // Staub springt im Kreis aus den Fugen
          const n = Math.round(6 + e.radius * 3);
          audio.tremor(e.pos);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2, r = e.radius * 0.35, v = e.radius * 1.6;
            particles.puff([e.pos[0] + Math.sin(a) * r, Math.max(0.05, e.pos[1] + Math.cos(a) * r), e.pos[2]], 1, 0.08, 0.2, 0.8, 0.4, [Math.sin(a) * v, Math.cos(a) * v, 0.6]);
          }
          rig.shake(0.13);
          break;
        }
        case 'ram':
          audio.ram(e.pos, e.force);
          rig.shake(0.25 + 0.35 * e.force);
          rig.punch(1.2 * e.force);
          particles.puff(e.pos, 7, 0.35, 0.5, 1.4, 0.5);
          if (e.part >= 0) particles.chips(e.pos, [0, 0.5, 0], Math.round(16 * e.force), 3.4, 0.07, 0.7);
          break;
        case 'enter': audio.door(); this.hop = this.seen ?? [0, 0, 0]; this.seen = null; break;
        case 'grab': audio.scrape(e.pos); particles.puff(e.pos, 2, 0.3, 0.35, 1, 0.3); break;
        case 'sell':
          if (e.by === 'brocken') { audio.earn(e.pos); break; }
          if (e.by === 'einsturz') {
            // Das Geld kommt erst mit dem Aufschlag, die Stille davor bleibt still
            this.labels.cash([e.pos[0], Math.max(1.6, e.pos[1] + 0.8), e.pos[2]], e.gain, 0.42);
            audio.payout(this.streak);
            this.streak = 0;
            break;
          }
          if (e.by !== 'spieler') { if (e.by === 'roboter' || e.by === 'radlader') { audio.scrape(e.pos); particles.puff([e.pos[0], 1.1, e.pos[2]], 3, 0.25, 0.4, 1.1, 0.4); } audio.earn(e.pos); break; }
          audio.sell(1 - this.session.sim.ledger.backpack / this.session.sim.capacity()); break;
        case 'full': audio.denied(); break;
        case 'step': audio.footstep(); break;
        case 'jump': audio.footstep(); break;
        case 'milestone': audio.radio(); break;
        case 'done': audio.finish(); break;
      }
    }
    if (tier === 1) this.slowdown(0.4, 0.18);
    if (tier === 2) { this.slowdown(0.3, 0.4); rig.shake(0.5); }
    if ((tier === 3 || roof) && !rig.filming) {
      const round = !!this.session.site.ring?.round;
      if (round && last) rig.startRing(last);
      const height = roof?.[1] ?? (span > 5 ? 14 : 4.8), z = this.session.site.wings ? (last?.[2] ?? 0) : 0;
      if (!round) rig.startFilm([roof ? roof[0] : 0, height, z], this.session.site.chutes[0], span, !!this.session.site.wings);
      this.filmTimeout = 2.5;
    }
    if (roof) { this.filmTimeout = 8.5; this.slowdown(0.7, 6); }
    const fall = roof && this.harbor?.falls(this.time);
    if (fall) {
      // Der Turm braucht zehn Sekunden bis zum Aufschlag. Zeitlupe gibt es erst dort.
      rig.startFall(fall.pivot, fall.dir, this.session.sim.graph.parts.reduce((top, p) => Math.max(top, p.pos[1] + p.halfExtents[1]), 0));
      this.filmTimeout = 14.5;
      this.slow = { floor: 1, hold: 0 };
    }
  }

  /** Knall, Feuerball, Staub und Splitter. Nah wirft es den Spieler, fern sieht man nur den Blitz. */
  private explosion(pos: Vec3, radius: number, damage: number, crit: boolean, echo = false) {
    const { audio, particles, rig, flames } = this, eye = rig.camera.position, d = Math.hypot(pos[0] - eye.x, pos[1] - eye.y, pos[2] - eye.z), near = 1 / (1 + (d / 7) ** 2);
    audio.blast(pos, Math.min(1.15, 0.62 + radius * 0.17) * (echo ? 0.7 : 1));
    flames.explode(pos, radius);
    particles.chips(pos, [0, 0.7, 0], Math.round(26 * radius), 4.6 + radius * 1.5, 0.09, 0.7);
    particles.chips(pos, [0, 0.4, 0], Math.round(14 * radius), 7 + radius * 1.5, 0.035, 0.7);
    // Heller Steinstaub schiesst nach aussen, darueber steht der dunkle Rauch
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, v = radius * (2.2 + Math.random() * 1.4);
      particles.puff([pos[0] + Math.sin(a) * radius * 0.3, pos[1], pos[2] + Math.cos(a) * radius * 0.3], 1, 0.15, radius * 0.5, 2.6, 0.62, [Math.sin(a) * v, 0.5, Math.cos(a) * v]);
    }
    particles.puff([pos[0], pos[1] + 0.3, pos[2]], 7, radius * 0.35, radius * 0.55, 3.4, 0.5, [0, 1.7, 0], 0.16);
    if (pos[1] < radius) particles.wall([pos[0], 0, pos[2]], [radius * 0.4, radius * 0.4], 0.1 + radius * 0.035);
    rig.shake(0.18 + 0.75 * near);
    rig.punch(1.6 * near);
    this.flash = Math.max(this.flash, (crit ? 0.5 : 0.36) * (0.35 + 0.65 * near));
    if (!echo) this.slowdown(0.35, 0.05);
    if (damage > 0) this.labels.damage(pos, [0, 0.6, 0], damage, 0.34, crit);
  }

  /** Schweif der Raketen, Klang der Maschinen und der Sog vor der Duese */
  private machines(dt: number, alpha: number) {
    const { session, audio, particles, flames } = this, eye = this.rig.camera.position, reach = (x: number, z: number) => 1 / (1 + (Math.hypot(x - eye.x, z - eye.z) / 3.5) ** 2);
    for (const r of session.rockets) {
      const from = this.trails.get(r.id) ?? r.from, to = r.from.map((v, i) => v + (r.pos[i] - v) * alpha) as unknown as Vec3, way = Math.hypot(...to.map((v, i) => v - from[i]));
      for (let s = 0; s < way; s += 0.45) particles.puff(from.map((v, i) => v + ((to[i] - v) * s) / way) as unknown as Vec3, 1, 0.03, 0.2, 1.7, 0.45, [0, 0.15, 0], 0.8);
      if (way > 0.05) flames.jet([to[0] - r.dir[0] * 0.3, to[1] - r.dir[1] * 0.3, to[2] - r.dir[2] * 0.3], 0.3);
      this.trails.set(r.id, to);
    }
    if (this.trails.size > session.rockets.length) for (const id of this.trails.keys()) if (!session.rockets.some((r) => r.id === id)) this.trails.delete(id);
    if (session.sucking && Math.random() < dt * 26) {
      const c = session.heaps.flying.find((f) => f.way === 'schlauch' && f.t < 0.12);
      if (c) particles.puff(c.pos, 1, 0.12, 0.2, 0.55, 0.32, [(eye.x - c.pos[0]) * 1.5, (eye.y - c.pos[1]) * 1.5, (eye.z - c.pos[2]) * 1.5]);
    }
    audio.drive('vacuum', session.sucking ? 0.34 : 0);
    audio.drive('motor', Math.min(0.3, session.fleet.list.reduce((a, r) => a + (r.task === 'hin' || r.task === 'zurueck' ? 0.3 : 0.1) * reach(r.pos[0], r.pos[2]), 0)));
    const { loader } = session;
    // Muldenkipper sind gross und weiter zu hoeren als ein Roboter. Der lauteste gibt die Drehzahl vor.
    let haul = 0, revs = 0.6;
    for (const t of session.trucks) {
      const run = Math.min(1, Math.hypot(t.pos[0] - t.from[0], t.pos[2] - t.from[2]) * 60 / balance.truck.speed), g = (0.07 + 0.13 * run) / (1 + (Math.hypot(t.pos[0] - eye.x, t.pos[2] - eye.z) / 12) ** 2);
      if (g > haul) { haul = g; revs = 0.52 + 0.4 * run; }
    }
    if (loader) {
      const run = Math.min(1, Math.abs(loader.speed) / balance.loader.speed), inside = session.driving;
      audio.drive('diesel', inside ? 0.2 + 0.16 * run : haul, inside ? 0.72 + 0.6 * run + 0.25 * loader.lift : revs);
      if (inside && loader.speed < -0.6) audio.reverse(loader.spot(-1.6, 0, 1));
      if (run > 0.25 && Math.random() < dt * 14 * run) for (const s of [-0.68, 0.68]) particles.puff(loader.spot(-1.1, s, 0.1), 1, 0.12, 0.22, 1, 0.26 * run, [0, 0.25, 0]);
      if (inside && Math.random() < dt * (2 + 9 * run)) particles.puff(loader.spot(-1.45, 0.36, 1.92), 1, 0.02, 0.1, 0.8, 0.22, [0, 0.9, 0], 0.2);
    } else audio.drive('diesel', haul, revs);
    const ringing = session.resonance.loudest;
    audio.drive('hum', ringing > balance.resonance.audible ? 0.16 * ringing : 0, 0.92 + 0.22 * ringing);
    audio.drive('belt', Math.min(0.2, session.belts().reduce((a, b) => a + 0.2 * reach(b.chute[0] + b.dir[0] * b.from, b.chute[2] + b.dir[1] * b.from), 0)));
  }

  /** Staub rieselt aus den Fugen der Dachkante, solange die Stuetzen knacken */
  private trickle([cx, , cz]: Vec3) {
    const { graph } = this.session.sim;
    for (const p of graph.parts) {
      if (!p.name.includes('balken-') || p.name.startsWith('quer') || !graph.isStanding(p.id)) continue;
      const near = nearestOnPart(p, [cx, p.pos[1], cz]);
      if (Math.hypot(near[0] - cx, near[2] - cz) > 4) continue;
      for (let i = 0; i < 7; i++) {
        const x = Math.max(p.pos[0] - p.halfExtents[0], Math.min(p.pos[0] + p.halfExtents[0], cx + (Math.random() - 0.5) * 7));
        this.particles.puff([x, p.pos[1] - p.halfExtents[1], p.pos[2]], 1, 0.06, 0.22, 1.2, 0.5, [0, -1.6, 0], 0.7);
      }
    }
  }

  render(dt: number, alpha: number, yaw: number, pitch: number) {
    this.time += dt;
    this.rig.steady = !this.options.shake;
    if (this.slow.hold > 0) {
      this.slow.hold -= dt;
      this.scale += (this.slow.floor - this.scale) * Math.min(1, dt * 40);
    } else this.scale = Math.min(1, this.scale + dt * 1.6);
    this.filmed = this.rig.filming ? this.filmed + dt : 0;
    if (this.rig.filming && (this.filmTimeout -= dt) <= 0) this.rig.endFilm(0);
    if (!this.rig.filming && this.slow.floor === 0.7) this.slow.hold = 0;

    const { player } = this.session;
    const at = player.from.map((v, i) => v + (player.pos[i] - v) * alpha) as unknown as Vec3;
    const speed = Math.hypot(player.pos[0] - player.from[0], player.pos[2] - player.from[2]) * 60;
    this.moving += ((player.grounded ? Math.min(1, speed / balance.player.walkSpeed) : 0) - this.moving) * Math.min(1, dt * 9);
    const { driving } = this.session, sight: Vec3 = [at[0], at[1] + (driving ? balance.loader.eye : balance.player.eyeHeight), at[2]];
    // Nach dem Umsteigen gleitet der Blick vom alten zum neuen Platz
    if (!this.seen) this.hop = this.hop.map((v, i) => (v ? v - sight[i] : 0)) as unknown as Vec3;
    this.hop = this.hop.map((v) => v * Math.exp(-dt * 9)) as unknown as Vec3;
    this.seen = sight.map((v, i) => v + this.hop[i]) as unknown as Vec3;
    this.rig.update(dt, this.seen, yaw, pitch, player.stride, driving ? 0 : this.moving);
    this.audio.listen(this.rig.camera.position.toArray(), yaw);

    const game = dt * this.timeScale, { front } = this.particles, eye = this.rig.camera.position;
    this.blocks.update(alpha, this.time);
    if (this.shade) {
      const { graph } = this.session.sim, stood = graph.parts.reduce((n, p) => n + (graph.isStanding(p.id) ? 1 : 0), 0);
      if (stood !== this.stood) { this.stood = stood; this.shade.changed(); }
      this.shade.update();
    }
    this.gear.update(alpha, this.time, this.session);
    this.harbor?.update(alpha, this.time, this.session);
    this.haul?.update(alpha, this.time, this.session);
    this.machines(game, alpha);
    this.flames.update(game, this.options.flashes);
    this.particles.update(game, eye);
    if (front) this.dust(front, dt, eye);
    this.labels.update(dt, this.time, this.session, balance.statics.alarmAt);
    this.stage.update(dt, this.time, this.rig.camera, this.session.sim.free() < 0.5, this.session.chutes, this.session.finished);
    const { tool } = this.session.sim, blast = this.session.sim.economy.blast(tool);
    this.hand.update(dt, this.rig.camera.aspect, yaw - this.lastYaw, pitch - this.lastPitch, player.stride, this.moving, tool, this.session.charge, !blast || this.session.ammo(tool).ready >= 1, this.session.sucking);
    this.lastYaw = yaw;
    this.lastPitch = pitch;

    this.stage.shade(this.renderer, this.blocks.stirred);
    this.flash *= Math.exp(-dt * 11);
    this.renderer.toneMappingExposure = this.look.exposure + (this.options.flashes ? this.flash : 0);
    this.prepared = performance.now();
    this.renderer.info.reset();
    this.renderer.clear();
    this.renderer.render(this.stage.scene, this.rig.camera);
    if (this.rig.blend < 0.03 && !this.session.driving) {
      this.renderer.clearDepth();
      this.renderer.render(this.hand.scene, this.hand.camera);
    }
  }

  /** Nach jedem Bild: Kommt die Grafik nicht nach, wird das Bild etwas groeber, spaeter wieder scharf */
  paced(ms: number, began: number) {
    const before = this.pace.scale;
    this.pace.tick(ms, this.prepared - began);
    if (this.pace.scale !== before) this.sharpen(this.pace.scale);
  }

  private sharpen(scale: number) {
    const { x: width, y: height } = this.renderer.getSize(this.room), { x, y, w, h, stretch } = crop(width, height, this.ratio, scale), { style } = this.renderer.domElement;
    this.renderer.setViewport(x, y, w, h);
    style.transformOrigin = '0 0';
    style.transform = stretch;
  }

  /** Steht die Kamera in der Wolke, schwinden Sicht, Sonne und Hoehen */
  private dust(front: DustFront, dt: number, eye: THREE.Vector3) {
    const at = front.at(eye.x, eye.y, eye.z), before = this.haze;
    this.haze += (at - this.haze) * Math.min(1, dt * 5);
    if (this.haze < 0.003) this.haze = 0;
    if (before < 0.12 && this.haze >= 0.12) this.audio.engulf(Math.min(1, 0.4 + at));
    this.stage.smog(this.haze);
    const { fog } = this.stage;
    this.particles.fog(fog.near, fog.far, fog.color);
    this.audio.muffle(this.haze);
  }

  /** Bild vom festen Punkt fuer den Zeitraffer. Laeuft im selben Zug wie `render`, deshalb sieht der Spieler es nicht. */
  async capture(): Promise<Blob | null> {
    const { eye, look } = this.session.site.lapse, src = this.renderer.domElement;
    const camera = new THREE.PerspectiveCamera(50, src.width / src.height, 0.1, 2000);
    camera.position.set(...eye);
    camera.lookAt(...look);
    this.blocks.update(1, this.time);
    this.gear.update(1, this.time, this.session);
    this.harbor?.update(1, this.time, this.session);
    this.labels.group.visible = false;
    this.renderer.toneMappingExposure = this.look.exposure;
    const { x: fullW, y: fullH } = this.renderer.getSize(this.room);
    this.renderer.setViewport(0, 0, fullW, fullH);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, camera);
    this.sharpen(this.pace.scale);
    this.labels.group.visible = true;
    const w = Math.min(src.width, (src.height * 16) / 9), h = (w * 9) / 16;
    const still = await createImageBitmap(src, (src.width - w) / 2, (src.height - h) / 2, w, h, { resizeWidth: 800, resizeHeight: 450, resizeQuality: 'high' });
    const worker = new Worker(new URL('./still.worker.ts', import.meta.url), { type: 'module' });
    return new Promise((done) => {
      worker.onmessage = (e: MessageEvent<Blob | null>) => done(e.data);
      worker.onerror = () => done(null);
      worker.postMessage(still, [still]);
    });
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.sharpen(this.pace.scale);
    this.rig.camera.aspect = w / h;
    this.rig.camera.updateProjectionMatrix();
  }

  stats() { const { calls, triangles } = this.renderer.info.render; return { calls, triangles, sharpness: this.pace.scale }; }

  dispose() {
    this.clear(); this.hand.dispose(); this.renderer.dispose();
  }
}
