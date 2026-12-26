/**
 * Putz, Ziegel und Holz fuer den Steinshader. Muster rechnen mit `q`, der Lage im Bauwerk: So laufen Verband und Flecken
 * ueber Blockgrenzen weiter, und ein fallendes Stueck nimmt sein Muster mit.
 */
export const BUILT_COMMON = `
  uniform vec3 uBrick; uniform vec3 uWood; 
  #ifdef BUILT
    varying vec3 vHome;
  #endif
  // Laeuferverband aus 20 x 7,5 cm. Gibt Abstand zur Fuge, Richtung zur Fuge und die Nummer des Ziegels
  float bond(vec3 p, vec3 an, out vec3 lean, out vec2 id) {
    #ifdef PHOTO
      // Seitenverhaeltnis der Aufnahme, sonst waeren ihre Fugen verzerrt
      vec2 size = vec2(0.25, an.y > 0.5 ? 0.125 : 0.075);
    #else
      vec2 size = vec2(0.2, an.y > 0.5 ? 0.1 : 0.075);
    #endif
    vec2 at = an.x > 0.5 ? p.zy : an.y > 0.5 ? p.xz : p.xy, k = at / size;
    k.x += 0.5 * mod(floor(k.y), 2.0);
    id = floor(k);
    vec2 f = fract(k), d = min(f, 1.0 - f) * size, s = step(0.5, f) * 2.0 - 1.0, w = step(d, d.yx) * s;
    lean = an.x > 0.5 ? vec3(0.0, w.y, w.x) : an.y > 0.5 ? vec3(w.x, 0.0, w.y) : vec3(w, 0.0);
    return min(d.x, d.y);
  }`;

