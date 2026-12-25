// A page of blocks that fits on one screen. One of them is big and shows everything it has, the others show their answer.
// A click makes a block the big one, dragging gives it another place, and the browser remembers the places.
import { reducedMotion } from './util.js';
import { colors } from './explorer.js';
import { Drip, GROUND } from './drip.js';
import { Veins } from './veins.js';
import { rgb } from './wet.js';

const GAP = 14;
const LIFT = 6; // pixels to move before a press is a drag
const HOLD = 320; // milliseconds a finger rests before it lifts a block
const AWAKE = 40; // seconds blood goes on while nobody touches the page
const SKY = 34; // how far above the blocks the vessels reach
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/** What pulls a block to its place: quick, and a little too far. In the hand it follows at once. */
const PULL = { stiff: 210, calm: 23 };
const FALL = { stiff: 95, calm: 4 }; // it lands hard, and springs back a little
const SINK = { stiff: 26, calm: 0 };
const HELD = { stiff: 900, calm: 46 };

export class Blocks {
  /**
   * `host` holds the blocks, each with a `.small` and a `.large` pane. The first is the main one. `heat` is how much they
   * bleed, 0..1, and `dry` how far the blood has dried. `onopen(name)` hears which one is big. With `falls` they come down from above, one after another.
   * `pulse` is how often the heart under them beats in a minute; with 0 it beats when `beat` is called.
   * `kept` is the name of their places in the browser's storage.
   */
  constructor(host, { heat = 0.5, open, onopen, onorder, falls = false, kept, dry = 0, pulse = 0 }) {
    Object.assign(this, { host, heat, dry, pulse, onopen, onorder, kept, hand: { x: 0, y: 0, u: 0, v: 0, on: false }, drag: null, awake: AWAKE });
    this.all = [...host.querySelectorAll(':scope > .block')].map((el, i) => ({ el, i, name: el.dataset.block, now: null, goal: null, speed: { x: 0, y: 0, w: 0, h: 0 }, settled: false }));
    [this.main] = this.all;
    this.usual = this.all.slice(1).map((block) => block.name);
    this.homes = this.remembered();
    this.open = this.all.some(({ name }) => name === open) ? open : this.main.name;
    this.listen();
    this.fit = () => { this.lay(true); this.wake(); };
    this.seen = new ResizeObserver(() => { if (host.clientWidth !== this.wide || innerHeight !== this.high) this.fit(); });
    this.seen.observe(host);
    addEventListener('resize', this.fit);
    this.recolor = () => { this.red = null; this.vein = null; this.vessels = null; this.wake(); };
    document.addEventListener('themechange', this.recolor);
    this.watch = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; if (this.visible) this.wake(); });
    this.watch.observe(host);
    this.visible = true;
    this.lay(true);
    this.show();
    if (falls && !reducedMotion()) this.fall();
    host.classList.add('laid');
    if (!reducedMotion()) Veins.behind(host).then((veins) => { if (!veins) return; if (this.gone) { veins.destroy(); return; } this.veins = veins; host.classList.add('veined'); this.sprout(); this.wake(); }).catch((error) => console.warn(error));
    if (!reducedMotion()) Drip.over(host, this.all.length).then((drip) => { if (!drip) return; if (this.gone) { drip.destroy(); return; } this.drip = drip; host.classList.add('bled'); this.stretch(); this.start(); }).catch((error) => console.warn(error)); // the blocks are whole without it
  }

  /** They fall in, the lower ones first. */
  fall() {
    const order = [...this.all].sort((a, b) => b.goal.y - a.goal.y || a.goal.x - b.goal.x);
    order.forEach((block, i) => { block.now.y = -block.goal.h - 160 - this.host.getBoundingClientRect().top; block.coming = true; block.settled = false; block.still = false; block.late = 0.05 + i * 0.075; this.put(block); });
    this.wake();
  }
  /** They fall out of the page. Resolves when they are gone. */
  leaveAll() {
    if (reducedMotion()) return Promise.resolve();
    const order = [...this.all].sort((a, b) => b.goal.y - a.goal.y || a.goal.x - b.goal.x);
    order.forEach((block, i) => { this.leave(block); block.late = i * 0.035; block.sinks = true; block.goal = { ...block.goal, y: innerHeight + 200 }; });
    this.wake();
    return new Promise((done) => { setTimeout(done, 560); });
  }

  named(name) { return this.all.find((block) => block.name === name); }

  remembered() {
    let kept = [];
    try { kept = JSON.parse(localStorage.getItem(this.kept)) ?? []; } catch { /* storage may be off */ }
    const known = Array.isArray(kept) ? kept.filter((name, i) => this.usual.includes(name) && kept.indexOf(name) === i) : [];
    return [...known, ...this.usual.filter((name) => !known.includes(name))];
  }
  remember() {
    const usual = this.moved ? JSON.stringify(this.homes) : null;
    try { if (usual) localStorage.setItem(this.kept, usual); else localStorage.removeItem(this.kept); } catch { /* storage may be off */ }
    this.onorder?.(this.moved);
  }
  get moved() { return this.homes.some((name, i) => name !== this.usual[i]); }

  /* Places */

  /** The rooms on the page: the big one, then the small ones. */
  rooms() {
    const { host } = this;
    const wide = this.wide = host.clientWidth;
    this.high = innerHeight;
    const top = host.getBoundingClientRect().top + scrollY;
    if (wide >= 940) {
      const tall = this.tall = clamp(innerHeight - top - GROUND - 10, 560, 940);
      const row = Math.round(clamp(tall * 0.245, 138, 200));
      const column = (wide - GAP * 3) / 4;
      const side = (tall - row - GAP * 2) / 2;
      const last = column * 3 + GAP * 3;
      return [{ x: 0, y: 0, w: column * 3 + GAP * 2, h: tall - row - GAP }, { x: last, y: 0, w: column, h: side }, { x: last, y: side + GAP, w: column, h: side },
        ...[0, 1, 2, 3].map((i) => ({ x: i * (column + GAP), y: tall - row, w: column, h: row }))];
    }
    const across = wide >= 620 ? 3 : 2;
    const gap = wide >= 620 ? GAP : 10;
    const big = (wide >= 620 ? 500 : 474) + (this.more ?? 0);
    const [w, h] = [(wide - gap * (across - 1)) / across, across > 2 ? 152 : 172];
    const small = this.usual.map((_, i) => ({ x: (i % across) * (w + gap), y: big + gap + Math.floor(i / across) * (h + gap), w, h }));
    this.tall = small.at(-1).y + h;
    return [{ x: 0, y: 0, w: wide, h: big }, ...small];
  }

  /** On a phone the big block grows by what its chart lacks, as a list of names stands below it there. */
  grow(stage, board) {
    if (this.wide >= 940 || !stage) return;
    const more = clamp((this.more ?? 0) + board.scrollHeight - board.clientHeight + 210 - stage.clientHeight, 0, 420);
    if (Math.abs(more - (this.more ?? 0)) > 3) { this.more = more; this.fit(); }
  }

  /** Works out where every block belongs; with `now` they are there at once. */
  lay(now) {
    const rooms = this.places = this.rooms();
    const { host } = this;
    host.style.height = `${this.tall}px`;
    const [big, small] = rooms;
    for (const [name, value] of Object.entries({ '--big-w': big.w, '--big-h': big.h, '--small-w': small.w })) host.style.setProperty(name, `${value}px`);
    for (const block of this.all) {
      const room = block.name === this.open ? big : rooms[1 + this.homes.indexOf(block === this.main ? this.open : block.name)];
      block.el.style.setProperty('--small-h', `${(room === big ? small : room).h}px`);
      if (block.goal && !now && ['x', 'y', 'w', 'h'].some((key) => Math.abs(block.goal[key] - room[key]) > 1)) this.leave(block);
      block.goal = { ...room };
      if (now || !block.now || reducedMotion()) { block.now = { ...room }; block.speed = { x: 0, y: 0, w: 0, h: 0 }; }
      this.put(block);
    }
    this.stretch();
  }
  /** The canvas and the ground below go with the blocks. */
  stretch() { this.drip?.size(this.wide, this.tall); this.drip?.ground(this.wide, this.tall + GROUND); this.sprout(); }

  /** Lets the vessels grow behind the blocks, from one side of the window to the other: thick ones to every block, and the hotter
   *  the repository, the more fine ones between them. */
  sprout() {
    const { veins, places } = this;
    if (!veins) return;
    const width = document.documentElement.clientWidth;
    const left = -Math.round(this.host.getBoundingClientRect().left);
    const height = this.tall + SKY + GROUND + 10;
    const grown = [width, height, this.heat].join();
    if (veins.of === grown) return;
    veins.of = grown;
    const middle = ({ x, y, w, h }) => [x + w / 2, y + h / 2];
    const [big, ...small] = places;
    const [x, y] = middle(big);
    veins.grow({
      left, top: -SKY, width, height, heart: [x, y + big.h * 0.12],
      ends: [...small.map((room) => [...middle(room), 60]), [left + 30, this.tall * 0.3, 40], [left + width - 30, this.tall * 0.7, 40]],
      many: Math.round(clamp((width * height) / 2600, 120, 620) * (0.45 + this.heat * 0.55)), seed: [...location.pathname].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 65521, 7),
    });
  }
  beat(force) { this.veins?.beat(force); this.wake(); }

  put(block) {
    const { el, now } = block;
    el.style.transform = `translate(${now.x.toFixed(2)}px, ${now.y.toFixed(2)}px)`;
    el.style.width = `${now.w.toFixed(2)}px`;
    el.style.height = `${now.h.toFixed(2)}px`;
  }

  /** Marks which block is big, and what in each can be reached. */
  show() {
    for (const { el, name } of this.all) {
      const open = name === this.open;
      el.classList.toggle('open', open);
      el.querySelector('.small').inert = open;
      el.querySelector('.large').inert = !open;
    }
  }

  /** Makes a block the big one. Its place goes to the main block, which every other one stands in for. */
  choose(name, { focus = false } = {}) {
    if (name === this.open || !this.named(name)) return;
    const will = this.named(name);
    for (const block of this.all) block.el.classList.remove('over');
    this.above = will;
    will.el.classList.add('over');
    this.open = name;
    this.show();
    this.lay();
    this.wake();
    this.onopen?.(name);
    // On a phone the big place is above the small ones: go and look.
    const { top } = this.host.getBoundingClientRect();
    if (top < -20) scrollBy({ top: top - 14, behavior: reducedMotion() ? 'auto' : 'smooth' });
    if (focus) will.el.querySelector('.large').focus({ preventScroll: true });
  }

  /** Before a block changes its shape: what hangs on it falls. */
  leave(block) { block.settled = false; this.drip?.loosen(block.i, true); }

  reset() { this.homes = [...this.usual]; this.remember(); this.lay(); this.wake(); }

  swap(name, other) {
    const [a, b] = [this.homes.indexOf(name), this.homes.indexOf(other)];
    if (a < 0 || b < 0 || a === b) return;
    [this.homes[a], this.homes[b]] = [other, name];
    this.lay();
  }

  /* Blood */

  /** How many pixels below the upper edge of a block are free at a place: blood runs around words and pictures. */
  clear({ el }) {
    const pane = el.querySelector(el.classList.contains('open') ? '.large' : '.small');
    const from = el.getBoundingClientRect();
    const boxes = [];
    const words = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (words.nextNode()) if (words.currentNode.data.trim()) { range.selectNodeContents(words.currentNode); boxes.push(...range.getClientRects()); }
    for (const thing of pane.querySelectorAll('svg, canvas, .bars, .tube, .mix, .chips li, .add, .find, .stage, .slip, .calendar, .choose')) boxes.push(thing.getBoundingClientRect());
    const near = boxes.filter((box) => box.width && box.top - from.top < 80).map((box) => [box.left - from.left - 12, box.right - from.left + 12, box.top - from.top]);
    return (x) => Math.min(from.height, ...near.filter(([left, right]) => x > left && x < right).map(([, , top]) => top));
  }

  /** The first blood: it runs over the upper blocks, and falls from there to the others. */
  start() {
    const { drip } = this;
    this.awake = AWAKE;
    drip.dry = this.dry;
    drip.spill(this.thick * 1.1);
    for (const block of this.all) {
      drip.place(block.i, block.now);
      if (block.coming) continue; // it bleeds when it is there
      const lower = block.now.y > 40;
      drip.pour(block.i, this.thick * (lower ? 0.45 : 1), { from: block.now.x > this.wide / 2 ? 0.85 : 0.15, wait: 0.15 + (block.now.y / this.tall) * 0.9, time: 0.75 });
      block.settled = true;
      setTimeout(() => this.hangers(block), 420 + (block.now.y / this.tall) * 900);
    }
    this.wake();
  }

  /** How thick it lies. What has dried is still there, though nothing new comes. */
  get thick() { return Math.max(this.heat, this.dry * 0.75); }

  hangers(block) {
    if (this.gone || !this.drip || !block.settled) return;
    this.drip.loosen(block.i); // or two sets of them would hang there
    this.drip.hang(block.i, this.thick, block.goal.w, block.goal.h, this.clear(block));
    this.wake();
  }

  /** What stands in a block has changed: its drips fall, and new ones keep clear of what is there now. */
  freshen(name, wait = 380) {
    const block = this.named(name);
    this.drip?.loosen(block.i);
    clearTimeout(block.fresh);
    block.fresh = setTimeout(() => this.hangers(block), wait);
    this.wake();
  }

  /** A block fell onto its place: what is on it splashes, and the ones around it shake. */
  land(block) {
    block.speed.y *= 0.32;
    const { drip } = this;
    if (!drip) return;
    drip.pour(block.i, this.heat, { from: 0.5, time: 0.35 });
    drip.shake(block.i, 1.4);
    drip.quake(34);
    for (let i = 0; i < 9; i++) drip.drop(block.goal.x + Math.random() * block.goal.w, block.goal.y - 6, (Math.random() - 0.5) * 320, -160 - Math.random() * 260, 1.4 + Math.random() * 2.6);
    for (const other of this.all) if (other !== block && !other.coming) drip.shake(other.i, 0.3);
  }
  /** A block has come to its place. */
  arrive(block) {
    block.settled = true;
    block.el.classList.remove('over');
    if (this.above === block) this.above = null;
    const { drip } = this;
    if (!drip) return;
    drip.shake(block.i, 0.7);
    drip.quake(8);
    if (drip.wet(block.i) < this.thick * 2.2) drip.pour(block.i, this.thick * 0.8, { from: 0.5, time: 0.5 });
    setTimeout(() => this.hangers(block), 260);
  }

  /** The tubes that are drawn as glass on the page, with the blood in them. */
  tubes(dt) {
    const { drip } = this;
    if (!drip) return false;
    this.vessels ??= [...this.host.querySelectorAll('[data-full]')].map((el) => ({ el, block: this.all.find((block) => block.el.contains(el)), share: 0, rate: 0, tint: this.shade(el) }));
    let busy = false;
    drip.tubes = this.vessels.filter(({ el }) => el.isConnected).map((tube) => {
      const { el, block } = tube;
      const [a, b] = [el.getBoundingClientRect(), block.el.getBoundingClientRect()];
      const pane = el.closest('.inner')?.getBoundingClientRect();
      const under = this.above && this.above !== block && this.above.now;
      const [cx, cy] = [block.now.x + a.left - b.left, block.now.y + a.top - b.top];
      // One that is scrolled half away or lies under another block keeps its flat picture.
      const whole = (!pane || (a.top > pane.top - 2 && a.bottom < pane.bottom)) && !(under && cx + a.width > under.x && cx < under.x + under.w && cy + a.height > under.y && cy < under.y + under.h);
      el.classList.toggle('full', whole);
      const here = whole && Boolean(el.closest('.small')) !== block.el.classList.contains('open');
      const goal = +el.dataset.full + clamp(-block.speed.x * 0.00012, -0.06, 0.06);
      tube.rate += ((goal - tube.share) * 90 - tube.rate * 9) * dt;
      tube.share = clamp(tube.share + tube.rate * dt, 0, 1);
      tube.show = clamp((tube.show ?? 0) + (here ? dt * 4 : -dt * 9), 0, 1);
      if (Math.abs(tube.rate) > 0.002 || Math.abs(goal - tube.share) > 0.002 || (tube.show > 0 && tube.show < 1)) busy = true;
      const glass = Math.min(2.5, a.height * 0.13);
      const r = a.height / 2 - glass;
      return { x: cx + glass, y: cy + a.height / 2, w: a.width - glass * 2, r: Math.max(1, r - 0.5), share: tube.share, show: tube.show, tint: tube.tint };
    });
    return busy;
  }

  /** The color of what is in a tube: its own, or none where it is red. */
  shade(el) { const tone = getComputedStyle(el).getPropertyValue('--tone').trim(); return /^#[\da-f]{6}$/i.test(tone) ? rgb(tone) : undefined; }

  /** Something in the blocks was written anew. */
  renew() { this.vessels = null; this.wake(); }

  /** A drop falls through a block, past what is written there. */
  shed(name) {
    const block = this.named(name);
    if (!this.drip || !this.frame || !block.settled || block.name === this.open) return;
    const clear = this.clear(block);
    const free = Array.from({ length: 14 }, (_, i) => ((i + 1) / 16) * block.now.w).filter((x) => clear(x) > 60);
    if (free.length) this.drip.drop(block.now.x + free[Math.floor(Math.random() * free.length)], block.now.y + 4, 0, 30, 3.4);
  }

  /* Moving */

  wake() { this.awake = Math.max(this.awake, 6); if (!this.frame && !this.gone && this.visible) { this.last = 0; this.frame = requestAnimationFrame((time) => this.tick(time)); } }

  tick(time) {
    this.frame = 0;
    if (this.gone || !this.visible) return;
    const gap = this.last ? (time - this.last) / 1000 : 0.016;
    const dt = clamp(gap, 0.001, 0.05);
    this.last = time;
    let busy = false;
    for (const block of this.all) if (this.pull(block, dt)) busy = true;
    const { drip, hand } = this;
    if (drip) {
      for (const block of this.all) drip.place(block.i, { ...block.now, u: block.speed.x, v: block.speed.y });
      if (this.tubes(dt)) busy = true;
      drip.above = this.above?.i;
      drip.dry += (this.dry - drip.dry) * Math.min(1, dt * 2.5);
      if (Math.abs(this.dry - drip.dry) > 0.01) busy = true;
      this.awake -= Math.min(gap, 0.5);
      // A machine that can't keep up gets a coarser picture, and in the end blood that soon stands still.
      this.slow = gap > 0.034 ? (this.slow ?? 0) + 1 : Math.max(0, (this.slow ?? 0) - 0.5);
      if (this.slow > 40) { this.slow = 0; if (drip.most > 1) { drip.most = 1; drip.size(this.wide, this.tall); } else this.tired = true; }
      if (this.tired) this.awake = Math.min(this.awake, 6);
      this.seep(dt);
      const flows = drip.step(dt, hand);
      if (flows && (this.awake > -4 || (drip.raining && this.awake > -12))) busy = true; // then it stands still, but no drop does so in the air
      drip.draw(this.red ??= colors(this.host).red);
      if (this.circulate(dt)) busy = true;
      const calm = Math.exp(-dt * 12);
      hand.u *= calm;
      hand.v *= calm;
      if (this.awake > 0 && this.heat > 0.05) busy = true;
    }
    if (busy) this.frame = requestAnimationFrame((next) => this.tick(next)); else this.last = 0;
  }

  /** The heart under the blocks goes on. */
  circulate(dt) {
    const { veins } = this;
    if (!veins) return false;
    if (this.pulse && this.awake > 0) {
      this.due = (this.due ?? 0.8) - dt;
      if (this.due <= 0) { this.due = 60 / this.pulse; veins.beat(); }
    }
    const moves = veins.step(dt);
    this.vein ??= ['--vein', '--red'].map((name) => rgb(getComputedStyle(this.host).getPropertyValue(name).trim()));
    veins.draw(...this.vein);
    return moves;
  }

  /** Now and then a little more comes, the more often the hotter the repository. */
  seep(dt) {
    if (this.awake <= 0 || document.hidden) return;
    this.owed = (this.owed ?? 2.5) - dt * (0.3 + this.heat);
    if (this.owed > 0) return;
    this.owed = 1.6 + Math.random() * 2.6;
    const block = this.all[Math.floor(Math.random() * this.all.length)];
    if (block.settled) this.drip.pour(block.i, 0.22 + this.heat * 0.25, { from: Math.random(), time: 0.9 });
    // From the lowest ones a drop falls to the ground.
    const lowest = this.all.filter(({ settled, goal }) => settled && goal.y + goal.h > this.tall - 4);
    const over = lowest[Math.floor(Math.random() * lowest.length)];
    if (over && Math.random() < 0.3 + this.heat * 0.4) this.drip.fall(over.i);
  }

  pull(block, dt) {
    const { now, goal, speed } = block;
    if (block.late > 0) { block.late -= dt; return true; }
    const held = this.drag?.block === block && this.drag.on;
    let far = 0;
    for (let left = dt; left > 0.0005; left -= 0.008) {
      const step = Math.min(left, 0.008);
      for (const key of ['x', 'y', 'w', 'h']) {
        const { stiff, calm } = held ? HELD : block.coming ? FALL : block.sinks ? SINK : PULL;
        speed[key] += ((goal[key] - now[key]) * stiff - speed[key] * calm) * step;
        now[key] += speed[key] * step;
      }
    }
    if (block.coming && now.y >= goal.y) { block.coming = false; this.land(block); }
    if (block.sinks) { this.put(block); return true; }
    for (const key of ['x', 'y', 'w', 'h']) far = Math.max(far, Math.abs(goal[key] - now[key]), Math.abs(speed[key]) * 0.05);
    if (far < 0.15) { Object.assign(now, goal); Object.assign(speed, { x: 0, y: 0, w: 0, h: 0 }); }
    if (far < 0.15 && block.still) return false;
    block.still = far < 0.15;
    this.put(block);
    if (!block.settled && !held && far < 3) this.arrive(block);
    return true;
  }

  /* The hand */

  listen() {
    const { host, hand } = this;
    const at = (e) => { const r = host.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const own = this.owns = new AbortController();
    const on = (target, type, act, more = {}) => target.addEventListener(type, act, { signal: own.signal, ...more });
    on(host, 'pointermove', (e) => {
      const [x, y] = at(e);
      const dt = Math.max(4, e.timeStamp - (hand.time ?? 0)) / 1000;
      if (hand.on && dt < 0.12) { hand.u += (clamp((x - hand.x) / dt, -1600, 1600) - hand.u) * 0.5; hand.v += (clamp((y - hand.y) / dt, -1600, 1600) - hand.v) * 0.5; }
      Object.assign(hand, { x, y, time: e.timeStamp, on: true });
      this.awake = AWAKE;
      this.wake();
      if (e.pointerType === 'mouse' && !this.drag && !this.pulls) host.classList.toggle('sticky', Boolean(this.drip && this.may(e.target) && this.drip.near(x, y)));
    });
    on(host, 'scroll', () => { this.awake = AWAKE; this.wake(); }, { capture: true, passive: true });
    on(host, 'pointerleave', () => { hand.on = false; });
    on(host, 'pointerdown', (e) => {
      if (e.button || this.drag) return;
      const block = this.all.find(({ el }) => el.contains(e.target));
      if (!block) return;
      const [x, y] = at(e);
      const hold = this.drip && this.may(e.target) && this.drip.near(x, y);
      if (hold) { this.pulls = { hold, x, y, id: e.pointerId, on: false }; return; }
      if (block.name === this.open) { if (e.target.closest('.grip')) this.drip?.shake(block.i, 0.5, Drip.part(x - block.now.x, block.now.w)); return; }
      const drag = this.drag = { block, x, y, id: e.pointerId, on: false, touch: e.pointerType !== 'mouse' };
      block.el.classList.add('pressed');
      this.drip?.shake(block.i, 0.55, Drip.part(x - block.now.x, block.now.w));
      if (drag.touch) drag.timer = setTimeout(() => this.lift(), HOLD);
      this.wake();
    });
    on(document, 'pointermove', (e) => {
      const { drag, pulls } = this;
      if (pulls?.id === e.pointerId) {
        const [x, y] = at(e);
        if (!pulls.on && Math.hypot(x - pulls.x, y - pulls.y) < 3) return;
        if (!pulls.on) { pulls.on = true; host.classList.add('pulling'); this.drip?.pull(pulls.hold, x, y); }
        this.drip?.tug(x, y);
        this.awake = AWAKE;
        this.wake();
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const [x, y] = at(e);
      if (!drag.on) {
        if (Math.hypot(x - drag.x, y - drag.y) < LIFT) return;
        if (drag.touch) { this.drop(false); return; } // the finger scrolls
        this.lift();
      }
      this.carry(x, y);
    });
    const free = (e, done) => {
      if (this.pulls?.id !== e.pointerId) return;
      if (this.pulls.on && done) { this.dragged = true; setTimeout(() => { this.dragged = false; }, 60); }
      this.pulls = null;
      host.classList.remove('pulling');
      this.drip?.letGo();
      this.wake();
    };
    on(document, 'pointerup', (e) => free(e, true));
    on(document, 'pointercancel', (e) => free(e, false));
    on(document, 'pointerup', (e) => { if (this.drag?.id === e.pointerId) this.drop(true); });
    on(document, 'pointercancel', (e) => { if (this.drag?.id === e.pointerId) this.drop(false); });
    // A lifted block goes with the finger, not the page.
    on(host, 'touchmove', (e) => { if (this.drag?.on) e.preventDefault(); }, { passive: false });
    on(host, 'contextmenu', (e) => { if (this.drag?.touch) e.preventDefault(); });
    on(host, 'click', (e) => {
      if (this.dragged) { this.dragged = false; e.preventDefault(); e.stopPropagation(); return; }
      const block = this.all.find(({ el }) => el.contains(e.target));
      if (e.target.closest('[data-back]')) this.choose(this.main.name, { focus: true });
      else if (block && block.name !== this.open) this.choose(block.name, { focus: e.detail === 0 });
    }, { capture: true });
    on(host, 'keydown', (e) => {
      const block = this.all.find(({ el }) => el.contains(e.target));
      const way = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (e.shiftKey && way && block && block.name !== this.open) {
        e.preventDefault();
        const i = this.homes.indexOf(block === this.main ? this.open : block.name);
        const next = this.homes[i + way];
        if (next) { this.swap(this.homes[i], next); this.remember(); this.wake(); }
      }
    });
    on(document, 'keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || this.open === this.main.name || document.querySelector('dialog[open]')) return;
      if (host.contains(e.target) || e.target === document.body) this.choose(this.main.name, { focus: true });
    });
  }

  /** Whether blood can be pulled there: buttons and links come first. */
  may(target) { return !target.closest?.('a, input, select, button:not(.cover)'); }

  lift() {
    const { drag } = this;
    if (!drag) return;
    clearTimeout(drag.timer);
    drag.on = true;
    const { block } = drag;
    block.settled = false;
    drag.from = { ...block.now };
    drag.homes = [...this.homes];
    this.above = block;
    block.el.classList.add('held');
    this.host.classList.add('dragging');
    navigator.vibrate?.(8);
    this.drip?.shake(block.i, 1);
    this.carry(drag.x, drag.y);
  }

  /** The block follows the hand, and makes room for itself where it is over another place. */
  carry(x, y) {
    const { block, from, x: sx, y: sy } = this.drag;
    const [w, h] = [from.w + 8, from.h + 8];
    block.goal = { x: from.x + x - sx - 4, y: from.y + y - sy - 4, w, h };
    const [cx, cy] = [block.goal.x + w / 2, block.goal.y + h / 2];
    const over = this.places.findIndex((room) => cx > room.x && cx < room.x + room.w && cy > room.y && cy < room.y + room.h);
    const key = block === this.main ? this.open : block.name;
    this.host.classList.toggle('over-big', over === 0);
    this.drag.big = over === 0;
    if (over > 0 && this.homes[over - 1] !== key) {
      // Only the one below it gives way: whatever it passed on the way there goes back to its place.
      const goal = block.goal;
      this.homes = [...this.drag.homes];
      this.swap(key, this.homes[over - 1]);
      this.lay();
      block.goal = goal;
    }
    this.wake();
  }

  drop(done) {
    const { drag } = this;
    this.drag = null;
    clearTimeout(drag.timer);
    drag.block.el.classList.remove('pressed', 'held');
    this.host.classList.remove('dragging', 'over-big');
    if (!drag.on) return;
    this.dragged = done;
    setTimeout(() => { this.dragged = false; }, 60);
    drag.block.el.classList.add('over');
    this.drip?.shake(drag.block.i, 1.1);
    this.remember();
    if (drag.big && done) this.choose(drag.block.name); else this.lay();
    this.wake();
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.owns.abort();
    this.seen.disconnect();
    this.watch.disconnect();
    removeEventListener('resize', this.fit);
    document.removeEventListener('themechange', this.recolor);
    this.drip?.destroy();
    this.veins?.destroy();
  }
}
