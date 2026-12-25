// Every repository as a drop: how many stars it has, and how many of them came in the month before. Time can be dragged.
import { html, number, compact, plural, monthYear, longDate, isoDate, reducedMotion } from './util.js';
import { colors } from './explorer.js';
import { gloss, rgb } from './wet.js';
import { Slab } from './slab.js';
import { Veins } from './veins.js';

const PLAY_SECONDS = 26;
const LOW = [300, 5]; // where the two scales begin
const [BEAD, PARTS] = [10, 2]; // numbers and strokes for one drop of blood, as in `springs.blood`
const FRESH = 0.1; // a repository that got more than this part of its stars in one month is red
const KIN = 26; // of the drops nearest to the one under the hand that get its blood
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export class StarMap {
  /** `data` is the server's answer: month ends and totals. `parts`: figure, note, range, onplay, onmove, onpick. */
  constructor(host, data, parts) {
    Object.assign(this, { host, data, tongue: '', picked: null, over: null, glow: new Map(), ...parts });
    this.last = data.days.length - 1;
    this.at = this.last;
    this.most = Math.max(...data.repos.map((repo) => repo.stars.at(-1)), 1000);
    host.innerHTML = '<canvas role="img" tabindex="0"></canvas><canvas class="over" aria-hidden="true"></canvas>';
    [this.canvas, this.above] = host.children;
    this.canvas.setAttribute('aria-label', `Map of ${data.repos.length} repositories: stars to the right, stars gained in a month upwards. The ranking on the page Top holds the same numbers as a list.`);
    this.slab = new Slab(host, { heat: 0.6, clear: (x) => (x > 170 && x < host.clientWidth - 24 ? 30 : 0), move: (dt) => this.slab.run('liquid_beads', dt, { count: data.repos.length, size: BEAD, strokes: PARTS }), more: (put) => this.pour(put), onwet: ({ memory }) => {
      for (const [name, size] of [['own', BEAD], ['drawn', PARTS * 6]]) { memory.want(name, data.repos.length * size); memory.view(name).fill(0); }
      this.wet = true;
      this.wake();
    } });
    // Vessels between repositories of one language lie on the bottom.
    if (!reducedMotion()) Veins.behind(host).then((veins) => { if (this.gone) { veins?.destroy(); return; } this.veins = veins; this.wake(); }).catch((error) => console.warn(error));
    this.colors = colors(host);
    this.recolor = () => { this.colors = colors(host); this.wake(); };
    document.addEventListener('themechange', this.recolor);
    this.seen = new ResizeObserver(() => { this.width = 0; this.wake(); });
    this.seen.observe(host);
    Object.assign(this.range, { min: 0, max: this.last, step: 'any' });
    this.range.oninput = () => { const to = +this.range.value; this.stop(); this.move(to); };
    this.range.onchange = () => this.rest();
    this.range.onkeydown = (e) => { const way = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -12, PageUp: 12 }[e.key]; if (!way) return; e.preventDefault(); this.stop(); this.move(Math.round(this.at) + way); };
    this.listen();
    this.move(this.at);
  }

  total(repo, at) {
    const own = at - repo.from;
    if (own < 0) return 0;
    const i = Math.min(Math.floor(own), repo.stars.length - 1);
    return repo.stars[i] + ((repo.stars[i + 1] ?? repo.stars[i]) - repo.stars[i]) * (own - i);
  }
  /** What a repository had at a moment, and what of it came in the month before, or in each of the last `months` on average. */
  state(repo, at, months = 1) {
    const stars = this.total(repo, at);
    const before = this.before(at, months);
    return { stars, gain: (stars - this.total(repo, before)) / Math.min(months, Math.max(1, at - repo.from)) };
  }
  /** The moment `months` of 30 days earlier, as a place in the list of days. The last month in it isn't over, so counting back by places won't do. */
  before(at, months) {
    const { days } = this.data;
    const i = Math.floor(at);
    const day = days[i] + ((days[i + 1] ?? days[i]) - days[i]) * (at - i) - 30 * months;
    let j = i;
    while (j > 0 && days[j] > day) j--;
    return days[j] > day ? -1 : j + (day - days[j]) / ((days[j + 1] ?? days[j] + 30) - days[j]);
  }
  get day() { const i = Math.floor(this.at); const { days } = this.data; return days[i] + ((days[i + 1] ?? days[i]) - days[i]) * (this.at - i); }
  seek(day) { const i = this.data.days.findIndex((d) => d >= day); this.move(i < 0 ? this.last : i); }

  move(at) {
    this.at = clamp(at, 0, this.last);
    this.now = this.at >= this.last;
    const day = Math.round(this.day);
    this.range.value = this.at;
    this.range.style.setProperty('--done', `${(this.at / this.last) * 100}%`);
    this.range.setAttribute('aria-valuetext', longDate(day));
    this.figure.textContent = this.now ? 'Today' : monthYear(day);
    this.onmove?.(this.now ? null : isoDate(day).slice(0, 7));
    this.wake();
  }
  rest() { this.move(Math.round(this.at)); }
  play() {
    if (this.now) this.move(0);
    let before = 0;
    const step = (time) => {
      const seconds = before ? Math.min(0.05, (time - before) / 1000) : 0;
      before = time;
      this.move(this.at + (seconds * this.last) / PLAY_SECONDS);
      if (this.now) this.stop(); else this.running = requestAnimationFrame(step);
    };
    this.running = requestAnimationFrame(step);
    this.onplay(true);
  }
  stop() { if (!this.running) return; cancelAnimationFrame(this.running); this.running = 0; this.onplay(false); this.rest(); }
  toggle() { if (this.running) this.stop(); else this.play(); }

  choose(tongue) { this.tongue = tongue; if (this.picked && tongue && this.picked.language !== tongue) this.pick(null); this.wake(); }
  pick(repo) { this.picked = repo; this.onpick(repo && this.data.repos.includes(repo) ? repo : null); this.wake(); }

  /* Places */

  x(stars) { return this.box.left + (Math.log(clamp(stars, LOW[0], Infinity) / LOW[0]) / Math.log((this.most * 1.25) / LOW[0])) * (this.box.right - this.box.left); }
  y(gain) { return this.box.bottom - (Math.log(clamp(gain, LOW[1], Infinity) / LOW[1]) / Math.log((this.most * 0.45) / LOW[1])) * (this.box.bottom - this.box.top); }
  size(stars) { return (this.width < 640 ? 1.8 : 2.6) + Math.sqrt(stars / this.most) * (this.width < 640 ? 6 : 10); }

  wake() { if (!this.frame && !this.gone) this.frame = requestAnimationFrame((time) => this.draw(time)); }

  draw(time) {
    this.frame = 0;
    if (this.gone) return;
    const { canvas, colors: c } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (!this.width) {
      [this.width, this.height] = [canvas.clientWidth, canvas.clientHeight];
      if (!this.width) return;
      for (const one of [canvas, this.above]) { one.width = Math.round(this.width * ratio); one.height = Math.round(this.height * ratio); }
      this.box = { left: 58, right: this.width - 24, top: 26, bottom: this.height - 48 };
    }
    // Below the blood lie the scales and the drops that are not lit, above it the names.
    const [ctx, over] = [canvas, this.above].map((one) => {
      const pen = one.getContext('2d');
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      pen.clearRect(0, 0, this.width, this.height);
      return pen;
    });
    const beads = this.wet && this.slab.drip.memory.view('own', this.data.repos.length * BEAD);
    if (beads) for (let i = 6; i < beads.length; i += BEAD) beads[i] = 0;
    this.scales(ctx);

    const drops = this.drops = [];
    let hot = 0;
    for (const repo of this.data.repos) {
      const { stars, gain } = this.state(repo, this.at);
      if (stars < LOW[0]) continue;
      const young = gain > stars * FRESH;
      if (young) hot++;
      drops.push({ repo, stars, gain, young, mine: !this.tongue || repo.language === this.tongue, x: this.x(stars), y: this.y(gain), r: this.size(stars) });
    }
    this.note.textContent = this.tongue ? `${plural(drops.filter((drop) => drop.mine).length, `${this.tongue} repository`).replace('repositorys', 'repositories')} in red` : `${number(drops.length)} repositories. ${number(hot)} got over a tenth of their stars in one month: the red ones.`;
    const lit = (drop) => (this.tongue ? drop.mine : drop.young);
    const front = this.picked ?? this.over;
    let busy = false;
    const near = reducedMotion() ? 1 : Math.min(1, (this.time ? Math.min(50, time - this.time) : 16) / 110);
    this.time = time;
    drops.sort((a, b) => lit(a) - lit(b) || b.r - a.r);
    for (const drop of drops) {
      const to = lit(drop) ? 1 : 0;
      const was = this.glow.get(drop.repo) ?? to;
      const heat = Math.abs(to - was) < 0.02 ? to : was + (to - was) * near;
      if (heat !== to) busy = true;
      this.glow.set(drop.repo, heat);
      const quiet = front && drop.repo !== front ? 0.35 : 1;
      if (heat < 1) this.drop(ctx, drop, c.axis, (1 - heat) * (this.tongue ? 0.5 : 0.8) * quiet);
      if (heat > 0 && beads) this.bead(beads, drop, heat, quiet, front); else if (heat > 0) this.drop(ctx, drop, c.red, heat * 0.86 * quiet);
    }
    if (this.link(drops, front, near * 0.11)) busy = true;
    if (front) this.trail(over, front, beads);
    this.names(over, drops, lit, front);
    if (beads) { this.shown = this.next ?? new Map(); this.next = null; this.slab.stir(); }
    if (busy) this.wake(); else this.time = 0;
  }

  /** Lets vessels grow to the kin of a repository: from the one under the hand to those nearest to it, or from the biggest of the
   *  chosen language to all of them. Answers whether they still move. */
  link(drops, front, dt) {
    const { veins } = this;
    if (!veins) return false;
    const mine = drops.filter(({ repo }) => repo.language && repo.language === (this.tongue || front?.language));
    const root = mine.find(({ repo }) => repo === front) ?? (this.tongue ? mine.reduce((a, b) => (b?.stars > (a?.stars ?? 0) ? b : a), null) : null);
    const name = root && `${root.repo.repo} ${this.tongue}`;
    if (name !== this.linked) { this.linked = name; veins.fronts = []; veins.grown = 0; veins.beat(); }
    if (!root || mine.length < 2) { veins.wither(); veins.draw([0, 0, 0], [0, 0, 0]); return false; }
    const far = ({ x, y }) => Math.hypot(x - root.x, y - root.y);
    const ends = mine.filter((drop) => drop !== root).sort((a, b) => far(a) - far(b)).slice(0, this.tongue ? undefined : KIN);
    veins.grow({ left: 0, top: 0, width: this.width, height: this.height, heart: [root.x, root.y], ends: ends.map(({ x, y }) => [x, y, 6]), many: 0, seed: 1 });
    const moves = veins.step(dt);
    const [vein, red] = [rgb(this.colors.vein), rgb(this.colors.red)];
    veins.draw(vein.map((v, i) => v + (red[i] - v) * 0.5), red);
    return moves;
  }

  scales(ctx) {
    const { box, colors: c } = this;
    ctx.font = `400 11px ${c.mono}`;
    ctx.fillStyle = c.mute;
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    for (const n of [100, 1000, 10_000, 100_000]) {
      const x = n < LOW[0] ? -99 : Math.round(this.x(n)) + 0.5;
      const y = Math.round(this.y(n)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, box.top); ctx.lineTo(x, box.bottom); ctx.moveTo(box.left, y); ctx.lineTo(box.right, y); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(compact(n), x, box.bottom + 14);
      ctx.textAlign = 'right';
      ctx.fillText(compact(n), box.left - 8, y);
    }
    ctx.font = `460 13px ${c.font}`;
    ctx.fillText('all stars →', box.right, box.bottom + 31);
    ctx.textAlign = 'left';
    ctx.fillText('↑ gained in a month', box.left + 6, box.top + 4);
  }

  /** Which way a drop is drawn out: towards where it came from. */
  tail({ repo, x, y, r }) {
    const before = this.state(repo, Math.max(0, this.at - 1.5));
    let [dx, dy] = before.stars < LOW[0] ? [0, 0] : [this.x(before.stars) - x, this.y(before.gain) - y];
    const far = Math.hypot(dx, dy);
    if (far > r * 2.6) { dx *= (r * 2.6) / far; dy *= (r * 2.6) / far; }
    return [dx, dy];
  }

  /** Tells the blood where a lit drop belongs. */
  bead(beads, drop, heat, quiet, front) {
    const i = this.data.repos.indexOf(drop.repo);
    const at = i * BEAD;
    const lit = drop.repo === front;
    if (!this.shown?.has(i)) beads.set([drop.x, drop.y, 0, 0], at);
    beads.set([drop.x, drop.y, Math.max(1.6, drop.r * (lit ? 1.25 : 1)) * Math.sqrt(heat), ...this.tail(drop), lit ? 1 : 0], at + 4);
    (this.next ??= new Map()).set(i, quiet);
  }
  pour(put) {
    if (!this.shown) return;
    const drawn = this.slab.drip.memory.view('drawn', this.data.repos.length * PARTS * 6);
    const [red, ground] = [rgb(this.colors.red), rgb(this.colors.panel)];
    for (const [i, quiet] of this.shown) for (let n = i * PARTS; n < (i + 1) * PARTS; n++) put(drawn.subarray(n * 6, n * 6 + 6), red.map((v, k) => ground[k] + (v - ground[k]) * quiet));
  }

  drop(ctx, drop, color, alpha) {
    const { x, y, r } = drop;
    const [dx, dy] = this.tail(drop);
    const far = Math.hypot(dx, dy);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (far > 1) {
      const way = Math.atan2(dy, dx);
      ctx.arc(x, y, r, way + 0.9, way - 0.9 + Math.PI * 2);
      ctx.quadraticCurveTo(x + Math.cos(way) * r * 0.9, y + Math.sin(way) * r * 0.9, x + dx + Math.cos(way) * r, y + dy + Math.sin(way) * r);
      ctx.closePath();
    } else ctx.arc(x, y, r, 0, 7);
    ctx.fill();
    if (r > 2 && color === this.colors.red) ctx.drawImage(gloss(), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1; // each keeps its edge where they crowd
    ctx.strokeStyle = this.colors.panel;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** The way a repository took to where it is, with a mark for each year. */
  trail(ctx, repo, wet) {
    const { colors: c } = this;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const marks = [];
    let first = true;
    for (let at = repo.from; at <= this.at + 0.001; at += 0.5) {
      const { stars, gain } = this.state(repo, at, at === this.at ? 1 : 3);
      if (stars < LOW[0]) continue;
      const [x, y] = [this.x(stars), this.y(gain)];
      if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      first = false;
      const year = Number.isInteger(at) && isoDate(this.data.days[at]).slice(5, 7) === '12' ? isoDate(this.data.days[at]).slice(0, 4) : null;
      if (year) marks.push([x, y, year]);
    }
    ctx.stroke();
    ctx.font = `400 10px ${c.mono}`;
    ctx.textAlign = 'center';
    let last = [-99, -99];
    for (const [x, y, year] of marks) {
      ctx.fillStyle = c.panel;
      ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 7); ctx.fill();
      ctx.fillStyle = c.ink;
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
      if (Math.hypot(x - last[0], y - last[1]) < 26) continue;
      ctx.fillStyle = c.mute;
      ctx.fillText(`’${year.slice(2)}`, x, y - 11);
      last = [x, y];
    }
    const { stars, gain } = this.state(repo, this.at);
    if (stars >= LOW[0] && !(wet && this.next?.has(this.data.repos.indexOf(repo)))) this.drop(ctx, { repo, x: this.x(stars), y: this.y(gain), r: this.size(stars) + 1 }, c.red, 1);
  }

  /** Names for the most telling drops, where there is room. */
  names(ctx, drops, lit, front) {
    const { colors: c, width } = this;
    ctx.font = `460 13px ${c.font}`;
    ctx.textBaseline = 'middle';
    const taken = [];
    const most = width < 640 ? 6 : 15;
    const worth = (drop) => (drop.repo === front ? 1e9 : (lit(drop) ? 2 : 1) * drop.gain + drop.stars * 0.08);
    const list = [...drops].sort((a, b) => worth(b) - worth(a)).slice(0, front && !this.picked ? 1 : most * 3);
    let told = 0;
    for (const drop of list) {
      if (told >= most) break;
      if (front && drop.repo !== front) continue;
      const name = drop.repo.repo.split('/')[1];
      const w = ctx.measureText(name).width;
      const places = [[drop.x + drop.r + 6, drop.y], [drop.x - drop.r - 6 - w, drop.y], [drop.x - w / 2, drop.y - drop.r - 10], [drop.x - w / 2, drop.y + drop.r + 10]];
      const at = places.find(([x, y]) => x > this.box.left && x + w < this.width - 2 && y > 16 && !taken.some(([l, t, r]) => x < r + 5 && x + w > l - 5 && Math.abs(y - t) < 16));
      if (!at) continue;
      told++;
      taken.push([at[0], at[1], at[0] + w]);
      ctx.textAlign = 'left';
      { ctx.lineWidth = 4; ctx.strokeStyle = c.panel; ctx.lineJoin = 'round'; ctx.strokeText(name, ...at); }
      ctx.fillStyle = lit(drop) || drop.repo === front ? c.ink : c.mute;
      ctx.fillText(name, ...at);
    }
  }

  /* The pointer */

  near(e) {
    const r = this.canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    let best = null;
    for (const drop of this.drops ?? []) {
      if (!drop.mine) continue;
      const far = Math.hypot(drop.x - x, drop.y - y) - drop.r;
      if (far < (e.pointerType === 'mouse' ? 9 : 20) && far < (best?.far ?? 99)) best = { far, repo: drop.repo };
    }
    return best?.repo ?? null;
  }

  listen() {
    const { canvas } = this;
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const over = this.near(e);
      if (over === this.over) return;
      this.over = over;
      canvas.style.cursor = over ? 'pointer' : '';
      if (!this.picked) this.onpick(over);
      this.wake();
    });
    canvas.addEventListener('pointerleave', () => { if (!this.over) return; this.over = null; if (!this.picked) this.onpick(null); this.wake(); });
    canvas.addEventListener('click', (e) => { const repo = this.near(e); this.pick(repo === this.picked ? null : repo); });
    canvas.addEventListener('keydown', (e) => {
      const way = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (e.key === 'Escape') { this.pick(null); return; }
      if (!way) return;
      e.preventDefault();
      const list = this.data.repos.filter((repo) => (!this.tongue || repo.language === this.tongue) && this.total(repo, this.at) >= LOW[0]);
      this.pick(list[(list.indexOf(this.picked) + way + list.length) % list.length] ?? null);
    });
  }

  /** One line about a repository at the moment on the map. */
  words(repo) {
    const { stars, gain } = this.state(repo, this.at);
    return html`<a href="/${repo.repo}">${repo.repo}</a><span>${number(stars)} stars, +${number(gain)} in the month before${repo.language ? `, ${repo.language}` : ''}</span>`;
  }

  destroy() {
    this.gone = true;
    this.slab.destroy();
    this.veins?.destroy();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.running);
    this.seen.disconnect();
    document.removeEventListener('themechange', this.recolor);
  }
}
