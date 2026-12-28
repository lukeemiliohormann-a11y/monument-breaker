import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import './hud.css';
import { t } from '../data/i18n';
import type { BuildingId, ToolId } from '../sim/Economy';
import * as format from './format';
import { icon } from './icons';

export interface HudState {
  money: number; income: number; machines: number; standing: number; backpack: number; capacity: number;
  aim: 'none' | 'part' | 'weak'; active: boolean; film: boolean; building: BuildingId; gateOpen: boolean;
  tools: readonly ToolId[]; tool: ToolId; limit: 'hand' | 'transport'; charge: number;
  /** Vorrat je Sprengwaffe, der Bruchteil ist der naechste Schuss */
  ammo: readonly { tool: ToolId; ready: number; shots: number }[];
  /** So viele Ladungen kleben und warten auf den Zuender */
  armed: number;
  /** Etwas an der Werkbank ist bezahlbar; `nudge`, solange noch nie gekauft wurde */
  shop: boolean; nudge: boolean; packLevel: number;
  /** Radlader: gekauft, nah genug zum Einsteigen oder besetzt. Am Steuer zeigt der Rucksack die Schaufel. */
  ride: 'none' | 'away' | 'near' | 'driving'; loadLevel: number;
  /** Der Blick liegt auf Schutt, den der Spieler noch nie zerschlagen hat */
  smashHint: boolean;
  /** Laufende Kette. `left` ist der Rest der Frist, 0 wenn sie gerissen ist. */
  combo: { count: number; factor: number; left: number; gain: number; record: number };
}

