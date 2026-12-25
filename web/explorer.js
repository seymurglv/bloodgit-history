// The chart one explores: one line is lit, the others stay quiet. Drag to zoom, click a day to hold it, play to watch it grow.
import { DAY, shortDate, longDate, fullDate, monthYear, dateRange, number, plural, compact, reducedMotion, shortNames, html, slide, starsAt } from './util.js';
import { rgb } from './wet.js';

const LEAST = 7; // days one can zoom in to
const EASE = 9; // how fast every moving number closes in on its goal, per second
const PLAY_SECONDS = 11;
const PHONE = 640;
const HINT = matchMedia('(hover: none)').matches ? 'Tap a day to hold it, pinch to zoom' : 'Drag to zoom, click a day to hold it';
const TONES = 5; // a colour for each line, for when it is not the lit one

/** Colours come from the stylesheet, so both themes have one source. */
export function colors(el) {
  const css = getComputedStyle(el);
  const get = (name) => css.getPropertyValue(name).trim();
  return { ink: get('--ink'), mute: get('--mute'), line: get('--line'), axis: get('--axis'), panel: get('--bg'), red: get('--red'), vein: get('--vein'), tones: Array.from({ length: TONES }, (_, i) => get(`--tone-${i + 1}`)), font: get('--font'), mono: get('--mono') };
}

const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const mix = (a, b, t) => a + (b - a) * t;
const lengthOf = (repo) => repo.daily.length;

/** Round numbers for an axis that covers low..high. */
function roundSteps(low, high, count) {
  const rough = (high - low) / count || 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough));
  const steps = [];
  for (let v = Math.ceil(low / step) * step; v <= high + step * 0.001; v += step) steps.push(v);
  return { step, steps };
}

const MONTHS = [1, 2, 3, 6, 12, 24, 60];
/** Places for dates on the axis: whole days, months or years, whichever leaves room for the words. */
function dateTicks(from, to, most) {
  const span = to - from;
  const ticks = [];
  if (span / most < 16) {
    const step = [1, 2, 7, 14].find((s) => span / s <= most) ?? 14;
    for (let day = Math.ceil(from / step) * step; day <= to; day += step) ticks.push([day, shortDate(day)]);
    return ticks;
  }
  const step = MONTHS.find((m) => span / (m * 30.4) <= most) ?? 120;
  const at = new Date(from * DAY);
  let month = at.getUTCFullYear() * 12 + at.getUTCMonth();
  month = Math.ceil(month / step) * step;
  for (; ; month += step) {
    const day = Date.UTC(Math.floor(month / 12), month % 12, 1) / DAY;
    if (day > to) return ticks;
    if (day >= from) ticks.push([day, month % 12 === 0 ? String(month / 12) : step >= 12 ? '' : monthYear(day).slice(0, 3)]);
  }
}

const PERIODS = [['all', 'All'], ['365', '1y'], ['90', '90d'], ['30', '30d']];

export class Explorer {
  /** `options`: repos with sums, overtakes, lead (the lit one), align, scale, mode, from, to, onchange, onremove, linked. */
  constructor(host, options) {
    this.host = host;
    this.options = { align: 'date', scale: 'linear', mode: 'total', ...options };
    this.items = [];
    this.ticks = new Map();
    this.sparks = [];
    this.pointers = new Map();
    this.dateWide = 90;
    this.build();
    this.colors = colors(host);
    this.now = null; // the numbers on the screen; `goal` is where they are heading
    this.liquid = null; // the drops, once they are loaded
    this.setRepos(options.repos, options.overtakes ?? [], { from: options.from, to: options.to });
    this.measure();
    this.seen = new ResizeObserver(() => this.measure());
    this.seen.observe(host);
    this.recolor = () => { this.colors = colors(this.host); this.mapKey = ''; this.wake(); };
    document.addEventListener('themechange', this.recolor);
    document.fonts?.ready.then(() => this.wake());
  }

  build() {
    this.host.classList.add('explorer');
    this.host.innerHTML = html`<div class="reading"><div><p class="lead-name"></p><p class="what"></p><p class="figure" aria-live="off"></p><p class="note"><span data-note></span><button type="button" class="quiet" data-near hidden>Closer</button><button type="button" class="quiet" data-free hidden>Let go</button></p></div>
        <div class="slip" role="group" aria-label="Period" data-periods>${PERIODS.map(([value, text]) => html`<button type="button" value="${value}">${text}</button>`)}<i aria-hidden="true"></i></div></div>
      <div class="stage"><canvas tabindex="0" role="img" aria-describedby="stage-help"></canvas><div class="flags"></div><i class="pulse" aria-hidden="true"></i><span class="date" aria-hidden="true" hidden></span></div>
      <div class="ends"></div>
      <div class="map"><canvas aria-hidden="true"></canvas><div class="lens"><button type="button" data-edge="from" aria-label="Start of the period"></button><button type="button" data-edge="to" aria-label="End of the period"></button></div></div>
      <p class="hint"><span id="stage-help">${HINT}</span><button type="button" class="quiet" data-reset hidden>Show everything</button></p><p class="unseen" role="status"></p>`;
    const find = (selector) => this.host.querySelector(selector);
    this.name = find('.lead-name');
    this.what = find('.what');
    this.figure = find('.figure');
    this.note = find('[data-note]');
    this.nearer = find('[data-near]');
    this.free = find('[data-free]');
    this.periods = find('[data-periods]');
    this.stage = find('.stage');
    this.canvas = find('.stage canvas');
    this.flags = find('.flags');
    this.pulse = find('.pulse');
    this.date = find('.date');
    this.endsHost = find('.ends');
    this.map = find('.map');
    this.mapCanvas = find('.map canvas');
    this.lens = find('.lens');
    this.reset = find('[data-reset]');
    this.live = find('[role="status"]');
    this.periods.onclick = (e) => { const button = e.target.closest('button'); if (button) this.period(button.value); };
    this.reset.onclick = () => this.fly(null);
    this.free.onclick = () => { this.unpin(); this.canvas.focus({ preventScroll: true }); };
    this.nearer.onclick = () => { const day = this.pinned; this.fly(day - 15, day + 16); this.pin(day); };
    this.endsHost.addEventListener('click', (e) => {
      const drop = e.target.closest('[data-off]');
      if (drop) { this.options.onremove?.(drop.dataset.off); return; }
      const name = e.target.closest('[data-end]')?.dataset.end;
      if (name) this.light(name);
    });
    for (const type of ['pointerover', 'pointerleave']) this.endsHost.addEventListener(type, (e) => { if (e.pointerType === 'mouse') this.setHover(type === 'pointerover' ? e.target.closest('[data-end]')?.dataset.end ?? null : null); });
    this.listen();
    this.listenMap();
  }

  /* What is shown */

  /** The repository in red: the one under the pointer, else the chosen one. While playing, whichever is ahead. */
  get lead() {
    if (this.playing?.first) return this.playing.first;
    const lit = this.hovered ?? this.options.lead;
    return this.repos.find((repo) => repo.repo === lit) ?? this.repos.find((repo) => repo.repo === this.options.lead) ?? this.repos[0];
  }
  /** The colour of a line at rest, as the stylesheet calls it. */
  toneOf(name) { return `var(--tone-${(this.items.find((item) => item.repo.repo === name)?.tone ?? 0) + 1})`; }
  itemOf(repo) { return this.items.find((item) => item.repo === repo); }

