import './workbench.css';
import { t, type TextKey } from '../data/i18n';
import { BUILDING_IDS, isTool, needsOf, parentOf, TOOL_IDS, type Economy, type ItemId, type NodeId } from '../sim/Economy';
import balance from '../data/balance.json';
import * as format from './format';
import { icon } from './icons';

type Row = [TextKey, readonly ItemId[]];
/** Blatt Ausbau: acht Felder je Zeile, darunter teilen sich zwei Zweige eine Zeile */
const ROWS: Row[] = [
  ['rowTools', TOOL_IDS],
  ['rowHand', ['fester_griff', 'schnelles_handgelenk', 'blick_fuer_risse', 'volltreffer', 'breiter_schlag']],
  ['rowQuake', ['schwerer_aufprall', 'resonanz', 'materialkunde']],
  ['rowTransport', ['groesserer_rucksack', 'schnelle_schuhe', 'truemmermagnet', 'schuttrutsche', 'sortieranlage']],
  ['rowCab', ['radlader', 'fuehrerschein', 'lastkahn']],
  ['rowBlast', ['sprengkraft', 'sprengradius', 'schnellladen', 'munitionsgurt']],
  ['rowGear', ['raeumroboter', 'ladeflaeche', 'foerderband', 'saugkraft']],
];
/** Blatt Baustelle: Bauwerk, Mannschaft und schweres Geraet */
const YARD: Row[] = [
  ['rowSite', ['statikblick', 'kettenreaktion', 'fallrichtung', 'erster_lehrling', 'eingespielt', 'werkstatt_niveau']],
  ['rowYard', ['muldenkipper', 'hydraulik', 'grosse_schaufel', 'fuhrpark', 'abbruchroboter', 'bagger']],
  ['rowArena', ['bogenschub', 'spolien', 'diamantmeissel']],
];
/** Blatt Taktiken: oben die Meisterschaften, nach Taktik gruppiert */
const SCHOOLS: [TextKey, readonly NodeId[]][] = [
  ['dauerfeuer', ['meister_presslufthammer']], ['wucht', ['meister_hammer', 'meister_vorschlaghammer']], ['sprengen', ['meister_dynamit', 'meister_panzerfaust']],
  ['automatik', ['ausbildung']], ['feinarbeit', ['meister_teeloeffel']], ['steuer', ['meister_suppenkelle']],
];
const MASTERS = SCHOOLS.flatMap(([, ids]) => ids);
/** Darunter die Synergien, so gereiht, dass sich keine Linie kreuzt */
const BONDS: readonly NodeId[] = ['druckluft', 'schmiedefeuer', 'sollbruch', 'sprengmeister', 'zielfernrohr', 'nachtschicht', 'loeffelgarde', 'schaufelkunde'];
const SHEETS = { plan: ROWS.flatMap(([, ids]) => ids), yard: YARD.flatMap(([, ids]) => ids), tactics: [...MASTERS, ...BONDS] } as const;
type SheetId = keyof typeof SHEETS;
/** In dieser Reihenfolge blaettert Q weiter */
const TABS: Record<SheetId, TextKey> = { plan: 'sheetPlan', yard: 'sheetYard', tactics: 'sheetTactics' };
/** Alles, was an der Werkbank zu haben ist */
export const ORDER: readonly ItemId[] = [...SHEETS.plan, ...SHEETS.yard, ...SHEETS.tactics];
const COLUMNS = 8;
const TALLY = 10;
const HOLD_FIRST = 380, HOLD_NEXT = 95;
/** Was sich mit jeder Stufe Werkstatt-Niveau auf der Bank ansammelt */
const CLUTTER = ['M4 34 30 8l5 5L9 39l-7 2z', 'M20 4a16 16 0 1 0 .1 0M20 13a7 7 0 1 0 .1 0', 'M2 14h36v10H2zM8 14v5M14 14v5M20 14v5M26 14v5M32 14v5',
  'M8 6h20v28H8zM28 12h7v14h-7', 'M18 4h6v26l-3 7-3-7zM14 4h14', 'M5 30 20 6l15 24zM14 24l6-9 6 9z'];

interface Card { root: HTMLButtonElement; tag: HTMLElement; note: HTMLElement; count: HTMLElement; marks: HTMLElement[]; steps: HTMLElement[]; last: string }

/** Ausgerollter Bauplan. Zeigt nur an und meldet Kaufwuensche. */
export class Workbench {
  isOpen = false;
  private root = document.createElement('section');
  private cards = new Map<ItemId, Card>();
  private purse: HTMLElement;
  private clutter: HTMLElement;
  private hold = 0;
  private economy: Economy | null = null;
  private sheet: SheetId = 'plan';
  private tabs: HTMLButtonElement[];
  private links: { from: ItemId; level: number; to: ItemId; path: SVGPathElement }[] = [];

