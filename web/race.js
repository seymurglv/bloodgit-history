// The race: every repository's stars, day by day, as blood running to the right. Whoever leads is red, the faster one grows
// the more solid it runs, and the scale above moves with the leader.
import { compact, longDate, monthYear, number, plural, reducedMotion, shortNames, cutName, html, starsAt } from './util.js';
import { colors } from './explorer.js';
import { blend, rgb } from './wet.js';
import { Slab } from './slab.js';

const LENGTH = 22; // seconds at normal speed, without the slow passes
const STRETCH = 0.6; // how far the head of the fastest bar runs ahead, in heights of a bar
const SLOW = 1.4; // seconds of slow motion around an overtake
const SCALE = 26; // the height of the numbers above the lanes
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const any = (low, high) => low + Math.random() * (high - low);

/** The race itself, without a page: what the standings are, and how they move on. */
class Run {
  constructor(repos, overtakes) {
    this.repos = repos;
    this.overtakes = overtakes;
    this.names = shortNames(repos.map((r) => r.repo));
    // Nothing happens while the oldest runs alone, so the clock starts shortly before the second one joins.
    const starts = repos.map((r) => r.start).sort((a, b) => a - b);
    this.from = Math.max(starts[0], (starts[1] ?? starts[0]) - 60);
    this.to = Math.max(...repos.map((r) => r.start + r.daily.length));
    this.final = Math.max(1, ...repos.map((r) => r.total));
    // What makes a bar spurt: the day it joins, and its biggest jumps, when they made a difference.
    this.events = repos.flatMap((r, i) => [{ i, day: r.start }, ...r.jumps.slice(0, 3).filter((jump) => jump.stars > r.total * 0.03).map((jump) => ({ i, day: jump.to + 1, stars: jump.stars }))]);
    this.clock = 0;
    this.focus = 0;
    this.hover = null;
    this.seek(this.from);
  }

  /** The last day that is fully counted. */
  get shown() { return Math.max(this.from, Math.ceil(this.day) - 1); }
  get pace() { return (this.to - this.from) / LENGTH; }

  seek(day) {
    this.day = day;
    this.slow = 0;
    this.sparks = [];
    this.gains = [];
    this.over = day >= this.to;
    this.called = this.overtakes.findLast((o) => o.day + 1 <= day) ?? null;
    const all = this.standings();
    this.grain = this.density(all);
    this.slots = all.map(() => 0);
    const order = [...all].sort((a, b) => b.stars - a.stars || a.i - b.i);
    order.forEach((s, rank) => { this.slots[s.i] = rank; });
    this.heat = all.map((s) => (s.i === order[0].i ? 1 : 0));
  }

  standings() {
    return this.repos.map((r, i) => {
      const at = this.day - r.start;
      return { i, stars: starsAt(r, at), pace: starsAt(r, at) - starsAt(r, at - 14), out: at < 0 };
    });
  }

  /** How dense each bar's grain should be: the more stars a day beside the fastest one, the denser. */
  density(all) {
    const fastest = Math.max(20, ...all.map((s) => s.pace));
    return all.map((s) => 0.14 + Math.sqrt(s.pace / fastest) * 0.76);
  }

  /** Throws drops off the head of a bar. They are placed when they are drawn, as only then the size is known. */
  spurt(i, count, force = 1) { for (let n = 0; n < count; n++) this.sparks.push({ i, vx: any(-40, 260) * force, vy: any(-230, 60) * force, r: any(0.8, 3.4), age: 0, life: any(0.5, 1.05) }); }