  setRepos(repos, overtakes = [], { from, to } = {}) {
    this.gather();
    this.stop(true);
    this.unpin();
    const before = new Map(this.items.map((item) => [item.repo.repo, item]));
    const kept = repos.map((repo) => {
      const old = before.get(repo.repo);
      before.delete(repo.repo);
      return old ? Object.assign(old, { repo, wanted: 1 }) : { repo, wanted: 1, alpha: 0, heat: 0, drawn: reducedMotion() ? 1 : 0, label: null };
    });
    for (const item of before.values()) item.wanted = 0;
    this.items = [...before.values(), ...kept];
    this.repos = repos;
    this.names = shortNames(repos.map((r) => r.repo));
    this.overtakes = overtakes;
    this.hovered = null;
    if (!repos.some((repo) => repo.repo === this.options.lead)) this.options.lead = repos[0]?.repo;
    for (const item of kept) item.tone ??= Array.from({ length: TONES }, (_, i) => i).find((tone) => !kept.some((other) => other.tone === tone)) ?? 0; // a line keeps its colour as long as it is here
    this.canvas.setAttribute('aria-label', repos.length ? `Chart of GitHub stars: ${repos.map((r) => `${r.repo}, ${plural(r.total, 'star')}`).join('; ')}. Arrow keys move along the days, Enter holds one.` : 'Empty chart');
    if (repos.length < 2) this.options.align = 'date';
    this.host.classList.toggle('alone', repos.length === 1);
    const full = this.extent();
    this.setView(from ?? full.a, to ?? full.b);
    this.makeEnds();
    this.makeFlags();
    this.read(true);
    this.wake();
  }

  set(options) {
    this.gather();
    this.stop(true);
    const aligned = this.options.align;
    Object.assign(this.options, options);
    this.unpin();
    if (this.options.align !== aligned) { const full = this.extent(); this.setView(full.a, full.b); }
    this.aim();
    this.read(true);
    this.wake();
    this.tell();
  }

  /** Lights a repository and leaves it lit. */
  light(name) {
    this.options.lead = name;
    this.hovered = null;
    this.makeFlags();
    this.read(true);
    this.wake();
    this.tell();
  }

  tell() {
    const full = this.extent();
    const whole = this.goal.a <= full.a && this.goal.b >= full.b;
    const { align, scale, mode, lead } = this.options;
    this.options.onchange?.({ align, scale, mode, lead, from: whole ? null : Math.round(this.goal.a), to: whole ? null : Math.round(this.goal.b) });
  }

  extent() {
    if (!this.repos.length) return { a: 0, b: 1 };
    if (this.options.align === 'start') return { a: 0, b: Math.max(...this.repos.map(lengthOf), 1) };
    return { a: Math.min(...this.repos.map((r) => r.start)), b: Math.max(...this.repos.map((r) => r.start + lengthOf(r))) };
  }

  period(days) {
    const full = this.extent();
    this.unpin();
    if (days === 'all') this.fly(null); else this.fly(full.b - Number(days), full.b);
  }

  /** Moves the view to a period; without one, to everything. */
  fly(from, to) {
    this.gather();
    this.stop(true);
    const full = this.extent();
    this.setView(from ?? full.a, from == null ? full.b : to);
    this.read(true);
    this.wake();
    this.tell();
  }

  setView(from, to) {
    const full = this.extent();
    const span = clamp(to - from, Math.min(LEAST, full.b - full.a), full.b - full.a);
    const a = clamp(from, full.a, full.b - span);
    this.goal = { ...this.goal, a, b: a + span };
    this.aim();
    this.press();
  }

  /** Shows which period the view is, if it is one of the four. */
  press() {
    const full = this.extent();
    const span = this.goal.b - this.goal.a;
    const whole = span >= full.b - full.a - 0.5;
    const range = whole ? 'all' : Math.abs(this.goal.b - full.b) < 1 ? String(Math.round(span)) : '';
    const buttons = [...this.periods.querySelectorAll('button')];
    for (const button of buttons) {
      button.setAttribute('aria-pressed', button.value === range);
      button.hidden = button.value !== 'all' && Number(button.value) >= full.b - full.a;
    }
    this.periods.hidden = buttons.filter((button) => !button.hidden).length < 2;
    glide(this.periods);
    this.reset.hidden = whole;
    this.host.classList.toggle('zoomed', !whole && !this.playing);
  }

  /** Works out where every number should end up for the view that is wanted. */
  aim() {
    const { a, b } = this.goal;
    const span = b - a;
    const wide = this.width || 900;
    this.goal.average = Math.max(1, [1, 7, 30, 90].find((days) => days >= (span / wide) * 2.2) ?? 90);
    this.goal.aligned = this.options.align === 'start' ? 1 : 0;
    this.goal.log = this.options.scale === 'log' ? 1 : 0;
    this.goal.daily = this.options.mode === 'daily' ? 1 : 0;
    const total = [Infinity, 0];
    const daily = [Infinity, 0];
    const count = 420;
    for (const repo of this.repos) {
      const shift = this.goal.aligned ? 0 : repo.start;
      for (let i = 0; i <= count; i++) {
        const day = a + (span * i) / count - shift;
        if (day < 0 || day > lengthOf(repo) + 0.01) continue;
        const sum = starsAt(repo, day);
        const pace = this.pace(repo, day, this.goal.average);
        total[0] = Math.min(total[0], sum); total[1] = Math.max(total[1], sum);
        daily[0] = Math.min(daily[0], pace); daily[1] = Math.max(daily[1], pace);
      }
    }
    if (total[0] === Infinity) total[0] = daily[0] = 0;
    const room = 1.07;
    // Close up, a big total would be a flat line. The axis then begins above zero, as its numbers say.
    const flat = total[0] > total[1] * 0.55;
    const spare = (total[1] - total[0]) * 0.12;
    this.goal.totalLow = flat ? total[0] - spare : 0;
    this.goal.totalHigh = Math.max(4, flat ? total[1] + spare : total[1] * room);
    this.goal.dailyHigh = Math.max(4, daily[1] * room);
    this.goal.totalFloor = Math.max(1, flat ? this.goal.totalLow : Math.min(total[0], total[1] / 1000));
    this.goal.dailyFloor = Math.max(0.5, Math.min(daily[0], daily[1] / 300));
    if (!this.now) this.now = { ...this.goal };
  }

  /** Stars a day around a moment, averaged over `days`. */
  pace(repo, day, days) {
    const from = Math.max(0, day - days / 2);
    const to = Math.min(lengthOf(repo), day + days / 2);
    return to > from ? (starsAt(repo, to) - starsAt(repo, from)) / (to - from) : 0;
  }

  /* Moving */

