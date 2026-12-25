// The first places of a ranking as a curtain of blood: the longer a strand, the bigger its number. When the numbers change,
// strands run down, are drawn up, and change places. `liquid/src/springs.blood` moves them.
import { html, number, compact } from './util.js';
import { rgb } from './wet.js';
import { Slab } from './slab.js';

const [STRAND, LINKS] = [11, 13]; // as in `springs.blood`
const GUTTER = 34; // on the right, for the numbers of the scale
const ROOM = 88; // below the longest strand, for its name
const OLD = [0.2, 0.02, 0.05]; // the color of blood that has dried
const mix = (a, b, part) => a.map((v, i) => v * part + b[i] * (1 - part));

export class Curtain {
  constructor(host) {
    this.host = host;
    host.classList.add('curtain');
    host.innerHTML = '<div class="levels" aria-hidden="true"></div><ol></ol>';
    [this.levels, this.list] = host.children;
    this.rows = new Map();
    this.free = [];
    this.slab = new Slab(host, { heat: 0.75, clear: (x) => this.clear(x), move: (dt) => this.move(dt), more: (put) => this.draw(put), near: (x, y) => this.near(x, y), onwet: (drip) => this.wet(drip) });
    this.seen = new ResizeObserver(() => { if (host.clientWidth !== this.width || host.clientHeight !== this.height) this.lay(true); });
    this.seen.observe(host);
  }

  /** How many strands there is room for. */
  static most(width) { return width < 340 ? 4 : width < 520 ? 5 : width < 900 ? 8 : 10; }

  /** `items`: [{ repo, value, note }], the biggest first. */
  set(items) {
    this.items = items;
    this.lay();
  }

  lay(now = false) {
    const { host, items } = this;
    if (!items || !host.clientWidth) return;
    [this.width, this.height] = [host.clientWidth, host.clientHeight];
    const most = Curtain.most(this.width);
    const shown = items.slice(0, most);
    const column = this.column = (this.width - 24 - GUTTER) / most;
    const [lead, down] = [shown[0]?.value || 1, this.height - ROOM - 22];
    host.style.setProperty('--column', `${column}px`);
    const left = new Set(this.rows.keys());
    shown.forEach((item, rank) => {
      left.delete(item.repo);
      let row = this.rows.get(item.repo);
      if (!row) this.rows.set(item.repo, row = this.make(item, rank));
      const share = item.value / lead;
      if (row.rank != null && row.rank !== rank && this.taken && !now) this.passes(row, rank);
      Object.assign(row, { rank, goal: 12 + column * (rank + 0.5), want: Math.max(16, share * down), bead: Math.min(column * 0.13, 12) * (0.62 + 0.38 * share), lit: rank === 0 });
      row.li.classList.toggle('leads', rank === 0);
      row.li.style.order = rank;
      if (row.value !== item.value) { row.value = item.value; row.says.textContent = item.value < 100_000 ? number(item.value) : compact(item.value); row.a.title = `${item.repo}: ${number(item.value)}`; }
      const note = item.note ?? '';
      if (row.note.textContent !== note) row.note.textContent = note;
    });
    for (const repo of left) { // overtaken by too many: it is drawn up again
      const row = this.rows.get(repo);
      this.rows.delete(repo);
      row.li.classList.add('gone');
      row.li.inert = true;
      Object.assign(row, { want: 0, bead: 1, last: true, lit: false });
      if (!this.taken) row.li.remove(); else { this.leaving ??= []; this.leaving.push(row); }
    }
    this.scale(lead, down);
    for (const row of this.rows.values()) {
      if (now || row.x == null) { row.x = row.goal; if (row.slot != null) this.push(row, true); }
      if (!this.taken) { row.long = row.want; this.put(row); }
    }
    this.slab.stir();
  }

  make({ repo }, rank) {
    const li = document.createElement('li');
    const [owner, short] = repo.split('/');
    li.innerHTML = html`<i aria-hidden="true"></i><a href="/${repo}"><b>${short}</b><span></span><small></small></a>`;
    this.list.append(li);
    const a = li.lastElementChild;
    const row = { repo, owner, li, a, says: a.children[1], note: a.children[2], lean: 0, long: 0, chance: ((repo.length * 7 + repo.charCodeAt(0) + rank) % 17) / 17, heat: rank ? 0 : 1 };
    if (this.taken) this.seat(row);
    return row;
  }