const MASONRY = `
  vec3 toJoint; vec2 brickId;
  float d = bond(q, an, toJoint, brickId), ripple = 0.0025 * fine.a, joint = (1.0 - smoothstep(0.004, 0.0065 + px, d + ripple)) * min(1.0, 0.012 / px);
  vec3 dice = h33(vec3(brickId * 1.7, dot(an, vec3(3.0, 5.0, 7.0))));
  // Jeder Ziegel hat seinen Brand: die meisten rot, manche dunkel verglast, einzelne hell
  vec3 fired = uBrick * mix(0.72, 1.22, dice.x);
  fired = mix(fired, uBrick * vec3(0.50, 0.52, 0.60), step(0.84, dice.y));
  fired = mix(fired, fired * vec3(1.18, 1.22, 1.18), step(0.88, dice.z));
  fired *= 1.0 + 0.14 * mid.a + 0.16 * fine.a + 0.20 * grain.a;
  vec3 mortar = vec3(0.45, 0.42, 0.36) * (1.0 + 0.18 * mid.a + 0.2 * grain.a);
  vec3 brick = mix(fired, mortar * 0.86, joint);
  vec3 brickBump = grain.rgb * 0.30 + fine.rgb * 0.18, brickBevel = toJoint * (1.0 - smoothstep(0.0, 0.012, d)) * 0.8 * (1.0 - smoothstep(0.004, 0.02, px));
  #ifdef PHOTO
    // Jeder Ziegel zeigt einen zufaelligen echten aus der Aufnahme: 20 Lagen zu je sechs Steinen, jede zweite um einen halben versetzt
    vec2 cell = vec2(0.25, an.y > 0.5 ? 0.125 : 0.075), spot = flat2(q, an) / cell, from = floor(dice.xy * vec2(6.0, 10.0));
    spot.x += 0.5 * mod(floor(spot.y), 2.0);
    float row = from.y * 2.0 + mod(brickId.y, 2.0);
    vec2 uvB = vec2((from.x + fract(spot.x) + mix(0.708, 0.225, mod(row, 2.0))) / 6.0, (row + fract(spot.y)) / 20.0), toB = 1.0 / (cell * vec2(6.0, 20.0));
    vec2 ux = flat2(dqx, an) * toB, uy = flat2(dqy, an) * toB;
    vec3 shotB = textureGrad(uMap, uvB, ux, uy).rgb, reliefB = textureGrad(uRelief, uvB, ux, uy).rgb;
    brick = shotB * mix(0.82, 1.16, dice.z) * mix(vec3(1.0), uBrick * uMean.rgb, 0.55) * (1.0 + 0.12 * mid.a + 0.10 * big.a);
    brickBump = raise(reliefB.xy * 2.0 - 1.0, an) * 1.5; brickBevel *= 0.25; stoneRough = 0.55 + 0.5 * reliefB.b;
  #endif
  // Gebrochener Ziegel ist satter als die Aussenhaut
  vec3 raw = mix(uBrick * vec3(1.12, 1.02, 0.96), mortar, 0.75 * joint) * (0.9 + 0.3 * dice.x) * (1.0 + 0.14 * mid.a + 0.16 * fine.a + 0.24 * grain.a);
  #ifdef PLASTER
    float wound = vMark.x, low = smoothstep(0.75, 0.0, q.y + 0.25 * mid.a) * step(vCut, 0.5);
    // Der Putz faellt zuerst in der Mitte des getroffenen Blocks, am Fuss der Mauer fehlt er von Anfang an stellenweise
    float hurt = wound * mix(smoothstep(-0.01, 0.13, edge + 0.05 * mid.a), 1.0, wound * wound * wound * wound);
    float hold = 0.5 + 0.42 * nz(q * 0.9 + 3.1).a + 0.20 * mid.a + 0.07 * fine.a - mix(0.13, 0.98, hurt) - 0.10 * low;
    float seen = an.x > 0.5 ? (fn.x > 0.0 ? vOpen.x : vOpen.y) : an.z > 0.5 ? (fn.z > 0.0 ? vOpen.z : vOpen.w) : 0.0;
    float coat = smoothstep(0.0, 0.012 + px * 2.0, hold) * seen, rim = (1.0 - smoothstep(0.0, 0.05, abs(hold - 0.012))) * seen;
    vec3 lime = diffuseColor.rgb * (1.0 + 0.09 * big.a + 0.07 * mid.a + (0.05 * fine.a + 0.06 * grain.a) * GRIT), limeBump = fine.rgb * 0.13 + mid.rgb * 0.07 + grain.rgb * 0.05;
    #ifdef PHOTO
      Shot rend = shoot(uMapB, uReliefB, uMeanB, q, dqx, dqy, an);
      lime *= rend.tint; limeBump = rend.bump * 1.2 + mid.rgb * 0.06; stoneRough = mix(stoneRough, 0.6 + 0.45 * rend.rough, coat);
    #endif
    float trail = nz(vec3(q.x * 0.8, q.y * 0.05, q.z * 0.8)).a;
    lime = mix(lime, lime * vec3(0.66, 0.66, 0.62), smoothstep(0.05, 0.7, trail + 0.35 * big.a) * 0.5);
    lime *= mix(vec3(1.0), vec3(0.70, 0.71, 0.62), low * 0.8);
    // Haarrisse im alten Putz, bevor ihn ein Schlag trifft
    float hair = 1.0 - smoothstep(0.0, 0.006 + px, abs(nz(q * 0.33 + 1.7).a + 0.12 * mid.a));
    lime *= 1.0 - 0.32 * hair * smoothstep(-0.1, 0.5, big.a);
    // Unter der Bruchkante liegt der Putz im Schatten, die Kante selbst ist frisch und hell
    brick *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.06, -hold)) * seen;
    c = mix(brick, mix(lime, diffuseColor.rgb * 1.12, rim * 0.6), coat);
    vec3 bump = mix(brickBump, limeBump, coat) + mid.rgb * rim * 0.7;
    vec3 bevel = brickBevel * (1.0 - coat);
  #else
    c = brick * (1.0 - 0.30 * smoothstep(0.7, 0.0, q.y + 0.3 * mid.a) * step(vCut, 0.5));
    // Kalkausbluehungen
    c = mix(c, vec3(0.62, 0.59, 0.54), smoothstep(0.35, 0.8, big.a + 0.5 * mid.a) * 0.22);
    vec3 bump = brickBump, bevel = brickBevel;
  #endif
  c = mix(c, raw, broken);
  bump = mix(bump, grain.rgb * 0.45 + fine.rgb * 0.40 + mid.rgb * 0.35, broken);
  bevel *= 1.0 - broken;`;

