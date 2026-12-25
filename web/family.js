// The life of a repository as one vessel: a branch for every year, a twig for every month, each as thick as the stars it brought.
// The program in Blood says where they go (`liquid/src/vein.blood`); this file writes the years beside them and answers the hand.
import { number, monthYear, press, reducedMotion } from './util.js';
import { Veins } from './veins.js';
import { colors } from './explorer.js';
import { rgb } from './wet.js';

const AWAKE = 40; // seconds the heart goes on while nobody touches the page
const monthOf = (day) => { const date = new Date(day * 86_400_000); return [date.getUTCFullYear(), date.getUTCMonth()]; };

export class Family {
  /** `pulse` is how often it beats in a minute. `tell(day, stars)` hears which month is under the hand, `act(day)` which one was pressed. */
  constructor(host, repo, pulse, { tell, act }) {
    Object.assign(this, { host, pulse, tell });
    const [year, first] = monthOf(repo.start);
    this.first = first;
    this.year = year;
    this.months = [];
    repo.daily.forEach((stars, i) => {
      const [y, m] = monthOf(repo.start + i);
      const at = (y - year) * 12 + m - first;
      this.months[at] = (this.months[at] ?? 0) + stars;
    });
    const best = this.months.indexOf(Math.max(...this.months));
    this.usual = `The best month was ${monthYear(this.day(best))}, with ${number(this.months[best])} stars. ${press} a twig to find that month on the chart.`;
    host.innerHTML = '<div role="img"></div><i class="ring" hidden></i>';
    host.firstElementChild.setAttribute('aria-label', this.usual);
    this.ring = host.lastElementChild;
    this.seen = new ResizeObserver(() => this.fit());
    this.seen.observe(host);
    this.watch = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.stay(); });
    this.watch.observe(host);
    this.recolor = () => { this.tones = null; if (this.veins) this.veins.stale = true; this.wake(); };
    document.addEventListener('themechange', this.recolor);
    host.onpointermove = (e) => { this.stay(); this.point(e); };
    host.onpointerleave = () => this.mark(null);
    host.onclick = (e) => { this.point(e); if (this.over != null) act(this.day(this.over)); };
    Veins.behind(host).then((veins) => { if (this.gone) { veins?.destroy(); return; } this.veins = veins; this.fit(); }).catch((error) => console.warn(error));
  }

  /** The first day of a month. */
  day(i) { return Date.UTC(this.year, this.first + i, 1) / 86_400_000; }

  fit() {
    const { host, veins } = this;
    const [width, height] = [host.clientWidth, host.clientHeight];
    if (!veins || !width || !height || (width === this.width && height === this.height)) return;
    Object.assign(this, { width, height });
    this.places = veins.family(width, height, this.months, this.first);
    if (reducedMotion()) veins.grown = veins.full;
    for (const old of host.querySelectorAll('span')) old.remove();
    const years = Math.ceil((this.first + this.months.length) / 12);
    const short = width / years < 44;
    for (let y = 0; y < years; y++) {
      const own = this.places.filter((_, i) => Math.floor((i + this.first) / 12) === y);
      const label = document.createElement('span');
      label.textContent = short ? `’${String(this.year + y).slice(2)}` : this.year + y;
      label.style.left = `${Math.min(width - 18, Math.max(18, own.at(-1)[0]))}px`;
      label.style[y % 2 ? 'bottom' : 'top'] = '0';
      host.append(label);
    }
    this.mark(null);
    this.wake();
  }

  point(e) {
    if (!this.places) return;
    const box = this.host.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    let best = [e.pointerType === 'mouse' ? 26 : 40, null];
    this.places.forEach(([px, py], i) => { const far = Math.hypot(px - x, py - y); if (far < best[0]) best = [far, i]; });
    this.mark(best[1]);
  }
  mark(i) {
    if (i === this.over) return;
    this.over = i;
    this.host.style.cursor = i == null ? '' : 'pointer';
    this.ring.hidden = i == null;
    if (i != null) Object.assign(this.ring.style, { left: `${this.places[i][0]}px`, top: `${this.places[i][1]}px` });
    if (i == null) this.tell(null); else this.tell(this.day(i), this.months[i]);
  }

  stay() { this.awake = AWAKE; this.wake(); }
  wake() { if (!this.frame && !this.gone && this.visible && this.veins) { this.last = 0; this.frame = requestAnimationFrame((time) => this.tick(time)); } }
  tick(time) {
    this.frame = 0;
    if (this.gone || !this.visible) return;
    const dt = Math.min(0.05, this.last ? (time - this.last) / 1000 : 0.016);
    this.last = time;
    const { veins } = this;
    this.tones ??= (({ red, panel }) => { const [a, b] = [rgb(red), rgb(panel)]; return [a.map((v, k) => v * 0.68 + b[k] * 0.32), a.map((v) => Math.min(1, v * 1.15))]; })(colors(this.host));
    this.awake -= dt;
    if (this.pulse && this.awake > 0 && !reducedMotion()) {
      this.due = (this.due ?? 1.6) - dt;
      if (this.due <= 0) { this.due = 60 / this.pulse; veins.beat(); }
    }
    const moves = veins.step(dt);
    veins.draw(...this.tones);
    if ((moves || this.awake > 0) && !reducedMotion()) this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.seen.disconnect();
    this.watch.disconnect();
    document.removeEventListener('themechange', this.recolor);
    this.veins?.destroy();
  }
}
