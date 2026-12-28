import balance from './data/balance.json';
import { language, locale, radio, setLanguage, t, type TextKey } from './data/i18n';
import { BUILDING_IDS, ITEM_IDS } from './sim/Economy';
import { Controls } from './ui/Controls';
import { Epilogue } from './ui/Epilogue';
import { Hud } from './ui/Hud';
import { loadSettings, storeSettings, type Settings } from './ui/settings';
import { SettingsPanel } from './ui/SettingsPanel';
import { Splash } from './ui/Splash';
import { loadSaves, writeSave } from './ui/storage';
import { Workbench } from './ui/Workbench';
import { readSave } from './sim/save';
import { View } from './view/View';
import { initPhysics } from './world/PhysicsWorld';
import { IDLE, Session, STEP } from './world/Session';
import { warmUp } from './world/warmUp';

/** Verbindet die Schichten. Nur hier duerfen sich ui, view und world treffen. */
async function main(splash: Splash, settings: Settings) {
  await initPhysics();
  warmUp();
  await document.fonts.load('700 58px "Barlow Condensed"');
  const canvas = document.createElement('canvas');
  document.body.append(canvas);

  // ?probe=… springt an ein Bauwerk oder zeigt ein anderes Aussehen, ohne den Spielstand anzufassen
  const wanted = new URLSearchParams(location.search).get('probe');
  const probe = __TEST_HOOKS__ && wanted !== null ? (await import('./probe')).preview(wanted) : null;
  let session = probe?.session ?? resume() ?? fresh();
  const view = new View(canvas);
  if (probe) view.preview = probe.looks;
  await view.prepare(session.sim.building);
  view.load(session);
  splash.done();
  // Die Aufnahmen des naechsten Bauwerks kommen im Hintergrund, damit sie nach dem Parktor schon da sind
  void Promise.all(BUILDING_IDS.map((id) => view.prepare(id)));
  let hud = new Hud(document.body);
  const epilogue = new Epilogue(document.body);

  /** Bilder fuer den Zeitraffer. Sie leben nur bis zum Neuladen. */
  let shots: Blob[] = [], nextShot = 0, travelling = false;
  const shoot = async () => { const list = shots, blob = await view.capture(); if (blob) list.push(blob); };

  /** Wechselt das Bauwerk und gibt das alte frei */
  const enter = (next: Session) => {
    const old = session;
    session = next;
    view.load(next);
    old.dispose();
    [shots, nextShot, rest] = [[], 0, 0];
    controls.yaw = next.view.yaw;
    controls.pitch = next.view.pitch || 0.12;
    save();
  };

  /** Durch das Parktor zum naechsten Bauwerk */
  const travel = () => {
    travelling = true;
    const id = BUILDING_IDS[session.sim.economy.building + 1];
    void epilogue.travel(t(id), t(`${id}_size` as TextKey), () => {
      enter(new Session(id, session.sim.seed + 1, session.sim.economy.next()));
      travelling = false;
    });
  };

  let saveIn: number = balance.save.every;
  const save = () => { saveIn = balance.save.every; if (!probe) writeSave(session.snapshot()); };
  /** Kurz warten, damit Halten an der Werkbank nicht jede Stufe einzeln schreibt */
  const saveSoon = (seconds: number) => { saveIn = Math.min(saveIn, seconds); };

  const newBench = () => new Workbench(document.body, {
    buy: (id) => { const done = session.buy(id); if (done) saveSoon(0.3); return done; },
    close: () => toggleBench(),
  });
  let bench = newBench();
  const controls = new Controls(canvas, {
    start: () => view.audio.start(),
    pause: () => { view.audio.suspend(); save(); },
    stats: () => hud.toggleStats(),
    act: () => { if (epilogue.playing) epilogue.skip(); else if (view.filming) view.skipFilm(); },
    bench: () => toggleBench(),
    slot: (i) => { const id = session.sim.economy.tools[i]; if (id) session.selectTool(id); },
    wheel: (step) => { const { tools, tool } = session.sim.economy; session.selectTool(tools[(tools.indexOf(tool) + step + tools.length) % tools.length]); },
  });
  controls.yaw = session.view.yaw;
  if (session.view.pitch) controls.pitch = session.view.pitch;
  const toggleBench = () => {
    if (!bench.isOpen && (view.filming || epilogue.playing || travelling)) return;
    bench.update(session.sim.economy);
    bench.toggle(!bench.isOpen);
    controls.openBench(bench.isOpen);
    document.querySelector('.hud')!.classList.toggle('bench-open', bench.isOpen);
  };
  window.addEventListener('pagehide', save);

  const newPanel = () => new SettingsPanel(document.body, settings, {
    change: apply,
    save: () => ({ name: `monument-breaker-${session.sim.building}.json`, text: JSON.stringify(session.snapshot()) }),
    restart: () => enter(fresh()),
    load: (text) => {
      const game = readSave(text);
      if (!game) return false;
      try { enter(new Session(game.building, game.seed, undefined, game)); return true; } catch { return false; }
    },
  });
  const apply = (next: Settings) => {
    settings = next;
    storeSettings(next);
    view.options = { shake: next.shake, slowmo: next.slowmo, flashes: next.flashes };
    view.audio.volume = next.volume;
    controls.sensitivity = next.sensitivity;
    if (next.lang === language()) return;
    // Texte stehen fest im Aufbau, deshalb entsteht die Oberflaeche neu
    setLanguage(next.lang);
    document.documentElement.lang = next.lang;
    for (const part of [hud, bench, panel]) part.dispose();
    hud = new Hud(document.body);
    bench = newBench();
    panel = newPanel();
    panel.toggle(true);
  };
  let panel = newPanel();
  apply(settings);

  const resize = () => view.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now(), rest = 0, finish = false;
  /** Blickrichtung des Radladers im letzten Bild; die Sicht dreht mit ihm */
  let heading: number | null = null;
  let fps = 60, stepMs = 0, stepMax = 0, frames = 0;

  const advance = (n: number, input = IDLE) => {
    for (let i = 0; i < n; i++) {
      const from = performance.now();
      session.step(input);
      const ms = performance.now() - from;
      stepMs += (ms - stepMs) * 0.05;
      stepMax = Math.max(stepMax, ms);
      const events = session.drain();
      for (const e of events) {
        if (e.type === 'done') { finish = true; saveSoon(0); }
        if (e.type === 'milestone') hud.radio(radio(session.sim.building, e.step), e.gain);
        if (e.type === 'leave') { travel(); view.handle(events); return; }
        if (e.type === 'release') saveSoon(3);
      }
      view.handle(events);
    }
  };

  let briefed: Session | null = null;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const began = performance.now(), gap = now - last;
    // Der erste Zeitstempel des Browsers kann vor `last` liegen
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    if (dt > 0) fps += (1 / dt - fps) * 0.05;
    controls.drift(dt);
    const read = controls.read();
    const input = view.filming || epilogue.playing ? { ...IDLE, yaw: read.yaw, pitch: read.pitch } : read;
    // Neue Spielidee, ein Satz vom Direktor. Nach dem Neuladen nicht noch einmal.
    if (controls.active && !travelling && briefed !== session) {
      briefed = session;
      const { building } = session.sim;
      if ((building === 'leuchtturm' || building === 'kristallpalast' || building === 'kolosseum') && session.sim.time < 2) hud.radio(t(`${building}_brief`), 0);
    }
    // Vor dem ersten Klick und in der Pause steht die Welt still
    if (!travelling && (controls.active || view.filming)) {
      rest += dt * view.timeScale;
      const n = Math.min(6, Math.floor(rest / STEP));
      rest = Math.min(rest - n * STEP, STEP);
      advance(n, input);
      if (n > 0) controls.stepped();
      if ((saveIn -= dt) <= 0) save();
    }
    if (session.sim.time >= nextShot || finish) {
      nextShot = session.sim.time + balance.lapse.every;
      const taken = shoot();
      if (finish) { finish = false; void taken.then(() => epilogue.play(session.sim.building, session.sim.time, shots, session.sim.economy.stones)); }
    }
    const cab = session.driving ? session.loader : null;
    if (cab) {
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), now = cab.yawFrom + wrap(cab.yaw - cab.yawFrom) * Math.min(1, rest / STEP) + Math.PI;
      if (heading === null) { controls.yaw = now; controls.pitch = -0.22; } else controls.yaw += wrap(now - heading);
      heading = now;
    } else heading = null;
    epilogue.update(dt);
    view.render(dt, Math.min(1, rest / STEP), controls.yaw, controls.pitch);

    const { sim, target } = session, { economy } = sim;
    if (++frames % 6 === 0 && bench.isOpen) bench.update(economy);
    const forecast = economy.forecast(), shop = ITEM_IDS.some((id) => economy.status(id) === 'buyable');
    hud.update(dt, {
      money: sim.money, income: sim.incomePerSecond(), machines: economy.machineIncome(), standing: sim.standingShare(), backpack: cab ? cab.load : sim.ledger.backpack, capacity: cab ? economy.loaderLoad() : sim.capacity(),
      ride: !session.loader ? 'none' : cab ? 'driving' : session.canBoard() ? 'near' : 'away', loadLevel: economy.levels.radlader,
      aim: target?.weak ? 'weak' : target || session.rubbleAhead ? 'part' : 'none', smashHint: session.rubbleAhead && !view.shown.smashes,
      combo: { count: sim.combo.count, factor: sim.combo.factor(sim.time), left: sim.combo.left(sim.time), gain: sim.combo.gain, record: economy.records[sim.building] ?? 0 },
      active: controls.active, film: view.filming, building: sim.building, gateOpen: session.finished && !!session.site.exit && !epilogue.playing,
      tools: economy.tools, tool: economy.tool, limit: forecast.power < forecast.cleared ? 'hand' : 'transport', charge: session.charge,
      ammo: economy.tools.filter((id) => economy.blast(id)).map((tool) => ({ tool, ...session.ammo(tool) })), armed: session.charges.filter((c) => c.fuse === null).length,
      shop, nudge: shop && !economy.levels.fester_griff && !economy.levels.groesserer_rucksack, packLevel: economy.levels.groesserer_rucksack,
    });
    if (frames % 15 === 0) {
      panel.update(!controls.active && !view.filming && !epilogue.playing && !travelling);
      const { calls, triangles } = view.stats();
      hud.stats(`FPS ${fps.toFixed(0)}\nDraw Calls ${calls}\n${t('triangles')} ${triangles.toLocaleString(locale())}\n${t('bodies')} ${session.physics.dynamicCount()}\n${t('piles')} ${session.heaps.list.length}\n`
        + `${t('physics')} ${stepMs.toFixed(2)} ms, max ${stepMax.toFixed(1)} ms`);
    }
    view.paced(gap, began);
  };
  requestAnimationFrame(frame);

  if (__TEST_HOOKS__ && new URLSearchParams(location.search).has('test')) {
    const { attachTestHooks } = await import('./testHooks');
    attachTestHooks({ session: () => session, shots: () => shots.length, playing: () => epilogue.playing, view, controls, advance, timing: () => ({ fps, stepMs, stepMax }) });
  }
}

const fresh = () => new Session('kassenhaus', crypto.getRandomValues(new Uint32Array(1))[0]);

/** Letzter Spielstand, sonst die Sicherungskopie */
function resume() {
  for (const save of loadSaves()) {
    try { return new Session(save.building, save.seed, undefined, save); } catch (e) { console.warn('Spielstand verworfen', e); }
  }
  return null;
}

const settings = loadSettings();
setLanguage(settings.lang);
document.documentElement.lang = settings.lang;
document.title = t('title');
const splash = new Splash();
if (!splash.handheld()) main(splash, settings).catch((e) => { console.error(e); splash.fail(); });
