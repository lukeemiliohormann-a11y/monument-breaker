import { t } from '../data/i18n';
import './splash.css';

/** Steht vor dem Spiel, bis die Aufnahmen geladen sind, und sagt, wenn das Geraet es nicht spielen kann */
export class Splash {
  private el = document.createElement('div');

  constructor() {
    this.el.className = 'splash';
    this.el.setAttribute('role', 'status');
    document.body.append(this.el);
    this.say('loading');
  }

  private say(key: 'loading' | 'needsDesktop' | 'noGraphics') { this.el.innerHTML = `<b>${t('title')}</b><span>${t(key)}</span>`; }

  /** Handys und Tablets ohne Maus: dort gar nicht erst 15 MB laden */
  handheld() {
    const bare = matchMedia('(hover: none) and (pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    if (bare) this.say('needsDesktop');
    return bare;
  }
  fail() { if (!this.el.isConnected) document.body.append(this.el); this.say('noGraphics'); }
  done() { this.el.remove(); }
}