const BUCKET = 'M4 16h30l10 28c0 3-2 5-5 5H12c-5 0-8-3-8-8z';
const PACK = 'M14 12c0-8 20-8 20 0h4c5 0 8 4 8 9v26c0 4-3 7-7 7H9c-4 0-7-3-7-7V21c0-5 3-9 8-9z';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private shownMoney = 0;
  private last: Record<string, string> = {};
  /** Rest der Einblendung in Sekunden, wartet waehrend der Einsturzkamera */
  private onAir = 0;
  /** So lange steht noch da, wie man faehrt */
  private lesson = 6;
  /** So lange bleibt das Ergebnis einer gerissenen Kette noch stehen */
  private echo = 0;

  constructor(parent: HTMLElement) {
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="purse"><b data-id="money">0</b><span data-id="income"></span><span data-id="machines" hidden></span><span data-id="limit"></span></div>
      <div class="site"><span data-id="name"></span><i><u data-id="bar"></u></i><b data-id="left"></b></div>
      <div class="combo" data-id="combo"><b data-id="factor"></b><p><span data-id="count"></span><em data-id="gain"></em></p><i><u data-id="fuse"></u></i><span class="best" data-id="best"></span></div>
      <div class="dot" data-id="dot"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 23 21H1z"/><path class="crack" d="m12.6 8-2 4.4 3 2.2-2 4.4"/></svg></div>
      <div class="weak" data-id="weak">${t('weak')}</div>
      <div class="ring" data-id="ring"></div>
      <div class="tools"><div class="slots" data-id="tools"></div><div class="tool shop" data-id="shop"><kbd>E</kbd><span>${t('shop')}</span></div></div>
      <div class="hint" data-id="nudge">${t('shopHint')} <kbd>E</kbd></div>
      <div class="tool shop ride" data-id="ride" hidden><kbd>R</kbd><span data-id="rideText"></span></div>
      <div class="pack" data-id="pack">
        <b data-id="load"></b>
        <svg viewBox="0 0 48 58" aria-hidden="true"><defs><clipPath id="packshape"><path data-id="packClip" d="${PACK}"/></clipPath></defs>
          <path class="body" data-id="packBody" d="${PACK}"/><rect data-id="fill" clip-path="url(#packshape)" x="0" y="4" width="48" height="52"/><path class="line" data-id="packLine" d="${PACK}M12 34h24v12H12z"/></svg>
      </div>
      <div class="hint" data-id="hint">${t('full')}</div>
      <div class="hint" data-id="smash">${t('smashHint')}</div>
      <div class="hint" data-id="wheel">${t('drive')}</div>
      <div class="hint" data-id="ignite">${t('ignite')}</div>
      <div class="start" data-id="start"><b>${t('start')}</b><span>${t('controls')}</span></div>
      <div class="hint" data-id="open">${t('gateOpen')}</div>
      <div class="radio" data-id="radio"><svg viewBox="0 0 24 40" aria-hidden="true"><path d="M4 12h16v26H4zM8 12V1M8 17h8M8 21h8M8 25h8"/><circle cx="12" cy="32" r="2.5"/></svg><p><b>${t('director')}</b><span data-id="line"></span></p><em data-id="bonus"></em></div>
      <pre class="stats" data-id="stats" hidden></pre>`;
    this.root.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => { this.el[e.dataset.id!] = e; });
    parent.append(this.root);
  }

  private text(id: string, value: string) { if (this.last[id] !== value) { this.last[id] = value; this.el[id].textContent = value; } }

  update(dt: number, s: HudState) {
    this.shownMoney += (s.money - this.shownMoney) * Math.min(1, dt * 11);
    if (Math.abs(s.money - this.shownMoney) < 0.5) this.shownMoney = s.money;
    this.text('money', format.money(Math.floor(this.shownMoney + 1e-6)));
    this.text('income', `+${format.rate(s.income)} €${t('perSecond')} ${t('lately')}`);
    this.text('machines', `${t('machines')} ${format.rate(s.machines)} €${t('perSecond')}`);
    this.el.machines.hidden = s.machines <= 0;
    this.text('left', `${format.percent(s.standing)} ${t('left')}`);
    this.text('limit', `${t('limitedBy')}: ${t(s.limit === 'hand' ? 'limitHand' : 'limitTransport')}`);
    const slots = [...s.tools, s.tool, ...s.ammo.map((a) => a.shots)].join();
    if (this.last.tools !== slots) {
      this.last.tools = slots;
      this.el.tools.innerHTML = s.tools.map((id, i) => `<div class="tool${id === s.tool ? ' on' : ''}"><kbd>${i + 1}</kbd>${icon(id)}${id === s.tool ? `<span>${t(id)}</span>` : ''}${this.pips(s, id)}</div>`).join('');
    }
    for (const a of s.ammo) {
      const key = `ammo-${a.tool}`, now = a.ready.toFixed(2);
      if (this.last[key] === now + slots) continue;
      this.last[key] = now + slots;
      this.el.tools.querySelectorAll<HTMLElement>(`[data-ammo=${a.tool}] u`).forEach((u, i) => { u.style.setProperty('--f', String(Math.max(0, Math.min(1, a.ready - i)))); u.classList.toggle('ready', a.ready >= i + 1); });
    }
    this.el.shop.classList.toggle('on', s.shop);
    // Ein Schlag auf den Schutt genuegt, dann ist der Hinweis fuer immer weg. Solange geht er den anderen vor.
    const teach = s.smashHint && s.active && !s.gateOpen && !s.armed;
    this.el.smash.classList.toggle('on', teach);
    this.el.nudge.classList.toggle('on', !teach && s.nudge && s.active && !s.gateOpen && !s.armed && s.ride !== 'driving');
    this.el.ring.style.setProperty('--charge', String(s.charge));
    this.el.ring.classList.toggle('on', s.charge > 0.12);
    const driving = s.ride === 'driving';
    this.vehicle(s, driving, dt);
    this.streak(s.combo, s.active || s.film, dt);
    this.el.pack.style.setProperty('--size', String(1 + (driving ? s.loadLevel : s.packLevel) * 0.045));
    this.el.bar.style.transform = `scaleX(${s.standing})`;
    const fill = Math.min(1, s.backpack / s.capacity);
    this.text('load', `${Math.round(fill * 100)} %`);
    this.el.fill.style.transform = `scaleY(${fill})`;
    const full = fill > 0.995;
    this.el.pack.classList.toggle('full', full);
    // Der Sauger leert den Rucksack selbst
    this.el.hint.classList.toggle('on', !teach && full && s.active && !s.nudge && !s.gateOpen && !s.armed && (driving || s.tool !== 'schuttsauger'));
    this.el.ignite.classList.toggle('on', s.armed > 0 && s.active && !s.gateOpen);
    this.el.dot.dataset.aim = s.aim;
    this.el.weak.classList.toggle('on', s.aim === 'weak');
    if (!s.film) this.onAir -= dt;
    this.el.radio.classList.toggle('on', this.onAir > 0 && !s.film);
    this.root.classList.toggle('film', s.film);
    this.el.start.classList.toggle('on', !s.active && !s.film);
    this.el.open.classList.toggle('on', s.gateOpen && s.active);
    this.text('name', t(s.building));
  }

  /** Ab dem zweiten Einsturz in Folge */
  private streak({ count, factor, left, gain, record }: HudState['combo'], running: boolean, dt: number) {
    const alive = left > 0 && count > 1;
    this.echo = alive ? 2.5 : this.echo - dt;
    // In der Pause steht dort der Knopf fuer die Einstellungen
    this.el.combo.classList.toggle('on', this.echo > 0 && running);
    this.el.combo.classList.toggle('over', !alive);
    if (count > 1 && this.echo > 0) this.text('gain', gain > 0 ? `+${format.price(Math.round(gain))}` : '');
    this.el.fuse.style.transform = `scaleX(${left})`;
    if (!alive) return;
    const now = String(count);
    if (this.last.count !== `${now} ${t('collapses')}`) {
      // Jeder Einsturz laesst den Faktor kurz aufspringen
      this.el.factor.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      this.text('count', `${now} ${t('collapses')}`);
    }
    this.text('factor', `×${format.rate(factor)}`);
    this.text('best', count >= record ? t('newRecord') : `${t('record')} ${record}`);
    this.el.combo.classList.toggle('fresh', count >= record);
  }

  private vehicle(s: HudState, driving: boolean, dt: number) {
    if (this.last.ride !== s.ride) {
      const was = this.last.ride === 'driving';
      this.last.ride = s.ride;
      this.el.ride.hidden = s.ride === 'none';
      this.el.ride.classList.toggle('on', s.ride === 'near');
      this.root.classList.toggle('driving', driving);
      this.text('rideText', t(driving ? 'alight' : s.ride === 'near' ? 'board' : 'radlader'));
      if (was !== driving) {
        const shape = driving ? BUCKET : PACK;
        for (const [id, more] of [['packBody', ''], ['packClip', ''], ['packLine', driving ? 'M4 28h34' : 'M12 34h24v12H12z']]) this.el[id].setAttribute('d', shape + more);
        this.text('hint', t(driving ? 'bucketFull' : 'full'));
      }
    }
    if (driving && s.active) this.lesson -= dt;
    this.el.wheel.classList.toggle('on', driving && s.active && this.lesson > 0 && s.backpack < s.capacity * 0.995);
  }

  private pips(s: HudState, id: ToolId) {
    const shots = s.ammo.find((a) => a.tool === id)?.shots;
    return shots ? `<i class="pips" data-ammo="${id}">${'<u></u>'.repeat(shots)}</i>` : '';
  }

  /** Funkspruch des Parkdirektors, hoechstens acht Sekunden */
  radio(line: string, gain: number) {
    this.text('line', line);
    this.text('bonus', gain > 0 ? `+${format.money(Math.round(gain))}` : '');
    this.onAir = 7;
  }

  dispose() { this.root.remove(); }
  toggleStats() { this.el.stats.hidden = !this.el.stats.hidden; }
  stats(text: string) { if (!this.el.stats.hidden) this.text('stats', text); }
}
