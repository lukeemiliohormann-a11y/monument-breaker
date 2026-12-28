import './settings.css';
import { t, type TextKey } from '../data/i18n';
import { RANGE, type Settings } from './settings';

/** Einstellungen in der Pause: Schalter, Regler, Sprache, Spielstand als Datei */
export class SettingsPanel {
  isOpen = false;
  private sure = false;
  private root = document.createElement('section');
  private button = document.createElement('button');

  constructor(parent: HTMLElement, private settings: Settings, private on: {
    change(s: Settings): void; save(): { name: string; text: string }; load(text: string): boolean; restart(): void;
  }) {
    this.button.type = 'button';
    this.button.className = 'gear';
    this.button.textContent = t('settings');
    this.button.onclick = () => this.toggle(!this.isOpen);
    this.root.className = 'settings';
    this.root.setAttribute('aria-label', t('settings'));
    const check = (id: 'shake' | 'slowmo' | 'flashes') => `<label><span>${t(id)}</span><input type="checkbox" name="${id}"${settings[id] ? ' checked' : ''}></label>`;
    const range = (id: 'volume' | 'sensitivity') => `<label><span>${t(id)}</span><input type="range" name="${id}" min="${RANGE[id][0]}" max="${RANGE[id][1]}" step="0.05" value="${settings[id]}"><output></output></label>`;
    this.root.innerHTML = `<form><h1>${t('settings')}</h1>
      ${check('shake')}${check('slowmo')}${check('flashes')}${range('volume')}${range('sensitivity')}
      <label><span>${t('lang')}</span><select name="language"><option value="de">Deutsch</option><option value="en">English</option></select></label>
      <div class="file"><button type="button" data-do="save">${t('exportSave')}</button><button type="button" data-do="load">${t('importSave')}</button>
        <input type="file" accept=".json,application/json" hidden>
        <button type="button" class="restart" data-do="restart">${t('restart')}</button></div>
      <p role="status"></p><button type="button" class="back" data-do="close">${t('back')}</button></form>`;
    const form = this.root.querySelector('form')!;
    form.querySelector('select')!.value = settings.lang;
    form.onsubmit = (e) => e.preventDefault();
    form.oninput = (e) => { if ((e.target as HTMLInputElement).type !== 'file') this.read(form); };
    this.show(form);
    const file = form.querySelector<HTMLInputElement>('input[type=file]')!;
    form.onclick = (e) => {
      const act = (e.target as HTMLElement).dataset.do;
      if (act === 'save') this.download();
      if (act === 'load') file.click();
      if (act === 'restart') {
        if (this.sure) { this.toggle(false); this.on.restart(); } else { this.ask(true); this.say('restartAsk'); }
      }
      if (act === 'close') this.toggle(false);
    };
    file.onchange = async () => {
      const text = await file.files?.[0]?.text();
      file.value = '';
      if (text !== undefined) this.say(this.on.load(text) ? 'importDone' : 'importFailed');
    };
    this.root.onmousedown = (e) => { if (e.target === this.root) this.toggle(false); };
    this.root.onkeydown = (e) => { if (e.key === 'Escape') this.toggle(false); };
    parent.append(this.button, this.root);
  }

  /** Neu anfangen braucht einen zweiten Klick */
  private ask(sure: boolean) { this.sure = sure; this.root.querySelector('.restart')!.textContent = t(sure ? 'restartSure' : 'restart'); }
  private say(key: TextKey) { this.root.querySelector('p')!.textContent = t(key); }

  private read(form: HTMLFormElement) {
    const f = form.elements as unknown as Record<string, HTMLInputElement>;
    const lang = f.language.value === 'en' ? 'en' : 'de';
    this.settings = {
      shake: f.shake.checked, slowmo: f.slowmo.checked, flashes: f.flashes.checked,
      volume: Number(f.volume.value), sensitivity: Number(f.sensitivity.value), lang,
    };
    this.show(form);
    this.on.change(this.settings);
  }
  private show(form: HTMLFormElement) {
    for (const o of form.querySelectorAll('output')) o.textContent = `${Math.round(Number((o.previousElementSibling as HTMLInputElement).value) * 100)} %`;
  }

  private download() {
    const { name, text } = this.on.save();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.say('exportDone');
  }

  toggle(open: boolean) {
    this.isOpen = open;
    this.root.classList.toggle('open', open);
    this.ask(false);
    if (open) { this.root.querySelector('p')!.textContent = ''; this.root.querySelector<HTMLElement>('input')!.focus(); } else (document.activeElement as HTMLElement | null)?.blur();
  }
  /** Nur in der Pause erreichbar */
  update(paused: boolean) {
    this.button.classList.toggle('on', paused);
    if (!paused && this.isOpen) this.toggle(false);
  }
  dispose() { this.root.remove(); this.button.remove(); }
}