  /** Round numbers across the curtain. */
  scale(lead, down) {
    const step = [1, 2, 5].flatMap((n) => Array.from({ length: 7 }, (_, i) => n * 10 ** i)).sort((a, b) => a - b).find((n) => lead / n <= 4.5) ?? lead;
    const levels = Array.from({ length: Math.floor(lead / step) }, (_, i) => (i + 1) * step);
    const had = new Map([...this.levels.children].map((el) => [+el.dataset.at, el]));
    for (const at of levels) {
      const el = had.get(at) ?? Object.assign(document.createElement('span'), { textContent: compact(at) });
      if (!had.delete(at)) { el.dataset.at = at; this.levels.append(el); }
      el.style.transform = `translateY(${((at / lead) * down).toFixed(1)}px)`;
    }
    for (const el of had.values()) el.remove();
  }

  /* Blood */

  wet(drip) {
    const most = this.seats = 32; // those that leave keep theirs until they are gone
    drip.memory.want('own', most * STRAND);
    drip.memory.want('drawn', most * LINKS * 6);
    this.view.fill(0);
    drip.memory.view('drawn').fill(0);
    this.host.classList.add('bled');
    this.taken = Array(most).fill(null);
    for (const row of this.rows.values()) { row.long = 0; this.seat(row); }
  }
  get view() { return this.slab.drip.memory.view('own', this.seats * STRAND); }

  seat(row) {
    const slot = this.taken.indexOf(null);
    if (slot < 0) { row.li.remove(); return; }
    this.taken[slot] = row;
    row.slot = slot;
    this.view.set([row.goal ?? this.width, row.goal ?? this.width, 0, 0, 0, 0, 2, 6, 0, 0, row.chance], slot * STRAND);
    row.fresh = true;
  }

  /** Tells the program where a strand should be. */
  push(row, now = false) {
    const [view, at] = [this.view, row.slot * STRAND];
    if (row.fresh || now) { view[at] = row.goal; row.fresh = false; }
    view[at + 1] = row.goal;
    view[at + 4] = row.want;
    view[at + 7] = row.bead;
  }

  move(dt) {
    let busy = this.slab.run('liquid_curtain', dt, { count: this.seats, size: STRAND, strokes: LINKS });
    const { view } = this;
    for (const row of this.taken) {
      if (!row) continue;
      this.push(row);
      const at = row.slot * STRAND;
      [row.x, row.long, row.lean] = [view[at], view[at + 3], view[at + 8]];
      const goal = row.lit || row.li.matches(':hover, :focus-within') ? 1 : 0;
      row.heat += (goal - row.heat) * Math.min(1, dt * 5);
      if (Math.abs(goal - row.heat) > 0.01) busy = true;
      if (row.last && row.long < 3) { this.taken[row.slot] = null; view.fill(0, at, at + STRAND); row.li.remove(); this.leaving = this.leaving.filter((other) => other !== row); } else this.put(row);
    }
    return busy;
  }

  /** Which strand a hand can take hold of there. */
  near(x, y) {
    for (const row of this.taken ?? []) {
      if (!row || row.last || y < 4 || y > row.long + row.bead + 4) continue;
      const deep = y / (row.long + 1);
      if (Math.abs(x - row.x - row.lean * deep * deep) < Math.max(9, row.bead)) return row.slot;
    }
    return null;
  }

  /** The name hangs below the tip. */
  put(row) {
    row.li.style.transform = `translate(${(row.x + row.lean * 0.9 - this.column / 2).toFixed(2)}px, ${(row.long + row.bead + 9).toFixed(2)}px)`;
    if (!this.slab.drip) row.li.style.setProperty('--long', `${row.long.toFixed(1)}px`);
  }

  draw(put) {
    if (!this.taken) return;
    const drawn = this.slab.drip.memory.view('drawn', this.seats * LINKS * 6);
    const { red } = this.slab.tones;
    const [hot, dim] = [rgb(red), mix(rgb(red), OLD, 0.5)];
    for (const row of this.taken) {
      if (!row || row.long < 1) continue;
      const tint = mix(hot, dim, row.heat);
      for (let i = row.slot * LINKS; i < (row.slot + 1) * LINKS; i++) put(drawn.subarray(i * 6, i * 6 + 6), tint);
    }
  }

  /** One passed another: both let a drop go. */
  passes(row, rank) {
    if (rank > row.rank || row.long < 20) return;
    this.slab.drip.drop(row.x, row.long + row.bead, 0, 60, Math.max(3, row.bead * 0.5));
    this.slab.drip.shake(0, 0.35);
  }

  /** Drips of the edge hang only between the strands. */
  clear(x) { const { column } = this; const off = Math.abs(((x - 12) % column) - column / 2); return off > column * 0.27 || x > this.width - GUTTER ? 46 : 0; }

  destroy() { this.seen.disconnect(); this.slab.destroy(); }
}