const TIMBER = `
  // Die Faser laeuft laengs der laengsten Kante, breite Flaechen bestehen aus einzelnen Brettern
  vec3 axis = vHalf.x >= max(vHalf.y, vHalf.z) ? vec3(1.0, 0.0, 0.0) : vHalf.y >= vHalf.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 across = 1.0 - axis, wide = vHalf * across; float broad = max(wide.x, max(wide.y, wide.z));
  float lane = dot(q, step(broad - 0.0001, wide) * across) / 0.145, plank = broad > 0.3 ? floor(lane) : 0.0, slit = broad > 0.3 ? min(fract(lane), 1.0 - fract(lane)) * 0.145 : 1.0;
  vec3 dice = h33(vec3(plank * 3.1, vMark.z * 17.0, 4.0)), g = q * (across + axis * 0.05) + dice * 9.0;
  float vein = nz(g * 1.9).a, fibre = nz(g * vec3(9.0)).a, streak = nz(g * 4.3 + 2.0).a, end = step(0.5, dot(an, axis));
  float ring = 0.5 + 0.5 * sin((length(vBlock * across + 0.03 * mid.rgb) + 0.12) * 330.0 + 5.0 * mid.a);
  vec3 bare = uWood * mix(0.80, 1.18, dice.x) * (1.0 + 0.30 * vein + 0.22 * streak + 0.20 * fibre);
  #ifdef PHOTO
    // 13 Bretter hat die Aufnahme, jedes im Spiel nimmt sich eines davon
    float within = broad > 0.3 ? fract(lane) : clamp(dot(vBlock, step(broad - 0.0001, wide) * across) / (2.0 * broad) + 0.5, 0.06, 0.94);
    vec3 cut = max(vec3(0.0), 1.0 - axis - an);
    float over = dot(abs(cut), step(broad - 0.0001, wide)) > 0.5 ? within : clamp(dot(vBlock, cut) / max(0.02, 2.0 * dot(vHalf, abs(cut))) + 0.5, 0.06, 0.94);
    vec2 uvW = vec2(dot(q, axis) * uMean.w + dice.y * 7.0, (floor(dice.z * 13.0) + 0.5 + over) / 13.0);
    vec2 gx = vec2(dot(dqx, axis), dot(dqx, cut)) * uMean.w, gy = vec2(dot(dqy, axis), dot(dqy, cut)) * uMean.w;
    vec3 shotW = textureGrad(uMap, uvW, gx, gy).rgb * uMean.rgb, reliefW = textureGrad(uRelief, uvW, gx, gy).rgb;
    bare = uWood * mix(vec3(dot(shotW, vec3(0.333))), shotW, 0.7) * mix(0.82, 1.16, dice.x);
  #endif
  bare = mix(bare, uWood * mix(0.55, 0.85, ring) * (1.0 + 0.2 * grain.a), end);
  bare = mix(bare, bare * vec3(0.80, 0.86, 0.92), smoothstep(-0.2, 0.6, big.a) * 0.6);
  vec3 bump = (nz(g * 9.0).rgb * 0.22 + nz(g * 1.9).rgb * 0.08) * across + grain.rgb * 0.06, bevel = lean * (1.0 - smoothstep(0.0, 0.014, edge)) * 0.7;
  #ifdef PHOTO
    bump = -(axis * (reliefW.x * 2.0 - 1.0) + cut * (reliefW.y * 2.0 - 1.0)) * 1.4 * (1.0 - end);
  #endif
  vec3 raw = uWood * vec3(1.65, 1.62, 1.50) * (1.0 + 0.45 * fibre + 0.3 * streak + 0.2 * grain.a);
  #ifdef PAINTED
    float peel = 0.5 + 0.34 * nz(g * 1.1 + 6.0).a + 0.22 * streak + 0.12 * fibre - 0.10 - 0.75 * vMark.x - 0.22 * (1.0 - smoothstep(0.0, 0.02, edge + 0.01 * mid.a));
    float coat = smoothstep(0.0, 0.03 + px * 3.0, peel);
    vec3 lacquer = diffuseColor.rgb * (1.0 + 0.07 * mid.a + 0.05 * vein) * mix(0.86, 1.0, smoothstep(-0.5, 0.3, big.a));
    c = mix(bare * 0.85, lacquer, coat);
    bump = mix(bump, fine.rgb * 0.05, coat * 0.75); stoneRough = mix(1.0, 0.5, coat);
  #else
    c = bare * mix(0.62, 1.0, smoothstep(0.001, 0.006 + px, slit)) * diffuseColor.rgb;
    c *= mix(0.72, 1.0, smoothstep(0.0, 0.006 + px, edge)); stoneRough = 0.86;
  #endif
  c = mix(c, raw, broken);
  bump = mix(bump, nz(g * 9.0).rgb * 0.8 * across + fine.rgb * 0.3, broken);
  bevel *= 1.0 - broken;`;

export const BUILT = `#ifdef WOOD${TIMBER}
  #else${MASONRY}
  #endif`;