  /** Moves on by so many seconds. Slows down at an overtake, so it can be seen. */
  advance(seconds, speed) {
    this.clock += seconds;
    const was = this.day;
    this.slow = Math.max(0, this.slow - seconds * speed);
    let next = Math.min(this.to, this.day + seconds * this.pace * speed * (this.slow ? 0.12 : 1));
    if (this.slow) next = Math.min(next, this.hold);
    const passed = this.overtakes.findLast((o) => o.day + 1 > this.day && o.day + 1 <= next);
    if (passed) {
      this.slow = SLOW;
      this.called = passed;
      next = passed.day + 1;
      this.hold = next; // slow motion stays in the month of the overtake, so the clock agrees with the call
      while (monthYear(this.hold) === monthYear(passed.day)) this.hold++;
      this.spurt(this.pair(passed)[0], 26);
    } else if (this.called && next > this.called.day + (this.to - this.from) / 20) this.called = null;
    this.day = next;
    for (const event of this.events) if (event.day > was && event.day <= next) {
      this.spurt(event.i, event.stars ? 16 : 7, event.stars ? 0.9 : 0.5);
      if (event.stars) this.gains = [...this.gains.filter((gain) => gain.i !== event.i), { i: event.i, text: `+${compact(event.stars)}`, age: 0 }];
    }
    for (const spark of this.sparks) spark.age += seconds;
    this.sparks = this.sparks.filter((spark) => spark.age < spark.life);
    for (const gain of this.gains) gain.age += seconds;
    this.gains = this.gains.filter((gain) => gain.age < 1.8);
    const all = this.standings();
    this.settled = !this.sparks.length && !this.gains.length;
    const near = (now, to, rate, enough) => { const at = now + (to - now) * (1 - Math.exp(-seconds * rate)); if (Math.abs(to - at) <= enough) return to; this.settled = false; return at; };
    // Release days come and go within a few frames, so the grain follows them slowly. Otherwise the bars flicker.
    this.density(all).forEach((d, i) => { this.grain[i] = near(this.grain[i], d, 4, 0.01); });
    this.focus = near(this.focus, this.slow ? 1 : 0, 6, 0.01);
    all.sort((a, b) => b.stars - a.stars || a.i - b.i).forEach((s, rank) => {
      this.slots[s.i] = near(this.slots[s.i], rank, 7, 0.004);
      this.heat[s.i] = near(this.heat[s.i], rank ? 0 : 1, 3.6, 0.004);
    });
    if (this.day >= this.to && !this.over) { this.over = true; this.spurt(all[0].i, 40, 1.25); this.settled = false; }
    return this.day < this.to || !this.settled;
  }

  pair(o) { return [o.passer, o.passed].map((name) => this.repos.findIndex((r) => r.repo === name)); }
  words(o) { const [passer, passed] = this.pair(o).map((i) => this.names[i]); return `${passer} passes ${passed}`; }

  /** The number at the right end of the scale. It grows with the leader; at first the leader still has room to run. */
  get top() { return Math.max(this.final * 0.09, ...this.standings().map((s) => s.stars)); }

