// The repositories on a chart, right above it: light one, take one off, put another next to it.
import { api, html, number, parseRepo } from './util.js';

const MOST = 5;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The repositories in a text such as "react vs vue" or a pasted list. A bare word is looked up among the known ones. */
export async function readNames(text) {
  const words = text.split(/\s+(?:vs\.?|versus|and)\s+|[\s,;]+/i).filter(Boolean).slice(0, MOST);
  const names = await Promise.all(words.map(async (word) => {
    const name = parseRepo(word);
    if (name || !/^[\w.-]+$/.test(word)) return name;
    try { return (await api(`find?q=${encodeURIComponent(word)}`)).items[0]?.repo ?? null; } catch { return null; }
  }));
  return names.includes(null) ? null : names.filter((name, i) => names.findIndex((other) => same(other, name)) === i);
}

export class Lineup {
  /**
   * `sets`: [[label, repositories]]. `fixed` can't be taken off. `change(names)` answers what is wrong, if anything.
   * `light` and `hover` get a name; without them the names are only a list. `field` is called instead of opening the
   * lineup's own field. `extra(names)` is written at the end.
   */
  constructor(host, options) {
    Object.assign(this, { host, options, names: [], items: [], active: -1, asked: 0 });
    host.classList.add('lineup');
    host.innerHTML = html`<ul class="chips"></ul><div class="adder"><button type="button" class="add" aria-expanded="false"><i aria-hidden="true"></i><span></span></button>
      <div class="add-field" hidden><input type="text" class="find" placeholder="Name, owner/name or link" aria-label="Add a repository" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="lineup-list">
      <div class="found"><ul id="lineup-list" role="listbox" aria-label="Repositories"></ul><p class="oops" role="alert"></p><div class="sets"></div></div></div></div><button type="button" class="quiet undo" hidden></button><span class="extra"></span>`;
    const find = (selector) => host.querySelector(selector);
    Object.assign(this, { chips: find('.chips'), adder: find('.adder'), button: find('.add'), box: find('.add-field'), input: find('input'), list: find('#lineup-list'), oops: find('.oops'), sets: find('.sets'), undo: find('.undo'), extra: find('.extra') });
    this.sets.innerHTML = html`${options.sets.map(([label], i) => html`<button type="button" value="${i}">${label}</button>`)}`;

    this.chips.onclick = (e) => {
      const drop = e.target.closest('[data-drop]');
      if (drop) { this.drop(drop.dataset.drop); return; }
      const name = e.target.closest('[data-light]')?.dataset.light;
      if (name) options.light?.(name);
    };
    if (options.hover) {
      this.chips.onpointerover = (e) => { if (e.pointerType === 'mouse') options.hover(e.target.closest('li')?.dataset.repo ?? null); };
      this.chips.onpointerleave = () => options.hover(null);
    }
    this.button.onclick = () => { if (options.field) options.field(); else this.open(); };
    this.undo.onclick = () => { const { before } = this; this.before = null; this.ask(before); };
    this.input.oninput = () => { this.oops.textContent = ''; this.look(); };
    this.input.onkeydown = (e) => this.key(e);
    this.input.onpaste = () => setTimeout(() => { if (/\s|,/.test(this.input.value.trim())) this.enter(); });
    this.box.onpointerdown = (e) => { if (e.target !== this.input) e.preventDefault(); }; // keeps the focus in the field
    this.box.addEventListener('focusout', (e) => { if (!this.box.contains(e.relatedTarget)) this.close(false); });
    this.list.onpointermove = (e) => { const i = [...this.list.children].indexOf(e.target.closest('li')); if (i >= 0 && i !== this.active) this.mark(i); };
    this.list.onclick = (e) => { const i = [...this.list.children].indexOf(e.target.closest('li')); if (this.items[i]) this.add([this.items[i].repo]); };
    this.sets.onclick = (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      const { fixed } = options;
      const [, set] = options.sets[button.value];
      this.ask(fixed ? [fixed, ...set.filter((name) => !same(name, fixed))].slice(0, MOST) : set).then((wrong) => { if (!wrong) this.close(); });
    };
  }

  /** Writes the names. `labels` are how they are called here, `tone(name)` the colour of a line, `lit` the red one. */
  show(names, { labels, tone, lit }) {
    const { fixed, extra } = this.options;
    const old = new Set(this.names);
    const first = !this.names.length;
    this.names = names;
    this.chips.hidden = !names.length || (names.length === 1 && names[0] === fixed);
    this.chips.innerHTML = html`${names.map((name, i) => html`<li data-repo="${name}"${!first && !old.has(name) && html` class="fresh"`}>${this.options.light
      ? html`<button type="button" data-light="${name}" title="${name}" aria-pressed="false"${tone && html` style="--tone:${tone(name)}"`}><i aria-hidden="true"></i>${labels[i]}</button>`
      : html`<span title="${name}"${tone && html` style="--tone:${tone(name)}"`}>${tone && html`<i aria-hidden="true"></i>`}${labels[i]}</span>`}${name !== fixed && html`<button type="button" class="drop" data-drop="${name}" aria-label="Take ${name} off"><svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M2 2l6 6M8 2l-6 6"/></svg></button>`}</li>`)}`;
    this.light(lit);
    const full = names.length >= MOST;
    this.button.disabled = full;
    this.button.lastElementChild.innerHTML = full ? 'Five is the most' : names.length === 1 ? 'Compare<span> with another</span>' : names.length ? 'Add another' : 'Add a repository';
    if (full && !this.box.hidden) this.close();
    this.undo.hidden = !this.before;
    this.extra.innerHTML = extra?.(names) || '';
  }