  constructor(parent: HTMLElement, private on: { buy(id: ItemId): boolean; close(): void }) {
    this.root.className = 'bench';
    this.root.setAttribute('aria-label', t('shop'));
    this.root.inert = true;
    this.root.innerHTML = `
      <svg width="0" height="0" aria-hidden="true"><filter id="chalk"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" result="n"/>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter></svg>
      <div class="sheet">
        <header><h1>${t('shop')}</h1><b data-purse></b>
          <nav role="tablist">${Object.entries(TABS).map(([id, label]) => `<button type="button" role="tab" data-sheet="${id}">${t(label)}</button>`).join('')}<kbd>Q</kbd></nav>
          <span>${t('shopHelp')}</span></header>
        <div class="page plan" role="tabpanel">
          ${ROWS.map((row) => this.branch(row)).join('')}
        </div>
        <div class="page yard" role="tabpanel">
          ${YARD.map((row) => this.branch(row)).join('')}
          <div class="clutter" aria-hidden="true"></div>
        </div>
        <div class="page tactics" role="tabpanel">
          <p>${t('tacticsHelp')}</p>
          ${SCHOOLS.map(([label, ids]) => `<h2 style="grid-column:span ${ids.length}">${t(label)}</h2>`).join('')}
          ${MASTERS.map((id) => this.master(id)).join('')}
          <svg class="bonds" viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true">${this.wires()}</svg>
          ${BONDS.map((id) => this.bond(id)).join('')}
        </div>
      </div>`;
    this.tabs = [...this.root.querySelectorAll<HTMLButtonElement>('[data-sheet]')];
    for (const tab of this.tabs) tab.addEventListener('click', () => this.show(tab.dataset.sheet as SheetId));
    this.root.querySelectorAll<SVGPathElement>('.bonds path[data-to]').forEach((path) => this.links.push({ from: path.dataset.from as ItemId, level: Number(path.dataset.level), to: path.dataset.to as ItemId, path }));
    this.purse = this.root.querySelector('[data-purse]')!;
    this.clutter = this.root.querySelector('.clutter')!;
    for (const id of ORDER) {
      const root = this.root.querySelector<HTMLButtonElement>(`[data-item=${id}]`)!;
      const at = (s: string) => root.querySelector<HTMLElement>(s)!;
      this.cards.set(id, { root, tag: at('.tag'), note: at('.note'), count: at('.count'), marks: [...root.querySelectorAll<HTMLElement>('.tally i')], steps: [...root.querySelectorAll<HTMLElement>('[data-step]')], last: '' });
      root.addEventListener('pointerdown', (e) => { if (e.button === 0) this.press(id); });
      // Tastatur: Enter und Leertaste kommen als Klick ohne Mauszaehler an
      root.addEventListener('click', (e) => { if (e.detail === 0) this.buy(id); });
    }
    window.addEventListener('pointerup', this.release);
    window.addEventListener('blur', this.release);
    this.root.addEventListener('mousedown', (e) => { if (e.target === this.root) this.on.close(); });
    this.root.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 'q') { const ids = Object.keys(TABS) as SheetId[]; this.show(ids[(ids.indexOf(this.sheet) + 1) % ids.length], true); return; }
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key], list = SHEETS[this.sheet];
      const now = list.findIndex((id) => this.cards.get(id)!.root === document.activeElement);
      if (!step || now < 0) return;
      e.preventDefault();
      this.cards.get(list[(now + step + list.length) % list.length])!.root.focus();
    });
    this.show('plan');
    parent.append(this.root);
  }

  /** Kreidelinien von den Meisterschaften zu ihren Synergien */
  private wires() {
    const at = (i: number) => i * 100 + 50;
    return BONDS.flatMap((to, j) => needsOf(to).filter((n) => MASTERS.includes(n.id as NodeId)).sort((a, b) => MASTERS.indexOf(a.id as NodeId) - MASTERS.indexOf(b.id as NodeId)).map((n, k, all) => {
      const x = at(MASTERS.indexOf(n.id as NodeId)), y = at(j) + (all.length > 1 ? (k - (all.length - 1) / 2) * 34 : 0);
      return `<path class="wire" d="M${x} 0C${x} 55 ${y} 45 ${y} 100"/><path data-from="${n.id}" data-level="${n.level}" data-to="${to}" pathLength="1" d="M${x} 0C${x} 55 ${y} 45 ${y} 100"/>`;
    })).join('');
  }
  private head(id: NodeId) {
    return `${icon(id)}<span class="name">${t(id)}</span><span class="tally">${'<i></i>'.repeat(balance.nodes[id].max ?? TALLY)}<em class="count"></em></span>`;
  }
  private master(id: NodeId) {
    const { traits } = balance.nodes[id] as { traits: number[] };
    return `<button type="button" class="card tall" data-item="${id}">${this.head(id)}<span class="fx">${t(`${id}_fx` as TextKey)}</span>
      <span class="steps">${traits.map((level, i) => `<span data-step="${level}"><b>${level}</b>${t(`${id}_t${i + 1}` as TextKey)}</span>`).join('')}</span>
      <span class="deal"><b class="tag"></b><small class="note"></small></span></button>`;
  }
  private bond(id: NodeId) {
    const needs = needsOf(id);
    return `<button type="button" class="card tall bond" data-item="${id}">${this.head(id)}<span class="fx">${t(`${id}_fx` as TextKey)}<br>${t(needs.length > 2 ? 'allPlus' : 'bothPlus')}</span>
      <span class="steps">${needs.map((n) => `<span data-step="${n.level}" data-need="${n.id}"><b>${n.level}</b>${t(n.id)}</span>`).join('')}</span>
      <span class="deal"><b class="tag"></b><small class="note"></small></span></button>`;
  }

  private show(sheet: SheetId, focus = false) {
    this.sheet = sheet;
    this.release();
    this.root.dataset.sheet = sheet;
    for (const tab of this.tabs) tab.setAttribute('aria-selected', String(tab.dataset.sheet === sheet));
    if (focus) this.focus();
  }
  private focus() {
    const list = SHEETS[this.sheet].map((id) => this.cards.get(id)!.root);
    (list.find((c) => c.dataset.status === 'buyable') ?? (this.sheet === 'plan' ? this.cards.get('fester_griff')!.root : list[0])).focus({ preventScroll: true });
  }

  private branch([label, ids]: Row) {
    return `<div class="branch" style="--n:${ids.length}"><h2>${t(label)}</h2>${ids.map((id, i) => this.card(id, ids[i - 1])).join('')}</div>`;
  }
  private card(id: ItemId, left?: ItemId) {
    const max = isTool(id) ? 0 : (balance.nodes[id].max ?? TALLY);
    const linked = left && parentOf(id) === left ? ' linked' : '';
    return `<button type="button" class="card${linked}" data-item="${id}">${icon(id)}
      <span class="name">${t(id)}</span><span class="fx">${t(`${id}_fx` as TextKey)}</span>
      <span class="tally">${'<i></i>'.repeat(max)}<em class="count"></em></span>
      <span class="deal"><b class="tag"></b><small class="note"></small></span></button>`;
  }

  dispose() { this.release(); window.removeEventListener('pointerup', this.release); window.removeEventListener('blur', this.release); this.root.remove(); }

  toggle(open: boolean) {
    this.isOpen = open;
    this.release();
    this.root.classList.toggle('open', open);
    this.root.inert = !open;
    if (open) this.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private press(id: ItemId) {
    this.release();
    const again = (delay: number) => { this.hold = window.setTimeout(() => { if (this.buy(id)) again(HOLD_NEXT); }, delay); };
    if (this.buy(id)) again(HOLD_FIRST);
  }
  private release = () => { window.clearTimeout(this.hold); };

  private buy(id: ItemId) {
    const c = this.cards.get(id)!.root;
    const done = this.on.buy(id);
    c.classList.remove('bought', 'refused');
    void c.offsetWidth; // startet die Animation neu
    c.classList.add(done ? 'bought' : 'refused');
    if (this.economy) this.update(this.economy);
    return done;
  }

  update(e: Economy) {
    this.economy = e;
    this.purse.textContent = format.money(Math.floor(e.money + 1e-6));
    for (const tab of this.tabs) tab.classList.toggle('new', SHEETS[tab.dataset.sheet as SheetId].some((id) => e.status(id) === 'buyable'));
    for (const { from, level, path } of this.links) path.classList.toggle('on', e.meets({ id: from, level }));
    for (const [id, c] of this.cards) {
      const status = e.status(id), level = isTool(id) ? 0 : e.levels[id];
      const parent = parentOf(id), joined = !!parent && e.owns(parent);
      const tag = status === 'max' ? t(isTool(id) ? 'owned' : 'maxed') : format.price(e.price(id));
      const note = status === 'money' ? `${t('wait')} ${format.wait(e.wait(id))}`
        : status === 'parent' ? (parent && !joined ? `${t('needs')} ${t(parent)}` : '')
          : status === 'building' ? `${t('from')} ${t(BUILDING_IDS[(isTool(id) ? balance.tools[id] : balance.nodes[id]).building])}` : '';
      const met = c.steps.map((s) => (s.dataset.need ? e.meets({ id: s.dataset.need as ItemId, level: Number(s.dataset.step) }) : level >= Number(s.dataset.step)));
      const key = [status, level, tag, note, joined, ...met].join('|');
      if (c.last === key) continue;
      c.last = key;
      c.root.dataset.status = status;
      c.root.setAttribute('aria-disabled', String(status !== 'buyable'));
      c.root.classList.toggle('joined', joined);
      c.steps.forEach((s, i) => s.classList.toggle('on', met[i]));
      c.tag.textContent = tag;
      c.note.textContent = note;
      if (isTool(id)) continue;
      const endless = balance.nodes[id].max === null;
      c.count.textContent = endless ? String(level) : `${level}/${balance.nodes[id].max}`;
      const drawn = endless && level > 0 ? ((level - 1) % TALLY) + 1 : level;
      c.marks.forEach((m, i) => m.classList.toggle('on', i < drawn));
    }
    const items = Math.min(16, e.levels.werkstatt_niveau);
    while (this.clutter.childElementCount < items) {
      const i = this.clutter.childElementCount;
      this.clutter.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 42 42" style="--r:${((i * 47) % 70) - 35}deg;--y:${(i * 5) % 9}px"><path d="${CLUTTER[i % CLUTTER.length]}"/></svg>`);
    }
  }
}
