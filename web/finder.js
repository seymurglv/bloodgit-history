// Search from anywhere: Command-K, Control-K or a slash. Opens a repository, or picks several to compare or race.
import { api, html, number, compact, parseRepo, reducedMotion } from './util.js';

const MOST = 5;
const PAGES = [
  ['/top', 'Top repositories', 'and any month before today'],
  ['/random', 'A random repository', 'one nobody asked for'],
  ['/compare', 'Compare', 'up to five on one chart'],
  ['/race', 'Race', 'watch them pass each other'],
];

export class Finder {
  /** `go` opens an address of the site. */
  constructor(go) {
    this.go = go;
    this.picked = [];
    this.asked = 0;
    this.host = document.createElement('dialog');
    this.host.className = 'finder';
    this.host.setAttribute('aria-label', 'Search');
    this.host.innerHTML = html`<input class="find" type="text" placeholder="Repository, owner/name or a GitHub link" aria-label="Find a repository" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="finder-list" aria-autocomplete="list">
      <div class="basket" hidden></div><ul id="finder-list" role="listbox" aria-label="Results"></ul><p class="keys"><span><kbd>Enter</kbd> open</span><span><kbd>Shift Enter</kbd> pick several to compare or race</span></p>`;
    document.body.append(this.host);
    [this.input, this.basket, this.list] = this.host.children;
    this.input.oninput = () => this.look();
    this.input.onkeydown = (e) => this.key(e);
    this.list.onpointermove = (e) => { const i = this.rowOf(e.target); if (i >= 0 && i !== this.active) this.mark(i); };
    this.list.onclick = (e) => { const i = this.rowOf(e.target); if (i < 0) return; if (e.target.closest('.pick')) this.toggle(this.items[i].repo); else this.act(this.items[i]); };
    this.basket.onclick = (e) => {
      const button = e.target.closest('button');
      if (button?.dataset.drop) this.toggle(button.dataset.drop);
      else if (button) this.leave(`/${button.value}?repos=${this.picked.join(',')}`);
    };
    this.host.onclick = (e) => { if (e.target === this.host) this.host.close(); };
    addEventListener('keydown', (e) => {
      const typing = e.target.closest?.('input, textarea, [contenteditable]');
      if (((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey)) {
        if (document.querySelector('dialog[open]:not(.finder)')) return;
        e.preventDefault();
        if (this.host.open) this.host.close(); else this.open();
      }
    });
  }

  open() {
    this.picked = [];
    this.input.value = '';
    this.items = [];
    this.fillBasket();
    this.host.showModal();
    this.input.focus();
    this.look();
  }

  async look() {
    const ticket = ++this.asked;
    const text = this.input.value.trim();
    const pages = PAGES.map(([to, name, about]) => ({ to, name, about })).filter((page) => !text || page.name.toLowerCase().includes(text.toLowerCase()));
    let found = [];
    try { found = text ? (await api(`find?q=${encodeURIComponent(text)}`)).items : (await api('top?by=gained&days=7')).items.slice(0, 4).map((item) => ({ ...item, gained: item.value })); } catch { /* the pages and a typed name still work */ }
    if (ticket !== this.asked) return;
    const typed = parseRepo(text);
    const known = found.some((item) => item.repo.toLowerCase() === typed?.toLowerCase());
    this.items = [...found.slice(0, 7), ...(typed && !known ? [{ repo: typed, unknown: true }] : []), ...pages];
    this.fill();
    this.mark(0);
  }

  fill() {
    this.list.innerHTML = this.items.length ? html`${this.items.map((item, i) => {
      if (item.to) return html`<li role="option" id="finder-${i}"><span class="what"><b>${item.name}</b> ${item.about}</span></li>`;
      const [owner, short] = item.repo.split('/');
      const on = this.picked.includes(item.repo);
      return html`<li role="option" id="finder-${i}"><span class="what"><b>${short}</b> ${item.unknown ? `${owner}, read it from GitHub` : item.description || owner}</span><span>${item.gained ? `+${compact(item.gained)} this week` : item.stars == null ? '' : number(item.stars)}</span><button type="button" class="pick put" tabindex="-1" aria-pressed="${on}" aria-label="${on ? 'Leave out' : 'Pick'} ${item.repo}"><i aria-hidden="true"></i></button></li>`;
    })}` : html`<li class="none">Nothing here goes by that name. Type it as owner/name to read it from GitHub.</li>`;
  }

  rowOf(el) { return [...this.list.children].indexOf(el.closest('li:not(.none)')); }

  mark(i) {
    this.active = this.items.length ? i : -1;
    [...this.list.children].forEach((li, n) => li.setAttribute('aria-selected', n === this.active));
    if (this.active >= 0) this.input.setAttribute('aria-activedescendant', `finder-${i}`); else this.input.removeAttribute('aria-activedescendant');
  }

  key(e) {
    if (e.isComposing) return;
    const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (way && this.items.length) {
      e.preventDefault();
      this.mark((this.active + way + this.items.length) % this.items.length);
      this.list.children[this.active].scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Backspace' && !this.input.value && this.picked.length) this.toggle(this.picked.at(-1));
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const item = this.items[this.active];
    if (e.shiftKey) { if (item?.repo) { this.toggle(item.repo); this.input.select(); } return; }
    if (this.picked.length > 1 && !this.input.value) { this.leave(`/compare?repos=${this.picked.join(',')}`); return; }
    if (item) this.act(item);
  }

  act(item) { this.leave(item.to ?? `/${item.repo}`); }
  leave(to) { this.host.close(); this.go(to); }

  toggle(repo) {
    if (this.picked.includes(repo)) this.picked = this.picked.filter((other) => other !== repo);
    else if (this.picked.length < MOST) this.picked.push(repo);
    this.fillBasket();
    const { active } = this;
    this.fill();
    this.mark(active);
    this.input.focus();
  }

  fillBasket() {
    this.basket.hidden = !this.picked.length;
    const few = this.picked.length < 2;
    this.basket.innerHTML = html`${this.picked.map((repo) => html`<button type="button" data-drop="${repo}" aria-label="Leave out ${repo}">${repo.split('/')[1]} <span aria-hidden="true">×</span></button>`)}${few ? html`<span>and one more</span>` : html`<button type="button" class="red" value="compare">Compare</button><button type="button" class="red" value="race">Race</button>`}`;
    if (!few && !reducedMotion() && this.picked.length === 2) for (const button of this.basket.querySelectorAll('.red')) button.animate([{ scale: 0.8, opacity: 0 }, {}], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  }
}
