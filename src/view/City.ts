import * as THREE from 'three';
import type { Site } from '../world/site';
import { BlockMesh } from './blockMaterial';
import { hash } from './Blocks';
import { HOUSES, plantTrees } from './cityPlan';
import { createFacade, FRONTS } from './facade';
import { Grounds } from './Grounds';
import type { Look } from './looks';
import { createSandstone } from './sandstone';
import { houseMaterial, houseParts } from './houseParts';
import { hoop, rod } from './sculpt';
import { shapeGeometry } from './shapes';
import { Solid, turned, type Point, type V3 } from './solid';

/** Pariser Platz rund um das Tor. Reine Kulisse, Hindernisse kommen weiter allein aus `site.props`. */
export class City extends Grounds {
  constructor(site: Site, look: Look) {
    super(look);
    this.houses();
    this.trees(site, plantTrees(site));
    // Auf dem Weg Unter den Linden stehen dieselben Laternen weiter
    this.furniture(site, [-1, 1].flatMap((s) => Array.from({ length: 8 }, (_, k) => [s * 13.4, 42 + k * 23] as const)));
    this.landmarks();
    this.turf(site);
  }

  private houses() {
    const { look } = this, { stone } = look.colors, n = HOUSES.length, m = new THREE.Matrix4();
    const walls = this.keep(new BlockMesh(n, this.keep(createFacade(look)), false));
    const trims = this.keep(new BlockMesh(n * 2, this.keep(createSandstone(look, 'profil')), false, this.keep(shapeGeometry('hausgesims').clone())));
    const roofs = this.keep(new BlockMesh(n * 30, this.keep(createSandstone(look)), false));
    for (const b of [walls, trims, roofs]) b.begin();
    HOUSES.forEach((h, i) => {
      const seed = hash(i + 3), wall = this.over(stone, h.wall);
      walls.push(m.makeScale(h.w, h.h, h.d).setPosition(h.x, h.h / 2, h.z), new THREE.Color(h.wall), h.bay, h.floor, seed, FRONTS[h.front]);
      const cornice = h.front === 'glas' ? 0.25 : 0.9;
      trims.push(m.makeScale(h.w, cornice, h.d).setPosition(h.x, h.h + cornice / 2 - 0.3, h.z), wall, 0, 0, seed);
      const top = h.h + cornice - 0.3;
      if (h.roof === undefined) {
        // Zurueckgesetztes Staffelgeschoss und ein paar Aufbauten gegen die gerade Dachkante
        roofs.push(m.makeScale(h.w - 5, 2.8, h.d - 5).setPosition(h.x, top + 1.4, h.z), wall.clone().multiplyScalar(0.86), 0, 0, seed);
        for (let k = 0; k < 3 && !look.photo; k++) roofs.push(m.makeScale(1.4, 1.6, 1.4).setPosition(h.x + (hash(i * 7 + k) - 0.5) * (h.w - 9), top + 3.6, h.z + (hash(i * 5 + k) - 0.5) * (h.d - 9)), wall.clone().multiplyScalar(0.7), 0, 0, hash(k));
        return;
      }
      const copper = this.over(stone, h.roof), rise = 5.4;
      roofs.push(m.makeScale(h.w - 0.6, rise, h.d - 0.6).setPosition(h.x, top + rise / 2, h.z), copper, 0, 0, seed, 0, 0, [1 - 5.6 / h.w, 1 - 5.6 / h.d]);
      if (look.photo) return;
      // Gauben auf der Platzseite
      const face = -Math.sign(h.x), count = Math.min(24, Math.floor(h.d / h.bay) - 1);
      for (let k = 0; k < count; k++) roofs.push(m.makeScale(2, 1.9, 1.5).setPosition(h.x + face * (h.w / 2 - 1.3), top + 1.25, h.z + (k - (count - 1) / 2) * h.bay), copper.clone().multiplyScalar(0.8), 0, 0, hash(k));
    });
    for (const b of [walls, trims, roofs]) { b.end(); this.group.add(b.mesh); }
    if (look.photo) {
      // Je Platzseite ein Netz, damit die im Ruecken wegfaellt
      const skin = this.keep(houseMaterial());
      for (const side of [-1, 1] as const) this.group.add(new THREE.Mesh(this.keep(houseParts(side)), skin));
    }
  }

  /** Was Berlin am Horizont verraet: Reichstagskuppel, Siegessaeule, Fernsehturm */
  private landmarks() {
    const { colors } = this.look, add = (solid: Solid, mat: THREE.Material, at: V3) => {
      const mesh = new THREE.Mesh(this.keep(solid.build()), this.keep(mat));
      mesh.position.set(...at);
      this.group.add(mesh);
    };
    const stand = (solid: Solid, profile: readonly Point[], steps = 20) => turned(solid, profile, steps, [0, (profile[0][1] + profile[profile.length - 1][1]) / 2, 0]);

    const reichstag = HOUSES.find((h) => h.name === 'Reichstag')!, dome = new Solid(), ribs = new Solid(), shell = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * 1.42; return [19.5 * Math.cos(a), 22 * Math.sin(a)] as Point; });
    stand(dome, shell, 28);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; for (let i = 1; i < shell.length; i++) { const [r, y] = shell[i - 1], [s, t] = shell[i]; rod(ribs, [r * Math.cos(a), y, r * Math.sin(a)], [s * Math.cos(a), t, s * Math.sin(a)], 0.32, 4); } }
    for (const [r, y] of shell.slice(0, 8)) hoop(ribs, [0, y, 0], [0, 1, 0], r, 0.26, 28, 4);
    const roof: V3 = [reichstag.x, reichstag.h + 0.6, reichstag.z];
    add(dome, new THREE.MeshStandardMaterial({ color: 0x9fb0b6, roughness: 0.12, metalness: 0.1 }), roof);
    add(ribs, new THREE.MeshStandardMaterial({ color: 0xc9cdcd, roughness: 0.6 }), roof);

    const column = new Solid();
    stand(column, [[14, 0], [14, 1.4], [10, 1.5], [10, 7.5], [11, 7.6], [11, 8.4], [8.2, 8.5], [8.2, 15], [9, 15.2], [9, 16.2], [4.2, 16.4], [3.9, 33], [3.6, 50], [4.6, 51], [4.8, 53.5], [2.4, 53.7], [2.2, 58]], 20);
    add(column, new THREE.MeshStandardMaterial({ color: 0xb7a48f, roughness: 0.9 }), [0, 0, -330]);
    const gold = new THREE.Mesh(this.keep(shapeGeometry('viktoria').clone()), this.keep(new THREE.MeshStandardMaterial({ color: 0xbda668, roughness: 0.35, metalness: 0.6 })));
    gold.position.set(0, 64.5, -330);
    gold.scale.setScalar(2.1);
    this.group.add(gold);

    const tower = new Solid();
    stand(tower, [[17, 0], [10, 14], [7.6, 60], [5.8, 160], [5.2, 200], [9, 202], [14.5, 208], [16.2, 216], [14.5, 224], [9, 230], [4, 233], [3.6, 250], [2.2, 252], [2, 300], [0.9, 302], [0.5, 365]], 20);
    add(tower, new THREE.MeshBasicMaterial({ color: colors.tower, fog: false }), [330, 0, 1150]);
  }
}