  light(name) {
    for (const li of this.chips.children) {
      li.classList.toggle('lit', li.dataset.repo === name);
      li.querySelector('[data-light]')?.setAttribute('aria-pressed', li.dataset.repo === name);
    }
  }

  open() {
    this.button.hidden = true;
    this.button.setAttribute('aria-expanded', 'true');
    this.box.hidden = false;
    this.input.value = '';
    this.oops.textContent = '';
    this.input.focus({ preventScroll: true });
    this.look();
  }

  close(back = true) {
    if (this.box.hidden) return;
    this.asked++;
    this.box.hidden = true;
    this.button.hidden = false;
    this.button.setAttribute('aria-expanded', 'false');
    if (back) (this.button.disabled ? this.chips.querySelector('[data-light]') : this.button)?.focus({ preventScroll: true });
  }

  drop(name) {
    const before = this.names;
    const i = before.indexOf(name);
    this.ask(before.filter((other) => other !== name), `Put ${name.split('/')[1]} back`).then(() => {
      if (!this.host.isConnected) return;
      const rest = this.chips.querySelectorAll('.drop');
      (rest[Math.min(i, rest.length - 1)] ?? this.button).focus({ preventScroll: true });
    });
  }

  /** Asks for other names. With `undo`, a way back stays until the next change. */
  async ask(names, undo) {
    this.before = undo ? this.names : null;
    this.undo.textContent = undo ?? '';
    const wrong = await this.options.change(names, (words) => { this.oops.textContent = words; });
    this.oops.textContent = wrong ?? '';
    return wrong;
  }

  async add(repos) {
    const fresh = repos.filter((repo) => !this.names.some((other) => same(other, repo)));
    if (!fresh.length) { this.oops.textContent = 'It is already here.'; return; }
    if (this.names.length + fresh.length > MOST) { this.oops.textContent = 'Five is the most that stays readable. Take one off first.'; return; }
    if (await this.ask([...this.names, ...fresh])) return;
    this.input.value = '';
    if (!this.box.hidden) this.look();
  }

  /** What stands in the field, when Enter is pressed. */
  async enter() {
    const text = this.input.value.trim();
    const item = this.items[this.active];
    if (item && !/\s/.test(text)) { this.add([item.repo]); return; }
    const names = text && await readNames(text);
    if (names?.length) this.add(names); else this.oops.textContent = 'Type it as owner/name, for example oven-sh/bun.';
  }

  /** What fits the field; for an empty one, what goes with the names already here. */
  async look() {
    const ticket = ++this.asked;
    const text = this.input.value.trim();
    const free = (item) => !this.names.some((other) => same(other, item.repo));
    let items = [];
    try { items = text ? (await api(`find?q=${encodeURIComponent(text)}`)).items.filter(free) : await this.akin(free); } catch { /* a typed name still works */ }
    if (ticket !== this.asked) return;
    const typed = parseRepo(text);
    if (typed && free({ repo: typed }) && !items.some((item) => same(item.repo, typed))) items = [...items.slice(0, 5), { repo: typed, description: 'read it from GitHub' }];
    this.items = items.slice(0, 6);
    this.list.innerHTML = html`${this.items.map((item, i) => { const [owner, short] = item.repo.split('/'); return html`<li role="option" id="lineup-${i}"><span class="what"><b>${short}</b> ${item.description || owner}</span><span>${item.stars != null && number(item.stars)}</span></li>`; })}`;
    this.sets.hidden = Boolean(text);
    this.mark(text && this.items.length ? 0 : -1);
  }

  /** Those from the same set, then the biggest in the same language. */
  async akin(free) {
    const { items } = await api('top?by=stars');
    const mates = this.options.sets.filter(([, set]) => set.some((name) => !free({ repo: name }))).flatMap(([, set]) => set).filter((repo) => free({ repo }));
    const known = await Promise.all(mates.slice(0, 6).map(async (repo) => (await api(`find?q=${repo}`)).items.find((item) => same(item.repo, repo)) ?? { repo }));
    const tongues = new Set(this.options.tongues?.() ?? []);
    const alike = items.filter((item) => free(item) && !known.some((other) => same(other.repo, item.repo)));
    return [...known, ...alike.filter((item) => tongues.has(item.language)), ...alike.filter((item) => !tongues.has(item.language))];
  }

  mark(i) {
    this.active = i;
    [...this.list.children].forEach((li, n) => li.setAttribute('aria-selected', n === i));
    if (i >= 0) this.input.setAttribute('aria-activedescendant', `lineup-${i}`); else this.input.removeAttribute('aria-activedescendant');
  }

  key(e) {
    if (e.isComposing) return;
    const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (way && this.items.length) {
      e.preventDefault();
      this.mark(this.active < 0 ? (way > 0 ? 0 : this.items.length - 1) : (this.active + way + this.items.length) % this.items.length);
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); }
    if (e.key === 'Enter') { e.preventDefault(); this.enter(); }
  }
}