  wake() {
    if (this.frame || this.gone || !this.width) return;
    this.last = null;
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  tick(time) {
    this.frame = 0;
    if (this.gone) return;
    const seconds = Math.min(0.05, this.last ? (time - this.last) / 1000 : 0.016);
    this.last = time;
    let busy = false;
    if (this.playing) { this.advance(seconds); busy = true; }
    const near = reducedMotion() ? 1 : 1 - Math.exp(-seconds * EASE);
    const { now, goal } = this;
    const small = { a: 0.02, b: 0.02, average: 0.05, aligned: 0.001, log: 0.002, daily: 0.002 };
    for (const key of Object.keys(goal)) {
      const left = goal[key] - now[key];
      const enough = small[key] ?? Math.abs(goal[key]) * 0.0005;
      if (Math.abs(left) <= enough) now[key] = goal[key]; else { now[key] += left * near; busy = true; }
    }
    const { lead } = this;
    for (const item of this.items) {
      for (const [key, to] of [['alpha', item.wanted], ['heat', item.repo === lead ? 1 : 0]]) {
        const left = to - item[key];
        if (Math.abs(left) < 0.01) item[key] = to; else { item[key] += left * near; busy = true; }
      }
      if (item.drawn < 1) { item.drawn = Math.min(1, item.drawn + seconds / 0.9); busy = true; }
    }
    this.items = this.items.filter((item) => item.wanted || item.alpha > 0.01);
    if (this.pinned != null && this.drip < 1) { this.drip = Math.min(1, this.drip + seconds / 0.55); busy = true; if (this.drip === 1) this.splash(); }
    for (const spark of this.sparks) { spark.age += seconds; spark.vy += 620 * seconds; spark.x += spark.vx * seconds; spark.y += spark.vy * seconds; }
    this.sparks = this.sparks.filter((spark) => spark.age < spark.life);
    if (this.sparks.length) busy = true;
    if (this.paint(near)) busy = true;
    if (busy) this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  measure() {
    const width = this.stage.clientWidth;
    if (!width) return;
    const height = this.stage.clientHeight;
    const ratio = Math.min(3, devicePixelRatio || 1);
    if (width === this.width && height === this.height && ratio === this.ratio) return;
    Object.assign(this, { width, height, ratio });
    this.host.classList.toggle('slim', width < PHONE);
    for (const canvas of [this.canvas, this.mapCanvas]) {
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
    }
    this.aim();
    glide(this.periods);
    this.paint(1);
    this.wake();
  }

  /* Places */

  frameOf(width = this.width, height = this.height) {
    const phone = width < PHONE;
    return { phone, left: phone ? 36 : 44, right: width - (phone ? 10 : this.aside ?? 176), top: 14, bottom: height - 30 };
  }

  placer(box) {
    const { now } = this;
    const x = (day) => box.left + ((day - now.a) / (now.b - now.a)) * (box.right - box.left);
    const level = (v, low, high, floor) => {
      const plain = (v - low) / (high - low || 1);
      if (!now.log) return plain;
      const steep = (Math.log(Math.max(v, floor)) - Math.log(floor)) / (Math.log(high) - Math.log(floor) || 1);
      return mix(plain, steep, now.log);
    };
    const y = (part) => box.bottom - part * (box.bottom - box.top);
    return {
      x, day: (px) => now.a + ((px - box.left) / (box.right - box.left)) * (now.b - now.a),
      total: (v) => y(level(v, now.totalLow, now.totalHigh, now.totalFloor)),
      daily: (v) => y(level(v, 0, now.dailyHigh, now.dailyFloor)),
    };
  }

  /** The first day of a repository on the axis: its date, or zero when all start together. */
  shift(repo) { return repo.start * (1 - this.now.aligned); }

  heightOf(repo, place, day) {
    const { daily, average } = this.now;
    const total = daily < 1 ? place.total(starsAt(repo, day)) : 0;
    const pace = daily > 0 ? place.daily(this.pace(repo, day, average)) : 0;
    return mix(total, pace, daily);
  }

  /* Drawing */

  paint(near = 1) {
    if (!this.width) return false;
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    const box = this.box = this.frameOf();
    this.place = this.placer(box);
    let moving = this.drawAxes(ctx, box, near);
    this.drawLines(ctx, box);
    this.drawBrush(ctx, box);
    this.drawCursor(ctx, box);
    this.drawSparks(ctx);
    if (this.placeEnds(box, near)) moving = true;
    this.placeFlags(box);
    this.placeDate(box);
    this.paintMap();
    this.liquid?.sync();
    return moving;
  }

  drawAxes(ctx, box, near) {
    const { now, goal, place, colors: c } = this;
    const wanted = new Map();
    const high = goal.daily ? goal.dailyHigh : goal.totalHigh;
    const low = goal.daily ? 0 : goal.totalLow;
    const kind = goal.daily ? 'daily' : 'total';
    if (goal.log) {
      const floor = goal.daily ? goal.dailyFloor : goal.totalFloor;
      let steps = [];
      for (let power = 10 ** Math.floor(Math.log10(floor)); power <= high; power *= 10) for (const m of high / floor < 60 ? [1, 2, 5] : [1]) if (power * m >= floor && power * m <= high) steps.push(power * m);
      if (steps.length < 2) steps = roundSteps(floor, high, 4).steps;
      for (const v of steps) wanted.set(`y${kind}${v}`, { kind, v, text: compact(v) });
    } else {
      const { steps } = roundSteps(low, high, box.phone ? 4 : 5);
      const fine = steps.length > 1 && compact(steps[0]) === compact(steps[1]);
      for (const v of steps) wanted.set(`y${kind}${v}`, { kind, v, text: fine ? number(v) : compact(v) });
    }
    const most = Math.max(2, Math.floor((box.right - box.left) / (box.phone ? 62 : 84)));
    if (goal.aligned) {
      const { steps } = roundSteps(goal.a, goal.b, most);
      for (const v of steps) wanted.set(`x${v}+`, { kind: 'x', v, text: v && goal.b > 900 && v % 365 === 0 ? plural(v / 365, 'year') : v ? `day ${number(v)}` : 'day 1' });
    } else for (const [v, text] of dateTicks(goal.a, goal.b, most)) wanted.set(`x${v}${text}`, { kind: 'x', v, text });
    let moving = false;
    for (const [key, tick] of wanted) if (!this.ticks.has(key)) this.ticks.set(key, { ...tick, alpha: this.ticks.size && !reducedMotion() ? 0 : 1 });
    ctx.font = `400 11px ${c.mono}`;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (const [key, tick] of this.ticks) {
      const to = wanted.has(key) ? 1 : 0;
      if (Math.abs(to - tick.alpha) < 0.02) tick.alpha = to; else { tick.alpha += (to - tick.alpha) * near; moving = true; }
      if (!tick.alpha) { this.ticks.delete(key); continue; }
      if (tick.kind === 'x') {
        const x = place.x(tick.v);
        if (x < box.left - 1 || x > box.right + 1) continue;
        ctx.globalAlpha = tick.alpha;
        ctx.fillStyle = c.mute;
        const half = ctx.measureText(tick.text).width / 2;
        const at = clamp(x, box.left + half - 8, Math.max(box.right - half, box.left + half));
        const day = this.brush ? null : this.pinned ?? this.cursor;
        if (day != null && Math.abs(at - place.x(day + 0.5)) < half + this.dateWide / 2 + 6) continue; // the chosen date stands there
        ctx.textAlign = 'center';
        ctx.fillText(tick.text, at, box.bottom + 17);
        continue;
      }
      const y = Math.round(place[tick.kind](tick.v)) + 0.5;
      if (y < box.top - 12 || y > box.bottom + 2) continue;
      ctx.globalAlpha = tick.alpha;
      if (tick.v === 0) { ctx.strokeStyle = c.line; ctx.beginPath(); ctx.moveTo(box.left, y); ctx.lineTo(box.right, y); ctx.stroke(); }
      ctx.fillStyle = c.mute;
      ctx.textAlign = 'right';
      ctx.fillText(tick.text, box.left - 9, y);
    }
    ctx.globalAlpha = 1;
    return moving || now.a !== goal.a;
  }

  /** How far to the right the lines go: the head while playing, else everything. */
  get head() { return this.playing ? this.playing.at : Infinity; }

  trace(ctx, repo, box, from, to) {
    const shift = this.shift(repo);
    const start = Math.max(box.left - 2, this.place.x(Math.max(from, shift)));
    const end = Math.min(box.right + 1, this.place.x(Math.min(to, shift + lengthOf(repo), this.head)));
    if (end <= start) return null;
    ctx.beginPath();
    let y = 0;
    for (let x = start; ; x = Math.min(end, x + 1.5)) {
      y = this.heightOf(repo, this.place, this.place.day(x) - shift);
      if (x === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      if (x >= end) break;
    }
    return { start, end, y };
  }

  drawLines(ctx, box) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.left - 1, 0, box.right - box.left + 8, box.bottom + 1);
    ctx.clip();
    ctx.lineJoin = ctx.lineCap = 'round';
    const { red, tones } = this.colors;
    for (const item of [...this.items].sort((a, b) => a.heat - b.heat)) {
      const { repo } = item;
      ctx.save();
      if (item.drawn < 1) { // a new line runs in from the left
        const t = 1 - (1 - item.drawn) ** 3;
        ctx.beginPath(); ctx.rect(box.left - 4, 0, (box.right - box.left + 16) * t, this.height); ctx.clip();
      }
      item.end = this.trace(ctx, repo, box, -Infinity, Infinity);
      if (item.end) {
        if (item.heat < 1) { 
          ctx.globalAlpha = item.alpha * (1 - item.heat) * 0.6; // an edge that parts it from the ink
          ctx.strokeStyle = this.colors.panel;
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.globalAlpha = item.alpha * (1 - item.heat);
          ctx.strokeStyle = tones[item.tone];
          ctx.lineWidth = 1.75;
          ctx.stroke();
        }
        if (item.heat > 0) {
          ctx.globalAlpha = item.alpha * item.heat;
          ctx.strokeStyle = red;
          ctx.lineWidth = 2.25;
          ctx.stroke();
          this.drawShade(ctx, box, item);
          if (this.now.daily < 1 && this.now.b - this.now.a > 40) { // the days that made it stand out
            ctx.globalAlpha = item.alpha * item.heat * (1 - this.now.daily);
            ctx.lineWidth = 6;
            for (const jump of repo.jumps) if (this.trace(ctx, repo, box, this.shift(repo) + jump.from - repo.start, this.shift(repo) + jump.to + 1 - repo.start)) ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    ctx.restore();
    // Where history goes on outside the view, the lines come out of nothing and go back to it.
    const full = this.extent();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (const [on, at, way] of [[this.now.a > full.a + 0.5, box.left, 1], [this.now.b < full.b - 0.5 && !this.playing, box.right, -1]]) if (on) {
      const fade = ctx.createLinearGradient(at, 0, at + 56 * way, 0);
      fade.addColorStop(0, 'rgb(0 0 0 / 1)');
      fade.addColorStop(1, 'rgb(0 0 0 / 0)');
      ctx.fillStyle = fade;
      ctx.fillRect(way > 0 ? at - 1 : at - 56, 0, 57, box.bottom - 1);
    }
    ctx.restore();
  }

  /** Under the lit line: the ink, or where there is none a shade that fades towards the floor. */
  drawShade(ctx, box, item) {
    if (this.liquid) return;
    const { repo } = item;
    const { start, end } = item.end;
    ctx.save();
    this.trace(ctx, repo, box, -Infinity, Infinity);
    ctx.lineTo(end, box.bottom);
    ctx.lineTo(start, box.bottom);
    ctx.closePath();
    const shade = ctx.createLinearGradient(0, box.top, 0, box.bottom);
    const red = rgb(this.colors.red).map((v) => Math.round(v * 255)).join(' ');
    shade.addColorStop(0, `rgb(${red} / .46)`);
    shade.addColorStop(1, `rgb(${red} / 0)`);
    ctx.fillStyle = shade;
    ctx.globalAlpha = item.alpha * item.heat;
    ctx.fill();
    ctx.restore();
  }

  drawBrush(ctx, box) {
    if (!this.brush) return;
    const [from, to] = [this.brush.from, this.brush.to].map((day) => clamp(this.place.x(day), box.left, box.right)).sort((a, b) => a - b);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out'; // what is left out steps back
    ctx.globalAlpha = 0.72;
    ctx.fillRect(box.left - 2, 0, from - box.left + 2, box.bottom + 1);
    ctx.fillRect(to, 0, box.right - to + 9, box.bottom + 1);
    ctx.restore();
    ctx.fillStyle = this.colors.mute;
    for (const x of [from, to]) ctx.fillRect(x - 0.5, box.top, 1, box.bottom - box.top);
  }

  drawCursor(ctx, box) {
    const { red, axis, panel, tones } = this.colors;
    const day = this.pinned ?? this.cursor;
    const { lead } = this;
    if (day == null || this.brush || !lead) { this.drawLevel(ctx, box); return; }
    const x = this.place.x(day + 0.5);
    if (x < box.left - 1 || x > box.right + 1) return;
    const top = this.spot(lead, day);
    ctx.lineWidth = 1;
    ctx.strokeStyle = axis;
    ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, box.top); ctx.lineTo(Math.round(x) + 0.5, box.bottom); ctx.stroke();
    if (this.pinned != null && top != null) { // a drop runs from the line down to the date
      const t = this.drip ** 2;
      const tip = mix(top, box.bottom, t);
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.moveTo(x - 2.2, top);
      ctx.quadraticCurveTo(x - 0.9, mix(top, tip, 0.5), x - 1.1, tip);
      ctx.lineTo(x + 1.1, tip);
      ctx.quadraticCurveTo(x + 0.9, mix(top, tip, 0.5), x + 2.2, top);
      ctx.fill();
      if (this.drip < 1) { ctx.beginPath(); ctx.ellipse(x, tip, 3.4, 4.6, 0, 0, 7); ctx.fill(); }
    }
    for (const item of this.items) {
      const at = this.spot(item.repo, day);
      if (at == null || !item.wanted) continue;
      const lit = item.repo === lead;
      const size = lit ? (this.pinned != null ? 5 : 4) : 3;
      ctx.beginPath(); ctx.arc(x, at, size + 2.5, 0, 7); ctx.fillStyle = panel; ctx.fill();
      ctx.beginPath(); ctx.arc(x, at, size, 0, 7); ctx.fillStyle = lit ? red : tones[item.tone]; ctx.fill();
    }
  }

  /** At rest, a dashed line holds the level the lit repository is on. */
  drawLevel(ctx, box) {
    const item = this.lead && this.itemOf(this.lead);
    if (!item?.end || item.drawn < 1) return;
    ctx.save();
    ctx.globalAlpha = 0.5 * item.heat * item.alpha;
    ctx.strokeStyle = this.colors.red;
    ctx.setLineDash([2, 5]);
    ctx.beginPath(); ctx.moveTo(box.left, Math.round(item.end.y) + 0.5); ctx.lineTo(item.end.end, Math.round(item.end.y) + 0.5); ctx.stroke();
    ctx.restore();
  }

  /** The height of a line on a day, or null outside its life. */
  spot(repo, day) {
    const own = day - Math.round(this.shift(repo));
    return own < 0 || own >= lengthOf(repo) ? null : this.heightOf(repo, this.place, own + 0.5);
  }

  drawSparks(ctx) {
    ctx.fillStyle = this.colors.red;
    for (const spark of this.sparks) {
      ctx.globalAlpha = Math.min(1, (1 - spark.age / spark.life) * 2);
      const fast = Math.hypot(spark.vx, spark.vy);
      ctx.beginPath();
      ctx.ellipse(spark.x, spark.y, spark.size * (1 + fast / 700), spark.size, Math.atan2(spark.vy, spark.vx), 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Drops fly up: the better the day, the more of them. */
  spill(x, y, stars, force = 1) {
    if (reducedMotion()) return;
    const count = Math.round(3 + 7 * Math.log10(1 + stars));
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.7;
      const speed = (60 + Math.random() * 210) * force;
      this.sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: 0.8 + Math.random() ** 2 * 3, age: 0, life: 0.45 + Math.random() * 0.5 });
    }
    this.wake();
  }
  splash() { this.spill(this.place.x(this.pinned + 0.5), this.box.bottom, 12, 0.6); }

  /* The names at the end of the lines. They are buttons: a click lights the line. */

  makeEnds() {
    const old = new Map([...this.endsHost.children].map((el) => [el.dataset.end, el]));
    const all = this.repos.map((repo, i) => {
      const el = old.get(repo.repo) ?? document.createElement('span');
      if (!old.has(repo.repo)) { el.dataset.end = repo.repo; el.className = 'end'; }
      el.innerHTML = html`<button type="button" title="${repo.repo}" style="--tone:${this.toneOf(repo.repo)}"><i aria-hidden="true"></i><span>${this.names[i]}</span><b></b></button>${this.options.onremove && repo.repo !== this.options.fixed && html`<button type="button" class="off" data-off="${repo.repo}" aria-label="Remove ${repo.repo}">×</button>`}`;
      return el;
    });
    this.endsHost.replaceChildren(...all);
    this.endsHost.hidden = !this.repos.length;
    this.aside = 176;
    this.alone = null;
  }

  placeEnds(box, near) {
    const room = 24;
    const { lead } = this;
    let moving = false;
    if (lead && lead !== this.lighted) { this.lighted = lead; this.options.onlight?.(lead.repo); }
    const rows = this.repos.map((repo, i) => ({ repo, item: this.itemOf(repo), el: this.endsHost.children[i] })).filter((row) => row.el);
    for (const { repo, item, el } of rows) {
      el.classList.toggle('lit', repo === lead);
      el.style.opacity = box.phone ? '' : (item.end && item.drawn > 0.6 ? 1 : 0);
      const value = el.querySelector('b');
      const text = this.valueOf(repo);
      if (value.textContent !== text) value.textContent = text;
    }
    // A line alone needs only the room of its own name, at its longest.
    if (rows.length === 1 && !box.phone) {
      const own = clamp(rows[0].el.offsetWidth + 30, this.alone ?? 60, 176);
      this.alone = own;
      if (own !== this.aside) { this.aside = own; moving = true; }
    }
    const beat = this.itemOf(lead)?.end;
    const resting = Boolean(beat && !this.brush && this.itemOf(lead).drawn >= 1);
    this.pulse.classList.toggle('on', resting);
    if (resting) this.pulse.style.transform = `translate(${beat.end.toFixed(1)}px, ${beat.y.toFixed(1)}px)`;
    if (box.phone) { for (const { el } of rows) el.style.transform = ''; return false; }
    const placed = rows.filter((row) => row.item.end).map((row) => ({ ...row, y: row.item.end.y })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < placed.length; i++) placed[i].y = Math.max(placed[i].y, placed[i - 1].y + room);
    let floor = box.bottom - 8;
    for (let i = placed.length - 1; i >= 0; i--) { placed[i].y = Math.min(placed[i].y, floor); floor = placed[i].y - room; }
    for (const { item, el, y } of placed) {
      item.label = item.label == null || this.playing ? y : Math.abs(y - item.label) < 0.3 ? y : item.label + (y - item.label) * Math.min(1, near * 1.4);
      if (item.label !== y) moving = true;
      el.style.transform = `translate(${(Math.min(item.end.end, box.right) + 16).toFixed(1)}px, ${(item.label + this.stage.offsetTop - 14).toFixed(1)}px)`;
    }
    return moving;
  }

  /** What a repository has at the place one looks at. */
  valueOf(repo) {
    const shift = this.options.align === 'start' ? 0 : repo.start;
    const daily = this.options.mode === 'daily';
    if (this.brush) { const [from, to] = this.span(); return `+${number(starsAt(repo, to + 1 - shift) - starsAt(repo, from - shift))}`; }
    const day = this.pinned ?? this.cursor;
    if (day != null) {
      const own = day - shift;
      if (own < 0 || own >= lengthOf(repo)) return '';
      return daily ? `+${number(repo.daily[own])}` : number(repo.sums[own]);
    }
    const at = Math.min(this.playing ? this.playing.at : this.goal.b, shift + lengthOf(repo)) - shift;
    if (at < 0) return '';
    return daily ? `${compact(Math.round(this.pace(repo, at, this.goal.average) * 10) / 10)}/day` : number(starsAt(repo, at));
  }

  /* The big number */

  /** Says what the lit repository has here. `slow` lets the digits roll; under the pointer they just change. */
  read(slow) {
    const { lead } = this;
    if (!lead) { this.name.textContent = 'Nothing on the chart'; delete this.name.dataset.repo; this.what.textContent = ''; this.figure.textContent = '0'; this.note.textContent = 'Add a repository to begin.'; return; }
    if (this.name.dataset.repo !== lead.repo) {
      this.name.dataset.repo = lead.repo;
      const [owner, short] = lead.repo.split('/');
      this.name.innerHTML = this.options.linked === false ? html`${owner}/<b>${short}</b>` : html`<a href="/${lead.repo}">${owner}/<b>${short}</b><span class="deeper">All its numbers</span></a>`;
      this.what.textContent = [lead.language, lead.description].filter(Boolean).join(' · ');
    }
    const aligned = this.options.align === 'start';
    const shift = aligned ? 0 : lead.start;
    const say = (value, words) => { slide(this.figure, value, slow); if (this.note.textContent !== words) this.note.textContent = words; };
    const pinned = this.pinned != null;
    this.free.hidden = !pinned;
    this.nearer.hidden = !pinned || this.goal.b - this.goal.a < 40;
    if (this.brush) {
      const [from, to] = this.span();
      say(this.valueOf(lead), `${aligned ? `days ${number(from + 1)} to ${number(to + 1)}` : dateRange(from, to)}, ${plural(to - from + 1, 'day')}`);
      return;
    }
    const day = this.pinned ?? this.cursor;
    if (day != null) {
      const own = day - shift;
      const when = aligned ? `Day ${number(day + 1)}` : pinned && this.width >= PHONE ? fullDate(day) : longDate(day);
      if (own < 0 || own >= lengthOf(lead)) { say('0', `${when}, before its first star`); return; }
      const gained = lead.daily[own];
      say(number(lead.sums[own]), [`+${number(gained)} on ${aligned ? `day ${number(day + 1)}` : when}`, ...(pinned || this.repos.length === 1 ? this.about(lead, own) : [])].join(', '));
      return;
    }
    if (this.playing) {
      const at = clamp(this.playing.at - shift, 0, lengthOf(lead));
      slide(this.figure, number(starsAt(lead, at)), false);
      const words = this.playing.words ?? (aligned ? `Day ${number(this.playing.at + 1)}` : monthYear(this.playing.at));
      if (this.note.textContent !== words) this.note.textContent = words;
      return;
    }
    const full = this.extent();
    if (this.goal.a <= full.a && this.goal.b >= full.b) { say(number(lead.total), `stars since ${longDate(lead.start)}`); return; }
    const [from, to] = [this.goal.a, this.goal.b].map((d) => clamp(d - shift, 0, lengthOf(lead)));
    say(`+${number(starsAt(lead, to) - starsAt(lead, from))}`, aligned ? `days ${number(this.goal.a + 1)} to ${number(this.goal.b)}` : dateRange(Math.round(this.goal.a), Math.round(this.goal.b) - 1));
  }

  /** What is special about a day. */
  about(repo, own) {
    const words = [];
    const real = own + repo.start;
    if (repo.daily[own] > 1) {
      const rank = repo.daily.reduce((n, v) => n + (v > repo.daily[own]), 1);
      if (rank <= 50) words.push(rank === 1 ? 'its best day ever' : `its ${ordinal(rank)} best day`);
    }
    const jump = repo.jumps.find((j) => real >= j.from && real <= j.to);
    if (jump?.release) words.push(`near ${jump.release.tag}`);
    if (jump?.posts?.length) words.push(`${jump.release ? '' : 'near '}“${jump.posts[0].title}” on Hacker News`);
    return words;
  }

  span() { return [this.brush.from, this.brush.to].map(Math.floor).sort((a, b) => a - b); }

  placeDate(box) {
    const day = this.brush ? null : this.pinned ?? this.cursor;
    this.date.hidden = day == null;
    if (day == null) return;
    const text = this.options.align === 'start' ? `day ${number(day + 1)}` : longDate(day);
    if (this.date.textContent !== text) { this.date.textContent = text; this.dateWide = this.date.offsetWidth; }
    const x = clamp(this.place.x(day + 0.5), box.left + this.dateWide / 2 - 8, box.right - this.dateWide / 2 + 8);
    this.date.style.transform = `translate(${(x - this.dateWide / 2).toFixed(1)}px, ${box.bottom + 4}px)`;
  }

  /* Names of the jumps of the lit repository, when it is alone or on its own page */

  makeFlags() {
    this.flags.replaceChildren();
    this.marks = [];
    const { lead } = this;
    if (!lead || this.repos.length > 1) return;
    for (const jump of lead.jumps.slice(0, 9)) {
      const peak = peakOf(lead, jump);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'flag';
      button.innerHTML = html`<b>+${compact(jump.stars)}</b>${jump.release ? html` ${jump.release.tag}` : jump.posts?.length > 0 && html` “${jump.posts[0].title}”`}`;
      button.setAttribute('aria-label', `Jump of ${number(jump.stars)} stars, ${dateRange(jump.from, jump.to)}${jump.release ? `, near ${jump.release.tag}` : jump.posts?.length ? `, near a post on Hacker News: ${jump.posts[0].title}` : ''}`);
      button.onclick = () => this.openJump(jump);
      this.flags.append(button);
      this.marks.push({ button, jump, peak });
    }
  }

  /** Flies to a jump of the lit repository and holds its best day. */
  openJump(jump) {
    const side = Math.max(16, jump.to - jump.from + 1);
    this.fly(jump.from - side, jump.to + 1 + side);
    this.pin(peakOf(this.lead, jump));
  }

  placeFlags(box) {
    const taken = [];
    const daily = this.options.mode === 'daily';
    for (const { button, jump, peak } of this.marks) {
      const [repo] = this.repos;
      const x = this.place.x(daily ? peak + 0.5 : jump.to + 1);
      const height = (day) => this.heightOf(repo, this.place, day - repo.start);
      const y = clamp(height(daily ? peak + 0.5 : jump.to + 1), box.top, box.bottom);
      const w = button.offsetWidth;
      const h = button.offsetHeight;
      const tight = x - w - 14 < box.left; // no room to the left, so it goes under the line on the right
      const left = tight ? x + 10 : x - w - 12;
      // The line rises towards the jump, so a name to its left stands above the line.
      const top = Math.max(0, tight ? y + (daily ? 0 : 10) : Math.min(y - h / 2, daily ? Infinity : height(this.place.day(left + w)) - h - 3));
      const fits = jump.stars > (daily ? 0 : (this.now.totalHigh - this.now.totalLow) * 0.008) && this.now.a <= jump.from && x <= box.right + 1 && x > box.left && left + w < box.right && top + h < box.bottom && !this.playing && !this.brush && this.pinned == null && this.items.length === 1 && !taken.some(([l, t, r, b]) => left < r + 6 && left + w > l - 6 && top < b + 3 && top + h > t - 3);
      button.classList.toggle('on', fits);
      button.tabIndex = fits ? 0 : -1;
      if (!fits) continue;
      taken.push([left, top, left + w, top + h]);
      button.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    }
  }

  /* The whole history below, with a window on the part above */

  paintMap() {
    const full = this.extent();
    const canvas = this.mapCanvas;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    const x = (day) => ((day - full.a) / (full.b - full.a)) * width;
    const key = [this.items.map((item) => item.repo.repo + item.wanted).join(), this.lead?.repo, this.options.align, this.options.mode, width, this.colors.panel, canvas.width].join('|');
    if (key !== this.mapKey) { // it changes far less often than the chart
      this.mapKey = key;
      const ctx = canvas.getContext('2d');
      const scale = canvas.width / width;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const daily = this.options.mode === 'daily';
      const value = (repo, day) => (daily ? this.pace(repo, day, Math.max(7, (full.b - full.a) / 200)) : starsAt(repo, day));
      const lines = this.repos.map((repo) => {
        const shift = this.options.align === 'start' ? 0 : repo.start;
        const points = [];
        for (let px = Math.max(0, x(shift)); px <= Math.min(width, x(shift + lengthOf(repo))) + 0.01; px += 2) points.push([px, value(repo, full.a + (px / width) * (full.b - full.a) - shift)]);
        return points;
      });
      const top = Math.max(1, ...lines.flat().map(([, v]) => v));
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      lines.forEach((points, i) => {
        const lit = this.repos[i] === this.lead;
        ctx.strokeStyle = lit ? this.colors.red : this.colors.tones[this.itemOf(this.repos[i])?.tone ?? 0];
        ctx.globalAlpha = lit ? 1 : 0.7;
        ctx.beginPath();
        for (const [px, v] of points) ctx.lineTo(px, height - 3 - (v / top) * (height - 8));
        ctx.stroke();
      });
    }
    const left = clamp(x(this.now.a), 0, width);
    this.lens.style.transform = `translateX(${left.toFixed(1)}px)`;
    this.lens.style.width = `${Math.max(8, clamp(x(this.now.b), 0, width) - left).toFixed(1)}px`;
  }

  /** Puts spilled drops back on the chart. */
  gather() {
    if (this.liquid?.mode !== 'spilled') return;
    this.liquid.gather();
    this.options.onspill?.(false);
  }
  /** Spills the drops into jars, one for each repository. */
  pour() {
    if (!this.liquid || !this.repos.length) return;
    this.liquid.spill();
    this.options.onspill?.(true);
  }

  /* Playing */

  play() {
    if (!this.repos.length || reducedMotion()) return;
    this.gather();
    this.unpin();
    this.cursor = null;
    const { a, b } = this.goal;
    this.playing = { a, b, at: a, told: a, done: 0 };
    this.host.classList.add('playing');
    this.options.onplay?.(true);
    this.wake();
  }

  advance(seconds) {
    const run = this.playing;
    run.done = Math.min(1, run.done + seconds / PLAY_SECONDS);
    // Slow at both ends, so the start and the last days can be read.
    const t = run.done < 0.5 ? 2 * run.done ** 2 : 1 - (-2 * run.done + 2) ** 2 / 2;
    run.at = mix(run.a, run.b, mix(run.done, t, 0.5));
    this.goal.a = run.a;
    this.goal.b = run.a + Math.max((run.b - run.a) * 0.12, run.at - run.a);
    this.aim();
    Object.assign(this.now, { a: this.goal.a, b: this.goal.b, average: this.goal.average });
    const aligned = this.options.align === 'start';
    const passed = aligned ? null : this.overtakes.findLast((o) => o.day > run.told && o.day <= run.at);
    const has = (repo) => starsAt(repo, clamp(run.at - (aligned ? 0 : repo.start), 0, lengthOf(repo)));
    const ahead = this.repos.reduce((best, repo) => (has(repo) > has(best) ? repo : best));
    if (!run.first || has(ahead) > has(run.first)) run.first = ahead;
    const { lead } = this;
    const jump = aligned ? null : lead.jumps.find((j) => j.to > run.told && j.to <= run.at);
    run.told = run.at;
    if (passed) { run.words = `${monthYear(passed.day)}: ${this.nameOf(passed.passer)} passes ${this.nameOf(passed.passed)}`; run.until = run.done + 0.13; }
    if (run.until < run.done) run.words = null;
    const { end } = this.itemOf(lead);
    if ((jump || passed) && end) this.spill(end.end, end.y, jump ? jump.stars : 200, 0.9);
    this.read(false);
    if (run.done >= 1) this.stop();
  }

  nameOf(repo) { return this.names[this.repos.findIndex((r) => r.repo === repo)] ?? repo; }

  stop(quiet) {
    const run = this.playing;
    if (!run) return;
    this.playing = null;
    this.host.classList.remove('playing');
    this.setView(run.a, run.b);
    this.options.onplay?.(false);
    this.read(false);
    if (!quiet) this.wake();
  }

  /* The pointer and the keys */

  listen() {
    const { canvas } = this;
    const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (this.playing) this.stop();
      this.pointers.set(e.pointerId, at(e));
      canvas.setPointerCapture(e.pointerId);
      const [x] = at(e);
      this.press0 = { x, touch: e.pointerType !== 'mouse', moved: false, day: this.place.day(clamp(x, this.box.left, this.box.right)) };
      if (this.pointers.size === 2) { this.pinch = this.spread(); this.brush = null; this.press0.moved = true; }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.place || this.playing) return;
      const [x, y] = at(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, [x, y]);
      if (this.pinch && this.pointers.size === 2) { this.squeeze(); return; }
      const start = this.press0;
      if (start && Math.abs(x - start.x) > 5) start.moved = true;
      if (start?.moved && !start.touch) {
        this.unpin();
        this.brush = { from: start.day, to: this.place.day(clamp(x, this.box.left, this.box.right)) };
        this.read(false);
      } else {
        if (start?.moved) this.unpin();
        this.point(x, y, e.pointerType === 'mouse');
      }
      this.wake();
    });
    const lift = (e) => {
      if (!this.pointers.delete(e.pointerId)) return;
      const start = this.press0;
      const { brush } = this;
      if (this.pinch) { if (!this.pointers.size) { this.pinch = null; this.press0 = null; this.tell(); } return; }
      this.press0 = null;
      this.brush = null;
      if (e.type === 'pointercancel') { this.leave(); return; }
      if (brush) {
        const [from, to] = [brush.from, brush.to].sort((a, b) => a - b);
        this.cursor = null;
        if (to - from >= 1) this.fly(from, Math.max(to, from + LEAST)); else this.leave();
      } else if (start && !start.moved) {
        const held = this.pinned;
        if (held != null) this.unpin();
        this.point(...at(e), e.pointerType === 'mouse');
        if (this.cursor != null && this.cursor !== held) { if (this.hovered) this.options.lead = this.hovered; this.pin(this.cursor); }
      }
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('pointerleave', () => { if (!this.brush) this.leave(); });
    canvas.addEventListener('dblclick', () => { this.unpin(); this.fly(null); });
    canvas.addEventListener('wheel', (e) => {
      const { a, b } = this.goal;
      if (e.ctrlKey || e.metaKey) { // also a pinch on a trackpad
        e.preventDefault();
        const day = this.place.day(at(e)[0]);
        const k = Math.exp(clamp(e.deltaY, -40, 40) * 0.012);
        this.setView(day - (day - a) * k, day + (b - day) * k);
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const step = (e.deltaX / (this.box.right - this.box.left)) * (b - a);
        this.setView(a + step, b + step);
      } else return;
      this.wake();
      clearTimeout(this.rest);
      this.rest = setTimeout(() => this.tell(), 250);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => this.key(e));
    canvas.addEventListener('blur', () => { if (this.pinned == null) this.leave(); });
  }

  spread() { const [p, q] = [...this.pointers.values()]; return { a: this.goal.a, b: this.goal.b, day: this.place.day((p[0] + q[0]) / 2), width: Math.max(20, Math.abs(p[0] - q[0])) }; }
  squeeze() {
    const [p, q] = [...this.pointers.values()];
    const k = this.pinch.width / Math.max(20, Math.abs(p[0] - q[0]));
    const { day, a, b } = this.pinch;
    this.unpin();
    this.setView(day - (day - a) * k, day + (b - day) * k);
    this.wake();
  }

  listenMap() {
    let drag = null;
    const dayAt = (e) => { const r = this.map.getBoundingClientRect(); const full = this.extent(); return full.a + clamp((e.clientX - r.left) / r.width, 0, 1) * (full.b - full.a); };
    this.map.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      this.stop();
      const day = dayAt(e);
      const edge = e.target.dataset?.edge;
      const { a, b } = this.goal;
      if (!edge && (day < a || day > b)) { const half = (b - a) / 2; this.setView(day - half, day + half); }
      drag = { edge, day, a: this.goal.a, b: this.goal.b };
      this.map.setPointerCapture(e.pointerId);
      this.map.classList.add('held');
      this.unpin();
      this.wake();
    });
    this.map.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const day = dayAt(e);
      if (drag.edge === 'from') this.setView(Math.min(day, drag.b - LEAST), drag.b);
      else if (drag.edge === 'to') this.setView(drag.a, Math.max(day, drag.a + LEAST));
      else this.setView(drag.a + day - drag.day, drag.b + day - drag.day);
      this.wake();
    });
    const drop = () => { if (!drag) return; drag = null; this.map.classList.remove('held'); this.tell(); };
    this.map.addEventListener('pointerup', drop);
    this.map.addEventListener('pointercancel', drop);
    this.lens.addEventListener('keydown', (e) => {
      const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const edge = e.target.dataset?.edge;
      if (!way || !edge) return;
      e.preventDefault();
      const { a, b } = this.goal;
      const step = way * Math.max(1, (b - a) / 20);
      if (edge === 'from') this.setView(Math.min(a + step, b - LEAST), b); else this.setView(a, Math.max(b + step, a + LEAST));
      this.wake();
      this.tell();
    });
  }

  key(e) {
    const { a, b } = this.goal;
    const step = e.shiftKey ? Math.max(1, Math.round((b - a) / 20)) : 1;
    const way = { ArrowLeft: -step, ArrowRight: step }[e.key];
    if (e.key === 'Escape') { if (this.pinned != null) this.unpin(); else this.fly(null); return; }
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      const day = this.cursor ?? (a + b) / 2;
      const k = e.key === '-' ? 1.6 : 0.6;
      this.fly(day - (day - a) * k, day + (b - day) * k);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && this.cursor != null) { e.preventDefault(); this.pin(this.cursor); return; }
    if (!way) return;
    e.preventDefault();
    if (this.playing) this.stop();
    const from = this.pinned ?? this.cursor;
    this.unpin();
    this.cursor = clamp(from == null ? Math.floor(b) - 1 : from + way, Math.ceil(a), Math.ceil(b) - 1);
    this.read(false);
    this.live.textContent = `${this.lead.repo}: ${this.figure.dataset.text}, ${this.note.textContent}`;
    this.wake();
  }

  point(x, y, mouse) {
    if (this.pinned != null) return;
    if (x < this.box.left - 6 || x > this.box.right + 6) { this.leave(); return; }
    this.cursor = clamp(Math.floor(this.place.day(clamp(x, this.box.left, this.box.right))), Math.floor(this.now.a), Math.ceil(this.now.b) - 1);
    if (mouse) { const line = this.lineAt(x, y); if (line) this.setHover(line); }
    this.read(false);
  }

  lineAt(x, y) {
    if (this.repos.length < 2) return null;
    const day = Math.floor(this.place.day(x));
    let best = null;
    for (const item of this.items) { const at = this.spot(item.repo, day); const off = at == null ? 99 : Math.abs(at - y); if (off < 14 && off < (best?.off ?? 99)) best = { off, repo: item.repo.repo }; }
    return best?.repo ?? null;
  }

  setHover(repo) { if (this.hovered === repo) return; this.hovered = repo; this.read(this.cursor == null); this.wake(); }
  leave() { if (this.pinned != null) return; const was = this.cursor != null || this.hovered; this.cursor = null; this.hovered = null; if (was) this.read(true); this.wake(); }

  /** Holds a day: a drop runs down to its date, and the words above stay. */
  pin(day) {
    this.pinned = this.cursor = day;
    this.drip = reducedMotion() ? 1 : 0;
    this.host.classList.add('pinned');
    this.read(true);
    // After a flight the line is somewhere else, so the drops wait for it.
    clearTimeout(this.bang);
    this.bang = setTimeout(() => {
      const { lead } = this;
      if (this.pinned !== day || this.gone || !lead) return;
      const y = this.spot(lead, day);
      if (y != null) this.spill(this.place.x(day + 0.5), y, lead.daily[day - Math.round(this.shift(lead))]);
    }, Math.abs(this.now.a - this.goal.a) > 1 ? 380 : 0);
    this.wake();
  }
  unpin() {
    if (this.pinned == null) return;
    this.pinned = this.cursor = null;
    this.host.classList.remove('pinned');
    this.read(true);
    this.wake();
  }

  /** The chart as a picture, with a title and the site's name. */
  async toPng(title, note) {
    await document.fonts?.ready;
    const [width, height, head, foot] = [1200, 500, 112, 52];
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = (head + height + foot) * 2;
    const ctx = canvas.getContext('2d');
    const { ink, mute, font, mono, panel, red } = this.colors;
    ctx.scale(2, 2);
    ctx.fillStyle = panel;
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    let size = 34;
    do { ctx.font = `500 ${size}px ${font}`; size -= 2; } while (ctx.measureText(title).width > width - 80 && size > 16);
    ctx.fillText(title, 40, 58);
    ctx.font = `400 13px ${mono}`;
    ctx.fillStyle = mute;
    ctx.fillText(note, 40, head + height + 16);
    const kept = { width: this.width, height: this.height, now: this.now, place: this.place, box: this.box, ticks: this.ticks, cursor: this.cursor, pinned: this.pinned };
    this.stop(true);
    Object.assign(this, { width: width - 40, height, ticks: new Map(), cursor: null, pinned: null });
    this.now = { ...this.goal };
    ctx.translate(20, head);
    const box = this.box = this.frameOf();
    this.place = this.placer(box);
    this.drawAxes(ctx, box, 1);
    const poured = this.liquid?.poured();
    if (poured) { const share = box.bottom / height; ctx.drawImage(poured, 0, 0, poured.width, poured.height * share, 0, 0, this.width, box.bottom); }
    // The fade at the edges would also rub out the background, so the lines are drawn apart.
    const layer = document.createElement('canvas');
    layer.width = this.width * 2;
    layer.height = height * 2;
    const lines = layer.getContext('2d');
    lines.scale(2, 2);
    this.drawLines(lines, box);
    ctx.drawImage(layer, 0, 0, this.width, height);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const labels = this.repos.map((repo, i) => ({ repo, name: this.names[i], y: this.itemOf(repo).end?.y })).filter((label) => label.y != null).sort((a, b) => a.y - b.y);
    labels.forEach((label, i) => {
      if (i) label.y = Math.max(label.y, labels[i - 1].y + 22);
      ctx.font = `500 14px ${font}`;
      ctx.fillStyle = label.repo === this.lead ? red : this.colors.tones[this.itemOf(label.repo).tone];
      ctx.beginPath(); ctx.arc(box.right + 18, label.y, 4, 0, 7); ctx.fill();
      ctx.fillStyle = label.repo === this.lead ? red : ink;
      const name = label.name.length > 14 ? `${label.name.slice(0, 13)}…` : label.name;
      ctx.fillText(name, box.right + 30, label.y);
      const wide = ctx.measureText(name).width;
      ctx.fillStyle = mute;
      ctx.fillText(this.valueOf(label.repo), box.right + 38 + wide, label.y);
    });
    Object.assign(this, kept);
    this.wake();
    return new Promise((done, fail) => { canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'); });
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.rest);
    clearTimeout(this.bang);
    this.seen.disconnect();
    this.liquid?.destroy();
    document.removeEventListener('themechange', this.recolor);
  }
}

/** The best day of a jump. */
function peakOf(repo, jump) {
  let peak = jump.from;
  for (let day = jump.from; day <= jump.to; day++) if (repo.daily[day - repo.start] > repo.daily[peak - repo.start]) peak = day;
  return peak;
}

/** Moves the red mark of a row of buttons under the pressed one. */
export function glide(group) {
  const mark = group.querySelector('i');
  const on = group.querySelector('[aria-pressed="true"]:not([hidden])');
  if (!mark) return;
  mark.style.opacity = on ? 1 : 0;
  if (!on) return;
  const moved = mark.style.transform;
  mark.style.width = `${on.offsetWidth}px`;
  mark.style.transform = `translateX(${on.offsetLeft}px)`;
  if (moved && moved !== mark.style.transform) { mark.classList.remove('wet'); void mark.offsetWidth; mark.classList.add('wet'); }
}

const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
