// The bar at the bottom of the window. A button in it does not open a window: the bar itself grows into what was asked for.
import { html, reducedMotion } from './util.js';

const ICONS = {
  play: 'M5 3.2v9.6l8-4.8z',
  stop: 'M4 4h8v8H4z',
  film: 'M2.5 4.5h7.5v7H2.5zM10 7l3.5-2v6L10 9',
  drop: 'M8 2.2c2.6 3.3 4 5.2 4 7.1a4 4 0 0 1-8 0c0-1.9 1.4-3.8 4-7.1z',
  chart: 'M2.5 12.5c3-.4 4-2 5-4.5s2-4 6-4.5',
  tune: 'M2.5 5h6M12 5h1.5M2.5 11H4M7.5 11h6M10.2 3.2v3.6M5.8 9.2v3.6',
};
const icon = (name) => html`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" ${name === 'play' || name === 'stop' || name === 'drop' ? 'class=solid' : ''}><path d="${ICONS[name]}"/></svg>`;

export class Dock {
  /** `buttons`: [{ name, icon, label, act } or { name, icon, label, title, fill }]. `fill(el, dock)` writes what the bar grows into. `extra` stands beside the buttons. The bar is at the foot of `home`, or of the window. */
  constructor(buttons, extra = '', home = null) {
    this.buttons = buttons;
    this.host = document.createElement('div');
    this.host.className = home ? 'dock inside' : 'dock';
    this.host.innerHTML = html`<div class="skin"><div class="bar" role="toolbar" aria-label="Chart">${buttons.map((b) => html`<button type="button" data-name="${b.name}"${b.fill ? html` aria-expanded="false"` : ''}>${icon(b.icon)}<span>${b.label}</span></button>`)}${extra}</div><div class="tray" role="dialog" inert></div></div>`;
    (home ?? document.body).append(this.host);
    this.skin = this.host.firstElementChild;
    [this.bar, this.tray] = this.skin.children;
    this.bar.onclick = (e) => {
      const name = e.target.closest('button')?.dataset.name;
      const button = this.buttons.find((b) => b.name === name);
      if (button?.fill) this.open(button); else button?.act();
    };
    this.away = (e) => { if (this.shown && !this.host.contains(e.target)) this.close(false); };
    this.key = (e) => { if (e.key === 'Escape' && this.shown) { e.stopPropagation(); this.close(); } };
    document.addEventListener('pointerdown', this.away);
    this.host.addEventListener('keydown', this.key);
    this.seen = new ResizeObserver(() => this.fit());
    this.seen.observe(this.bar);
    this.fit();
  }

  /** The skin takes the size of what is in it. */
  fit() {
    const el = this.shown ? this.tray.firstElementChild : this.bar;
    if (!el) return;
    this.skin.style.width = `${el.offsetWidth}px`;
    this.skin.style.height = `${el.offsetHeight}px`;
  }

  open(button) {
    this.shown = button;
    this.tray.setAttribute('aria-label', button.title);
    this.tray.innerHTML = html`<div class="sheet"><div class="sheet-head"><b>${button.title}</b><button type="button" class="shut" aria-label="Close"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></div><div class="sheet-body"></div></div>`;
    this.tray.querySelector('.shut').onclick = () => this.close();
    button.fill(this.tray.querySelector('.sheet-body'), this);
    this.bar.inert = true;
    this.tray.inert = false;
    this.host.classList.add('open');
    this.bar.querySelector(`[data-name="${button.name}"]`).setAttribute('aria-expanded', 'true');
    this.seen.disconnect();
    this.seen.observe(this.tray.firstElementChild);
    this.fit();
    const first = this.tray.querySelector('input') ?? this.tray.querySelector('.sheet-body button');
    if (matchMedia('(hover: hover)').matches) first?.focus({ preventScroll: true });
  }

  close(back = true) {
    const button = this.shown;
    if (!button) return;
    this.shown = null;
    this.bar.inert = false;
    this.tray.inert = true;
    this.host.classList.remove('open');
    const from = this.bar.querySelector(`[data-name="${button.name}"]`);
    from.setAttribute('aria-expanded', 'false');
    if (back) from.focus({ preventScroll: true });
    this.seen.disconnect();
    this.seen.observe(this.bar);
    this.fit();
  }

  /** Changes a button's words and icon, for example while the chart plays. */
  label(name, words, picture) {
    const button = this.bar.querySelector(`[data-name="${name}"]`);
    button.innerHTML = html`${icon(picture)}<span>${words}</span>`;
    this.fit();
  }

  /** Shows a button, or takes it away. */
  toggle(name, on) { this.bar.querySelector(`[data-name="${name}"]`).hidden = !on; this.fit(); }

  destroy() {
    this.seen.disconnect();
    document.removeEventListener('pointerdown', this.away);
    if (reducedMotion()) { this.host.remove(); return; }
    this.host.classList.add('gone');
    setTimeout(() => this.host.remove(), 250);
  }
}