  /**
   * Draws the scale and the lanes below it: `width` by SCALE and `lane` times the number of repositories. With `wet` the bars
   * and drops are not drawn but written into it, for whoever draws them as blood between `under` and `ctx`.
   */
  draw(ctx, width, lane, c, { size = 15, whole = true, under = ctx, wet = null } = {}) {
    const all = this.standings();
    const { top } = this;
    ctx.font = `500 ${size}px ${c.font}`;
    const tall = Math.floor((lane - size - 30) / 4) * 4;
    const reach = width - ctx.measureText(number(this.final)).width - size * 0.7 - tall * STRETCH; // the numbers ride in front of the bars
    this.drawScale(under, reach, width, lane, c, size);
    const rivals = this.called ? this.pair(this.called) : [];
    const heads = [];
    all.sort((a, b) => (a.i === rivals[0]) - (b.i === rivals[0])); // the one that is passing is painted last
    ctx.textBaseline = 'alphabetic';
    for (const s of all) {
      const y = SCALE + this.slots[s.i] * lane;
      const quiet = this.hover != null ? (s.i === this.hover ? 1 : 0.34) : 1 - 0.6 * this.focus * (rivals.length && !rivals.includes(s.i) ? 1 : 0);
      if (s.i === rivals[0] && Math.abs(this.slots[s.i] - Math.round(this.slots[s.i])) > 0.02) { if (wet) ctx.clearRect(0, y, width, lane - 6); ctx.globalAlpha = wet ? 0 : 0.86; ctx.fillStyle = c.panel; ctx.fillRect(0, y, width, lane - 6); }
      ctx.globalAlpha = quiet;
      ctx.font = `500 ${size}px ${c.font}`;
      ctx.textAlign = 'left';
      const upper = y + size + 13;
      const long = (s.stars / top) * reach;
      const pace = clamp((this.grain[s.i] - 0.14) / 0.76, 0, 1);
      ctx.fillStyle = s.out ? c.mute : c.ink;
      const room = Math.floor(width / ctx.measureText('m').width);
      ctx.fillText(cutName(whole ? this.repos[s.i].repo : this.names[s.i], room, []), 0, y + size + 3);
      const tip = s.out ? 0 : wet ? this.wetBar(wet, s.i, long, upper, tall, pace, quiet) : this.drawBar(ctx, s.i, long, upper, tall, pace, quiet, c);
      heads[s.i] = [tip, upper + tall / 2];
      ctx.globalAlpha = quiet;
      ctx.fillStyle = s.out ? c.mute : c.ink;
      const value = s.out ? `starts ${monthYear(this.repos[s.i].start)}` : number(s.stars);
      const middle = upper + tall / 2 + size * 0.35;
      ctx.fillText(value, s.out ? 0 : tip + size * 0.7, middle);
      const gain = this.gains.find((other) => other.i === s.i);
      if (gain) { // a jump is named above the head it pushed
        ctx.globalAlpha = quiet * clamp((1.8 - gain.age) * 2.5, 0, 1) * clamp(gain.age * 8, 0, 1);
        ctx.fillStyle = c.mute;
        ctx.font = `500 ${size * 0.87}px ${c.font}`;
        ctx.textAlign = 'right';
        const from = ctx.measureText(gain.text).width;
        const free = cutName(whole ? this.repos[s.i].repo : this.names[s.i], room, []).length * size * 0.56 + 14;
        if (tip - from > free) ctx.fillText(gain.text, tip, y + size + 3 - Math.min(1, gain.age * 3) * 2);
      }
    }
    for (const spark of this.sparks) {
      const head = heads[spark.i];
      if (!head) continue;
      const { age, vx, vy } = spark;
      const scale = size / 15;
      const fall = vy + 640 * age;
      if (wet) {
        const r = spark.r * 1.25 * clamp((1 - age / spark.life) * 2.2, 0, 1);
        const [x, y] = [head[0] + vx * age, head[1] + vy * age + 320 * age * age];
        if (r > 0.4) wet.push({ i: spark.i, heat: this.heat[spark.i], quiet: 1, stroke: [x, y, r, x - vx * 0.022, y - fall * 0.022, r * 0.4] });
        continue;
      }
      ctx.globalAlpha = clamp((1 - age / spark.life) * 2.2, 0, 1);
      ctx.fillStyle = this.heat[spark.i] > 0.5 ? c.red : c.tones[spark.i % c.tones.length];
      ctx.beginPath();
      ctx.ellipse(head[0] + vx * age * scale, head[1] + (vy * age + 320 * age * age) * scale, spark.r * scale * (1 + Math.hypot(vx, fall) / 620), spark.r * scale, Math.atan2(fall, vx), 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Round numbers above the lanes, with a thin line through all of them. They slide left as the leader grows. */
  drawScale(ctx, reach, width, lane, c, size) {
    const { top } = this;
    const steps = [];
    for (let power = 1; power <= top; power *= 10) for (const m of [1, 5]) steps.push(m * power);
    const seen = new Set();
    ctx.font = `400 ${Math.round(size * 0.74)}px ${c.mono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const step of steps.reverse()) {
      const alpha = clamp(((step / top) * reach - size * 5) / (size * 3), 0, 1);
      if (!alpha || step < 1) break;
      for (let v = step; v <= top * (width / reach); v += step) {
        const x = (v / top) * reach;
        if (seen.has(v) || x > width - size) continue;
        seen.add(v);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = c.mute;
        ctx.fillText(compact(v), x, 7);
        ctx.fillStyle = c.line;
        ctx.fillRect(Math.round(x), 18, 1, SCALE - 22 + lane * this.repos.length);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** The same bar as strokes of blood: thin at its tail, with ripples that run to its head, which hangs ahead of it as a drop. */
  wetBar(wet, i, long, y, tall, pace, quiet) {
    if (long <= 0) return 0;
    const push = Math.min(long, pace * tall * STRETCH * (0.85 + 0.15 * Math.sin(this.clock * 7 + i * 2)));
    const tip = long + push;
    const middle = y + tall / 2;
    const sway = Math.sin(this.clock * 3.1 + i * 1.9) * tall * 0.07 * (0.25 + pace);
    const full = tall / 2;
    const head = Math.min(full * 1.06, tip / 2);
    const end = tip - head;
    const parts = Math.max(1, Math.min(56, Math.round(end / 18)));
    // Waves run through it, the faster the more stars it gets.
    const run = this.clock * (1.4 + 5 * pace) + i * 2;
    const wave = (x) => 0.1 * Math.sin(x * 0.031 - run) + 0.07 * Math.sin(x * 0.012 - run * 0.6 + 1);
    const bulb = (t) => { const k = clamp(1 - (end - t * end) / 80, 0, 1); return k * k * (3 - 2 * k); };
    const wide = (t) => Math.min(head, (full * (0.6 + 0.1 * pace + wave(t * end))) * (1 - bulb(t)) + head * bulb(t));
    const level = (t) => middle + sway * t * t + (1 - t) * full * 0.25;
    let [px, py, pr] = [wide(0), level(0), wide(0)];
    const bar = { i, heat: this.heat[i], quiet };
    for (let n = 1; n <= parts; n++) {
      const t = n / parts;
      const [x, r] = [Math.max(px + 0.1, wide(0) + (end - wide(0)) * t), n === parts ? head : wide(t)];
      wet.push({ ...bar, along: t, stroke: [px, py, n === 1 ? pr : -pr, x, level(t), n === parts ? r : -r] });
      [px, py, pr] = [x, level(t), r];
    }
    // Now and then it hangs over, never as far as the next name.
    for (let n = 0, x = 46 + (i * 37) % 60; x < end - 10; n++, x += 110 + ((n * 47 + i * 29) % 130)) {
      const t = x / end;
      const long = (6 + ((n * 5 + i * 3) % 7)) * (0.8 + 0.2 * Math.sin(this.clock * 1.3 + n * 2 + i)) * Math.min(1, (end - x) / 60);
      const from = level(t) + wide(t) - 5;
      const tip = x - pace * 4;
      wet.push({ ...bar, along: t, stroke: [x, from, 6, (x + tip) / 2, from + 3 + long * 0.5, -2.2] }, { ...bar, along: t, stroke: [(x + tip) / 2, from + 3 + long * 0.5, -2.2, tip, from + 4 + long, 3.1] });
    }
    return tip;
  }

  /** One bar: a stream that thins out towards its tail, with a round head that a fast one stretches. Answers where the head ends. */
  drawBar(ctx, i, long, y, tall, pace, alpha, c) {
    if (long <= 0) return 0;
    const half = tall / 2;
    const push = Math.min(long, pace * tall * STRETCH * (0.85 + 0.15 * Math.sin(this.clock * 7 + i * 2)));
    const neck = Math.max(0, long - half);
    const sway = Math.sin(this.clock * 3.1 + i * 1.9) * half * 0.16 * (0.25 + pace);
    const tip = long + push;
    const shape = new Path2D();
    shape.moveTo(0, y);
    shape.lineTo(neck, y);
    shape.bezierCurveTo(neck + half * 0.7 + push * 0.3, y, tip, y + half * 0.4 + sway, tip, y + half + sway);
    shape.bezierCurveTo(tip, y + half * 1.6 + sway, neck + half * 0.7 + push * 0.3, y + tall, neck, y + tall);
    shape.lineTo(0, y + tall);
    shape.closePath();
    // Red comes in from the tail when it takes the lead, and goes back the same way.
    const heat = this.heat[i];
    const edge = (tip + half) * heat;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const color of heat >= 1 ? [c.red] : heat > 0 ? [c.tones[i % c.tones.length], c.red] : [c.tones[i % c.tones.length]]) {
      ctx.save();
      if (color === c.red && heat < 1) { // its front is round
        ctx.beginPath();
        ctx.rect(-1, y - 2, Math.max(0, edge + 1 - half), tall + 4);
        ctx.ellipse(edge - half, y + half, half, half + 2, 0, -Math.PI / 2, Math.PI / 2);
        ctx.clip();
      }
      // The more stars a day, the sooner the stream is full.
      const body = ctx.createLinearGradient(0, 0, Math.max(1, tip), 0);
      const thin = (part) => blend(color, c.panel, part);
      body.addColorStop(0, thin(0.1 + 0.3 * pace));
      body.addColorStop(0.75 - 0.5 * pace, thin(0.74 + 0.16 * pace));
      body.addColorStop(1, color);
      ctx.fillStyle = body;
      ctx.fill(shape);
      ctx.restore();
    }
    ctx.clip(shape);
    // What flows in it: soft streaks, faster in a faster one.
    ctx.lineCap = 'round';
    for (let n = 0; n < 3; n++) {
      const room = tall * (5 + n * 2.3);
      const run = tall * (1.6 + n * 0.7);
      ctx.setLineDash([run, room]);
      ctx.lineDashOffset = -(this.clock * tall * (0.5 + 2.4 * pace) * (1 + n * 0.23)) - n * 57 - i * 91;
      ctx.lineWidth = tall * (0.2 - n * 0.045);
      ctx.strokeStyle = n === 1 ? 'rgb(255 255 255 / .07)' : 'rgb(0 0 0 / .08)';
      const level = y + tall * [0.62, 0.42, 0.78][n];
      ctx.beginPath();
      ctx.moveTo(0, level);
      ctx.bezierCurveTo(tip * 0.35, level - tall * 0.12, tip * 0.7, level + tall * 0.12, tip, y + half + sway);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // It is round: lit from above, dark below.
    const round = ctx.createLinearGradient(0, y, 0, y + tall);
    for (const [at, tone] of [[0, '255 255 255 / .05'], [0.2, '255 255 255 / .3'], [0.42, '255 255 255 / 0'], [0.6, '0 0 0 / 0'], [1, '0 0 0 / .36']]) round.addColorStop(at, `rgb(${tone})`);
    ctx.fillStyle = round;
    ctx.fillRect(0, y, tip, tall);
    if (long > tall) {
      const [x, r] = [tip - half * 1.15, tall * 0.46];
      const light = ctx.createRadialGradient(x, y + tall * 0.3, 0, x, y + tall * 0.3, r);
      light.addColorStop(0, 'rgb(255 255 255 / .62)');
      light.addColorStop(0.3, 'rgb(255 255 255 / .16)');
      light.addColorStop(1, 'rgb(255 255 255 / 0)');
      ctx.fillStyle = light;
      ctx.fillRect(x - r, y, r * 2, tall);
    }
    ctx.restore();
    return tip;
  }
}

export class Race {
  constructor(host, { repos, overtakes, onplay, onlead }) {
    this.run = new Run(repos, overtakes);
    this.onplay = onplay;
    this.onlead = onlead;
    this.speed = 1;
    if (reducedMotion()) this.run.seek(this.run.to);
    host.classList.add('race');
    const { from, to } = this.run;
    host.innerHTML = html`<div class="reading"><div><p class="figure"></p><p class="note" role="status"></p></div>
      <div class="slip" role="group" aria-label="Speed" data-slip="speed"><button type="button" value="1" aria-pressed="true">1x</button><button type="button" value="3" aria-pressed="false">3x</button><i aria-hidden="true"></i></div></div>
      <div class="track"><canvas class="under" aria-hidden="true"></canvas><canvas class="over" aria-hidden="true"></canvas><p class="unseen" role="status"></p></div>
      <div class="scrub"><input type="range" min="${from}" max="${to}" step="1" aria-label="Date">${overtakes.map((o) => html`<i style="left:calc(7px + (100% - 14px) * ${((o.day + 1 - from) / (to - from)).toFixed(4)})"></i>`)}<span class="peek" aria-hidden="true"></span></div>`;
    this.$ = (s) => host.querySelector(s);
    this.under = this.$('canvas');
    this.canvas = this.$('.over');
    this.range = this.$('input');
    this.range.oninput = () => { const day = this.snap(+this.range.value); this.pause(); this.seek(day); };
    this.listen();
    this.resizer = new ResizeObserver(() => this.measure());
    this.resizer.observe(this.$('.track'));
    this.slab = new Slab(this.$('.track'), { heat: 0.7, clear: () => 26, more: (put) => this.pour(put), onwet: () => { host.classList.add('bled'); this.wet = []; this.paint(); } });
    this.onTheme = () => this.measure(true);
    document.addEventListener('themechange', this.onTheme);
    document.fonts?.ready.then(() => { if (!this.gone) this.paint(); });
    this.onHide = () => { if (document.hidden) this.pause(); };
    document.addEventListener('visibilitychange', this.onHide);
    this.measure(true);
    if (!reducedMotion()) {
      this.waits = true; // plays once it is in view, and goes on when it comes back
      this.watcher = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && this.waits) { this.waits = false; this.play(); }
        if (!entry.isIntersecting && this.playing) { this.pause(); this.waits = true; }
      }, { threshold: 0.3 });
      this.watcher.observe(host);
    }
  }

  measure(force) {
    const width = this.under.clientWidth;
    if (!width || (width === this.width && !force)) return;
    this.width = width;
    this.lane = width < 560 ? 66 : 76;
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    const height = SCALE + this.lane * this.run.repos.length;
    for (const canvas of [this.under, this.canvas]) { canvas.width = width * this.ratio; canvas.height = height * this.ratio; canvas.style.height = `${height}px`; }
    this.colors = colors(this.canvas);
    this.paint();
  }

  /** The day of an overtake, when a day lies as close to one as a pointer can tell. */
  snap(day) {
    const near = ((this.run.to - this.run.from) / Math.max(200, this.width)) * 6;
    const passed = this.overtakeAt(day, near);
    return passed ? passed.day + 1 : day;
  }
  overtakeAt(day, near) { return this.run.overtakes.filter((o) => Math.abs(o.day + 1 - day) < near).sort((a, b) => Math.abs(a.day + 1 - day) - Math.abs(b.day + 1 - day))[0]; }

  listen() {
    const scrub = this.$('.scrub');
    const peek = this.$('.peek');
    const marks = [...scrub.querySelectorAll('i')];
    // Over the line of time: which month that would be, or who passed whom there.
    scrub.onpointermove = (e) => {
      if (e.pointerType !== 'mouse') return;
      const { run } = this;
      const box = this.range.getBoundingClientRect();
      const share = clamp((e.clientX - box.left - 7) / (box.width - 14), 0, 1);
      const day = this.snap(run.from + share * (run.to - run.from));
      const passed = run.overtakes.find((o) => o.day + 1 === day);
      peek.textContent = passed ? `${run.words(passed)}, ${monthYear(passed.day)}` : monthYear(Math.max(run.from, day - 1));
      marks.forEach((mark, i) => mark.classList.toggle('near', run.overtakes[i] === passed));
      const x = 7 + ((day - run.from) / (run.to - run.from)) * (box.width - 14);
      peek.style.transform = `translateX(${clamp(x - peek.offsetWidth / 2, 0, box.width - peek.offsetWidth).toFixed(1)}px)`;
      scrub.classList.add('peeking');
    };
    scrub.onpointerleave = () => { scrub.classList.remove('peeking'); for (const mark of marks) mark.classList.remove('near'); };
    // Over a lane: the others step back, and the words above are about this one.
    const { canvas } = this;
    canvas.onpointermove = (e) => {
      if (e.pointerType !== 'mouse') return;
      const row = Math.floor((e.clientY - canvas.getBoundingClientRect().top - SCALE) / this.lane);
      const i = this.run.slots.findIndex((slot) => Math.round(slot) === row);
      this.look(i < 0 ? null : i);
    };
    canvas.onpointerleave = () => this.look(null);
    canvas.onclick = () => { if (!reducedMotion()) this.toggle(); };
    this.onKey = (e) => {
      if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey || reducedMotion() || e.target.closest?.('button, a, input, textarea, dialog')) return;
      e.preventDefault();
      this.toggle();
    };
    document.addEventListener('keydown', this.onKey);
  }

  /** Lights one lane, by its place among the repositories, or none. */
  look(i) { if (i === this.run.hover) return; this.run.hover = i; if (!this.playing) this.paint(); }

  /** What the line under the date says. */
  words() {
    const { run } = this;
    const order = run.standings().sort((a, b) => b.stars - a.stars || a.i - b.i);
    const [first, second] = order;
    if (run.hover != null) {
      const at = order.findIndex((s) => s.i === run.hover);
      const own = order[at];
      if (own.out) return `${run.names[own.i]} has no stars yet`;
      const gap = at ? `${number(order[0].stars - own.stars)} behind ${run.names[first.i]}` : `${number(own.stars - second.stars)} ahead of ${run.names[second.i]}`;
      return `${run.names[own.i]}: ${gap}, +${number(own.pace / 2)} a week`;
    }
    if (run.called) return `${run.words(run.called)}, ${longDate(run.called.day)}`;
    return run.day >= run.to ? `${run.names[first.i]} is ahead by ${plural(first.stars - second.stars, 'star')}` : `${run.names[first.i]} leads`;
  }

  toggle() { this.waits = false; if (this.playing) this.pause(); else this.play(); }

  play() {
    if (this.playing || this.gone) return;
    if (this.run.day >= this.run.to) this.run.seek(this.run.from);
    this.playing = true;
    this.onplay?.(true);
    let before = 0;
    const step = (now) => {
      if (!this.playing) return;
      const seconds = Math.min(0.05, before ? (now - before) / 1000 : 0);
      before = now;
      const more = this.run.advance(seconds, this.speed);
      this.paint();
      if (more) this.frame = requestAnimationFrame(step); else this.pause();
    };
    this.frame = requestAnimationFrame(step);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    if (this.gone) return;
    this.onplay?.(false);
    this.run.grain = this.run.density(this.run.standings()); // at rest a bar shows its true speed
    this.paint();
    this.tell();
  }

  /** The standings in words, for those who can't see the bars. Told at rest, not on every frame. */
  tell() {
    const order = this.run.standings().filter((s) => !s.out).sort((a, b) => b.stars - a.stars);
    this.$('.unseen').textContent = `${longDate(this.run.shown)}: ${order.map((s) => `${this.run.repos[s.i].repo} ${number(s.stars)}`).join(', ')}.`;
  }

  seek(day) { this.waits = false; this.run.seek(day); this.paint(); this.tell(); }

  paint() {
    if (!this.width) return;
    const { run } = this;
    const [under, over] = [this.under, this.canvas].map((canvas) => {
      const ctx = canvas.getContext('2d');
      ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      ctx.clearRect(0, 0, this.width, SCALE + this.lane * run.repos.length);
      return ctx;
    });
    if (this.wet) this.wet = [];
    run.draw(over, this.width, this.lane, this.colors, { whole: this.width >= 560, under, wet: this.wet });
    if (this.wet) this.slab.stir();
    const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    put(this.$('.figure'), monthYear(run.shown));
    put(this.$('.note'), this.words());
    this.$('.note').classList.toggle('hot', Boolean(run.called) && run.hover == null);
    const ahead = run.standings().reduce((a, b) => (b.stars > a.stars ? b : a)).i;
    if (ahead !== this.ahead) { this.ahead = ahead; this.onlead?.(run.repos[ahead].repo); }
    this.range.value = run.day;
    this.range.style.setProperty('--done', `${((run.day - run.from) / (run.to - run.from)) * 100}%`);
    this.range.setAttribute('aria-valuetext', longDate(run.shown));
  }

  /** Hands the bars to the blood on the block, each in its color and the leader in red. */
  pour(put) {
    if (!this.wet?.length) return;
    const { colors: c, under } = this;
    const [red, ground] = [rgb(c.red), rgb(c.panel)];
    const [dx, dy] = [under.offsetLeft, under.offsetTop];
    for (const { i, heat, quiet, along = 1, stroke: [x, y, r, to_x, to_y, to_r] } of this.wet) {
      const own = rgb(c.tones[i % c.tones.length]);
      // Red comes in from the head when it takes the lead.
      const hot = clamp(heat * 2 - (1 - along), 0, 1);
      put([x + dx, y + dy, r, to_x + dx, to_y + dy, to_r], own.map((v, k) => ground[k] + ((v + (red[k] - v) * hot) - ground[k]) * quiet));
    }
  }

  destroy() {
    this.pause();
    this.gone = true;
    this.slab.destroy();
    this.resizer.disconnect();
    this.watcher?.disconnect();
    document.removeEventListener('themechange', this.onTheme);
    document.removeEventListener('visibilitychange', this.onHide);
    document.removeEventListener('keydown', this.onKey);
  }
}

/* The video */

const FILM = { width: 1280, height: 720, scale: 1.5, seconds: 13, rest: 1.6 };
const KINDS = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/** The kind of video this browser can write, or null. */
export const filmKind = () => (globalThis.MediaRecorder && HTMLCanvasElement.prototype.captureStream ? KINDS.find((kind) => MediaRecorder.isTypeSupported(kind)) ?? null : null);

/** Films the race onto `canvas` as it goes and answers the video. It takes as long as the video lasts. */
export async function film(canvas, repos, overtakes, { site, onprogress, signal }) {
  await document.fonts?.ready;
  const run = new Run(repos, overtakes);
  const c = colors(document.documentElement);
  const { width, height, scale } = FILM;
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d', { alpha: false });
  const speed = Math.max(1.4, (LENGTH + overtakes.length * SLOW) / FILM.seconds);
  const side = 72;
  const lane = Math.min(150, Math.floor((height - 290 - SCALE) / repos.length));
  const paint = () => {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = c.panel;
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = c.mute;
    ctx.font = `400 22px ${c.font}`;
    ctx.fillText('GitHub stars', side, 82);
    ctx.fillStyle = c.ink;
    ctx.font = `500 76px ${c.font}`;
    ctx.fillText(monthYear(run.shown), side - 4, 158);
    if (run.called) { ctx.fillStyle = c.red; ctx.textAlign = 'right'; ctx.font = `500 28px ${c.font}`; ctx.fillText(run.words(run.called), width - side, 154); }
    ctx.save();
    ctx.translate(side, 208);
    run.draw(ctx, width - side * 2, lane, c, { size: lane > 80 ? 26 : 20 });
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.fillStyle = c.mute;
    ctx.font = `400 16px ${c.mono}`;
    ctx.fillText(site, side, height - 36);
    ctx.textAlign = 'right';
    ctx.fillText(`stars up to ${longDate(run.to - 1)}`, width - side, height - 36);
  };
  paint();
  const type = filmKind();
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 5_000_000 });
  const parts = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  // Behind another tab nothing is drawn, so the film waits as well.
  const hide = () => { if (recorder.state !== 'inactive') { if (document.hidden) recorder.pause(); else recorder.resume(); } };
  document.addEventListener('visibilitychange', hide);
  try {
    recorder.start(500);
    let rest = 0;
    let before = 0;
    await new Promise((done, stop) => {
      signal.addEventListener('abort', () => stop(signal.reason), { once: true });
      recorder.onerror = (e) => stop(e.error ?? new Error('recording failed'));
      const step = (now) => {
        if (signal.aborted) return;
        const seconds = before ? Math.min(0.05, (now - before) / 1000) : 0;
        before = now;
        if (!run.advance(seconds, speed)) rest += seconds;
        paint();
        onprogress((run.day - run.from) / (run.to - run.from));
        if (rest > FILM.rest) done(); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await new Promise((done) => { recorder.onstop = done; recorder.stop(); });
  } finally {
    document.removeEventListener('visibilitychange', hide);
    if (recorder.state !== 'inactive') recorder.stop();
  }
  const kind = type.split(';')[0];
  return { blob: new Blob(parts, { type: kind }), file: kind === 'video/mp4' ? 'mp4' : 'webm' };
}

export const filmSize = (bytes) => (bytes < 1e6 ? plural(Math.round(bytes / 1000), 'KB').replace(/KBs$/, 'KB') : `${(bytes / 1e6).toFixed(1)} MB`);
