// One block with thick blood on it, for a page that shows a single picture. The blood runs over its upper edge as it does on
// the blocks, and the page adds its own to it: strands, beads or bars. All of it is one liquid, and melts together.
import { reducedMotion } from './util.js';
import { colors } from './explorer.js';
import { Drip } from './drip.js';

const AWAKE = 40; // seconds blood goes on while nobody touches the page
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export class Slab {
  /**
   * `heat` is how much it bleeds, 0..1. `clear(x)` says how many pixels below the edge are free there, 0 for no drips.
   * `move(dt, hand)` moves what the page adds and answers whether it still moves, `more(put)` draws it.
   * `near(x, y)` answers which of its things a hand can pull there, or null.
   * `onwet` is called once the blood is there; without WebGL, or where less motion is wanted, it never is.
   */
  constructor(host, { heat = 0.6, clear = () => 40, move = () => false, more = null, near = null, onwet = null }) {
    Object.assign(this, { host, heat, clear, move, more, near, hand: { x: 0, y: 0, u: 0, v: 0, on: false }, awake: AWAKE, visible: true });
    host.classList.add('slab');
    const own = this.owns = new AbortController();
    const on = (target, type, act) => target.addEventListener(type, act, { signal: own.signal });
    const { hand } = this;
    on(host, 'pointermove', (e) => {
      const box = host.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      const dt = Math.max(4, e.timeStamp - (hand.time ?? 0)) / 1000;
      if (hand.on && dt < 0.12) { hand.u += (clamp((x - hand.x) / dt, -1600, 1600) - hand.u) * 0.5; hand.v += (clamp((y - hand.y) / dt, -1600, 1600) - hand.v) * 0.5; }
      Object.assign(hand, { x, y, time: e.timeStamp, on: e.pointerType === 'mouse' });
      this.stir();
      if (e.pointerType === 'mouse' && !this.pulls) host.classList.toggle('sticky', Boolean(this.reach(e, x, y)));
    });
    on(host, 'pointerleave', () => { hand.on = false; this.wake(); });
    on(host, 'pointerdown', (e) => {
      const box = host.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      const hold = !e.button && this.reach(e, x, y);
      if (hold) this.pulls = { hold, x, y, id: e.pointerId, on: false }; else this.drip?.shake(0, 0.5, Drip.part(x, this.width));
      this.stir();
    });
    on(document, 'pointermove', (e) => {
      const { pulls } = this;
      if (pulls?.id !== e.pointerId) return;
      const box = host.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      if (!pulls.on && Math.hypot(x - pulls.x, y - pulls.y) < 3) return;
      if (!pulls.on) { pulls.on = true; host.classList.add('pulling'); if (pulls.hold.own == null) this.drip.pull(pulls.hold, x, y); }
      if (pulls.hold.own == null) this.drip.tug(x, y); else Object.assign(pulls, { x, y });
      this.stir();
    });
    for (const type of ['pointerup', 'pointercancel']) on(document, type, (e) => {
      if (this.pulls?.id !== e.pointerId) return;
      this.pulls = null;
      host.classList.remove('pulling');
      this.drip?.letGo();
      this.stir();
    });
    on(document, 'themechange', () => { this.colors = null; this.wake(); });
    if (reducedMotion()) return;
    this.watch = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.wake(); });
    this.watch.observe(host);
    this.seen = new ResizeObserver(() => { this.fit(); this.wake(); });
    Drip.over(host, 1).then((drip) => {
      if (!drip) return;
      if (this.gone) { drip.destroy(); return; }
      this.drip = drip;
      drip.more = (put) => this.more?.(put);
      this.fit();
      this.seen.observe(host);
      onwet?.(drip);
      drip.pour(0, this.heat, { from: 0.2, wait: 0.1, time: 0.8 });
      this.hangs = setTimeout(() => this.renew(), 600);
      this.wake();
    }).catch((error) => console.warn(error)); // the page has a flat picture of its own
  }

  /** What can be pulled there: something of the page's own, or the blood on the edge. */
  reach(e, x, y) {
    if (!this.drip || this.tired || e.target.closest?.('a, input, select, button')) return null;
    const own = this.near?.(x, y);
    return own != null ? { own } : this.drip.near(x, y);
  }

  get tones() { return (this.colors ??= colors(this.host)); }

  fit() {
    const { drip, host } = this;
    if (!drip || !host.clientWidth) return;
    const changed = this.width && this.width !== host.clientWidth;
    [this.width, this.height] = [host.clientWidth, host.clientHeight];
    drip.size(this.width, this.height);
    drip.place(0, { x: 0, y: 0, w: this.width, h: this.height });
    if (changed) { drip.loosen(0, true); clearTimeout(this.hangs); this.hangs = setTimeout(() => this.renew(), 300); }
  }

  /** New drips along the edge, where there is room for them now. */
  renew() { if (this.gone || !this.drip) return; this.drip.loosen(0); this.drip.hang(0, this.heat, this.width, this.height, this.clear); this.wake(); }

  stir() { this.awake = AWAKE; this.wake(); }
  wake() { this.awake = Math.max(this.awake, 6); if (this.drip && !this.frame && !this.gone && this.visible) { this.last = 0; this.frame = requestAnimationFrame((time) => this.tick(time)); } }

  tick(time) {
    this.frame = 0;
    const { drip, hand } = this;
    if (this.gone || !this.visible || drip.gone) return;
    const gap = this.last ? (time - this.last) / 1000 : 0.016;
    const dt = clamp(gap, 0.001, 0.05);
    this.last = time;
    this.awake -= Math.min(gap, 0.5);
    this.slow = gap > 0.034 ? (this.slow ?? 0) + 1 : Math.max(0, (this.slow ?? 0) - 0.5);
    if (this.slow > 40) { this.slow = 0; if (drip.most > 1) { drip.most = 1; drip.size(this.width, this.height); } else this.tired = true; }
    if (this.tired) this.awake = Math.min(this.awake, 6);
    this.owed = (this.owed ?? 2.5) - dt * (0.3 + this.heat);
    if (this.awake > 0 && this.owed < 0) { this.owed = 2 + Math.random() * 3; drip.pour(0, 0.2 + this.heat * 0.25, { from: Math.random(), time: 0.9 }); }
    let busy = this.move(dt, hand);
    if (drip.step(dt, hand) && (this.awake > -4 || (drip.raining && this.awake > -12))) busy = true;
    drip.draw(this.tones.red);
    const calm = Math.exp(-dt * 12);
    hand.u *= calm;
    hand.v *= calm;
    if (busy || (this.awake > 0 && this.heat > 0.05)) this.frame = requestAnimationFrame((next) => this.tick(next)); else this.last = 0;
  }

  /** Lets the Blood program move rows of the page's own, and answers whether they still do. `what` is `liquid_curtain` or `liquid_beads`. */
  run(what, dt, { count, size, strokes }) {
    const { drip: { memory: m, blood, height }, hand } = this;
    m.want('set', 8);
    const held = this.pulls?.on && this.pulls.hold.own != null ? this.pulls : null;
    let lively = 0;
    for (let left = dt; left > 0.0005; left -= 1 / 90) {
      m.view('set', 8).set([Math.min(left, 1 / 90), held?.x ?? hand.x, held?.y ?? hand.y, hand.u, hand.v, held ? 1 : hand.on ? 1 : 0, height, held ? held.hold.own + 1 : 0]);
      blood[what](...m.part('own', count * size), ...m.part('drawn', count * strokes * 6), ...m.part('set', 8));
      lively = m.view('set', 8)[7];
    }
    return lively > 1.2;
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.hangs);
    this.owns.abort();
    this.watch?.disconnect();
    this.seen?.disconnect();
    this.drip?.destroy();
  }
}
