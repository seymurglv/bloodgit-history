// What the lit line lets out: ink that runs down from it, and in it the stars as drops. They can be stirred, and spilled into jars.
// A program in Blood, compiled to WebAssembly, moves both (`liquid/`); this file gives it memory, draws what it moved, and knows
// which star is which drop.
import { html, number, compact, reducedMotion, starsAt } from './util.js';
import { Memory, WHOLE, blood, program, rgb } from './wet.js';
import { Ink } from './ink.js';

const BUDGET = 7; // milliseconds of a frame the drops may take
const MOST = 600_000;
const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const JAR = 0.7; // how full the fullest jar gets
const CROWD = 5; // the fewest drops in a cell that still flow like a liquid
const FLIGHT = 0.62; // seconds in the air before the jars catch the drops
const AWAKE = 40; // seconds the ink goes on while nobody touches the page
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/* Drawing */

const POINTS = `#version 300 es
layout(location=0) in float x; layout(location=1) in float y;
uniform vec2 box; uniform float cell, size;
void main() { gl_Position = vec4(x * cell / box.x * 2. - 1., 1. - y * cell / box.y * 2., 0, 1); gl_PointSize = size; }`;
const DOT = `#version 300 es
precision highp float; uniform vec4 color; uniform float size; out vec4 o;
void main() { if (size > 3.) { vec2 p = gl_PointCoord - .5; if (dot(p, p) > .25) discard; } o = vec4(color.rgb * color.a, color.a); }`;
const SOFT = `#version 300 es
precision highp float; uniform float weight; out vec4 o;
void main() { vec2 p = gl_PointCoord * 2. - 1.; float r = max(0., 1. - dot(p, p)); o = vec4(r * r * weight); }`;
// A thick liquid: solid where enough drops are, darker inside, and lit from above along its edge.
const BODY = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D drops; uniform vec2 texel; uniform vec3 color; uniform vec4 walls; uniform float shown; out vec4 o;
// Beside a wall and on the floor half of what would count is missing, so the rest counts for more.
float side(float away) { return 2. - smoothstep(-.3, 1., away / walls.w); }
float d(vec2 by) { vec2 p = at + by * texel; float x = p.x / texel.x, y = p.y / texel.y; return texture(drops, p).r * side(x - walls.x) * side(walls.y - x) * side(y - walls.z); }
void main() {
  float here = d(vec2(0)); float edge = fwidth(here) + .02; float a = smoothstep(.42 - edge, .42 + edge, here);
  if (a <= 0.) discard;
  // The surface is round at its edge and calm inside, where only slow waves show.
  vec2 near = vec2(d(vec2(1.5, 0)) - d(vec2(-1.5, 0)), d(vec2(0, 1.5)) - d(vec2(0, -1.5)));
  vec2 far = vec2(d(vec2(7, 0)) - d(vec2(-7, 0)), d(vec2(0, 7)) - d(vec2(0, -7)));
  float rim = 1. - smoothstep(.42, .95, here);
  vec3 n = normalize(vec3(-near * 1.5 * rim - far * .22, .5));
  float light = pow(max(0., dot(n, normalize(vec3(-.3, .8, .5)))), 40.);
  float shade = .74 + .2 * at.y + .26 * n.y * (1. - rim * .5);
  vec3 c = color * clamp(shade, .5, 1.12) * (1. - .25 * rim * step(near.y, 0.)) + vec3(1) * light * rim * .8;
  o = vec4(c, 1) * a * shown;
}`;

/* The drops */

export class Liquid {
  /** Fails when the browser can't do it; the chart then keeps the grain it draws by itself. */
  static async over(chart) {
    if (reducedMotion()) return null;
    const exports = await blood();
    return chart.gone ? null : new Liquid(chart, exports);
  }

  constructor(chart, blood) {
    Object.assign(this, { chart, blood, memory: new Memory(blood), ranges: [], count: 0, hand: { x: -99, y: -99, u: 0, v: 0, on: false }, stirred: 0, took: 0, slow: 0, mode: 'chart' });
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'liquid';
    this.canvas.setAttribute('aria-hidden', 'true');
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL 2');
    this.points = program(gl, POINTS, DOT);
    this.soft = program(gl, POINTS, SOFT);
    this.body = program(gl, WHOLE, BODY);
    this.thick = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.ink = new Ink(gl, blood);
    this.rush = 4;
    this.awake = AWAKE;
    this.owed = 0;
    this.buffers = [gl.createBuffer(), gl.createBuffer()];
    this.texture = gl.createTexture();
    this.target = gl.createFramebuffer();
    chart.stage.prepend(this.canvas);
    this.jars = document.createElement('div');
    this.jars.className = 'jars';
    chart.stage.append(this.jars);
    this.canvas.addEventListener('webglcontextlost', () => { this.gone = true; chart.liquid = null; chart.wake(); });
    this.listen();
    this.seen = true;
    this.watch = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; if (this.seen) this.wake(); });
    this.watch.observe(this.canvas);
    this.most = this.measure();
    chart.liquid = this;
    chart.wake();
  }

  /** How many drops this machine moves within the budget. */
  measure() {
    const drops = 24_000;
    this.room(drops, 100, 60);
    const { memory } = this;
    for (const name of ['x', 'y']) { const view = memory.view(name, drops); for (let i = 0; i < drops; i++) view[i] = 2 + Math.random() * 55; }
    for (const name of ['u', 'v']) memory.view(name, drops).fill(0);
    let best = Infinity;
    for (let i = 0; i < 6; i++) { const from = performance.now(); this.flow(drops, 6); best = Math.min(best, performance.now() - from); }
    return clamp(Math.round((BUDGET / Math.max(0.05, best)) * drops), 25_000, MOST);
  }

  /** Memory for so many drops and cells. */
  room(drops, wide, high) {
    for (const name of ['x', 'y', 'u', 'v', 'home_x', 'home_y', 'days', 'chance']) this.memory.want(name, drops);
    if (this.wide === wide && this.high === high) return;
    Object.assign(this, { wide, high, cells: wide * high });
    for (const name of ['gu', 'gv', 'old_u', 'old_v', 'full', 'open']) this.memory.want(name, this.cells);
    for (const name of ['pair_u', 'pair_v']) this.memory.want(name, this.cells * 2);
    this.still();
  }

  /** Air without a breath in it, between four walls. */
  still() {
    const { memory, wide, high, cells } = this;
    memory.view('gu', cells).fill(0);
    memory.view('gv', cells).fill(0);
    memory.view('full', cells).fill(1);
    const open = memory.view('open', cells);
    for (let i = 0; i < cells; i++) open[i] = i % wide > 0 && i % wide < wide - 1 && i >= wide && i < cells - wide ? 1 : 0;
    this.stirred = 0;
  }

  /** Calls the program and adds to the time it took in this frame. */
  ask(name, ...given) {
    const from = performance.now();
    const answer = this.blood[`liquid_${name}`](...given);
    this.spent += performance.now() - from;
    return answer;
  }

  flow(drops, usual) {
    const { memory: m, cells } = this;
    this.ask('flow', ...['x', 'y', 'u', 'v'].flatMap((name) => m.part(name, drops)), ...['gu', 'gv', 'old_u', 'old_v'].flatMap((name) => m.part(name, cells)),
      ...m.part('pair_u', cells * 2), ...m.part('pair_v', cells * 2), ...m.part('full', cells), ...m.part('open', cells), this.wide, usual, 10, 22, 0.9);
  }

  /* Which star is which drop */

  /** Writes the day and the chance of every drop of a repository. Answers how many there are, up to a multiple of four. */
  fill(repo, from, each) {
    const count = Math.max(1, Math.floor(repo.total / each));
    const padded = Math.ceil(count / 4) * 4;
    const days = this.memory.view('days', padded, from);
    const chance = this.memory.view('chance', padded, from);
    let day = 0;
    for (let i = 0; i < padded; i++) {
      const star = Math.min(repo.total - 0.5, (i + 0.5) * each);
      while (day < repo.sums.length - 1 && repo.sums[day] <= star) day++;
      const before = day ? repo.sums[day - 1] : 0;
      days[i] = day + clamp((star - before) / Math.max(1, repo.daily[day]), 0, 1);
      const v = Math.sin((i + 1) * 12.9898) * 43758.5453;
      chance[i] = v - Math.floor(v);
    }
    return { repo, from, count, padded, each };
  }

  static each(stars, most) { return NICE.find((n) => stars / n <= most) ?? NICE.at(-1); }

  /** Sends the drops of one repository to their places on the chart as it is now. */
  places(range) {
    const { chart, memory: m, cell } = this;
    const { now, box } = chart;
    const { repo } = range;
    const shift = chart.shift(repo);
    const columns = Math.max(2, Math.ceil(box.right - box.left) + 1);
    m.want('heights', columns);
    if (now.daily > 0) {
      const heights = m.view('heights', columns);
      for (let i = 0; i < columns; i++) heights[i] = chart.place.daily(chart.pace(repo, chart.place.day(box.left + i) - shift, now.average));
    }
    m.want('view', 13);
    const end = Math.min(chart.head, shift + repo.daily.length) - shift;
    m.view('view', 13).set([now.a - shift, now.b - shift, box.left, box.right, box.top, box.bottom, now.totalLow, now.totalHigh, now.log, now.totalFloor, now.daily, Math.max(0, end), cell]);
    this.ask('places', ...['home_x', 'home_y', 'days', 'chance'].flatMap((name) => m.part(name, range.padded, range.from)), ...m.part('heights', columns), range.each, ...m.part('view', 13));
  }

  /** Lets the ink out along the lit line: the more stars a day somewhere, the more of it. */
  springs(repo, ink = this.ink) {
    const { chart } = this;
    const { now, box, place } = chart;
    const shift = chart.shift(repo);
    const to = Math.min(chart.head, shift + repo.daily.length);
    const from = shift;
    const wide = Math.max(now.average, (now.b - now.a) / 60);
    const paces = new Map();
    let most = 0;
    const pace = (x) => { const day = place.day(x); if (day < from || day > to) return 0; if (!paces.has(x)) paces.set(x, chart.pace(repo, day - shift, wide)); return paces.get(x); };
    for (let i = 0; i < ink.across; i++) most = Math.max(most, pace(ink.middle(i)));
    ink.between(Math.max(box.left, place.x(from)), Math.min(box.right, place.x(to)), box.bottom);
    ink.from((x) => { const day = place.day(x); return x < box.left || x > box.right || day < from || day > to ? null : Math.min(box.bottom, chart.heightOf(repo, place, day - shift) + 1); }, (x) => 0.3 + 0.7 * Math.sqrt(pace(x) / (most || 1)));
  }

  /** The chart was drawn, so the drops may have to go elsewhere. */
  sync() {
    const { chart, memory: m } = this;
    if (this.mode !== 'chart' || !chart.box) return;
    const { lead, now, box } = chart;
    this.fit();
    if (!lead) { this.ranges = []; this.wake(); return; }
    let [range] = this.ranges;
    const each = Liquid.each(lead.total, this.most);
    let fresh = 0;
    if (!range || range.repo !== lead || range.each !== each) {
      const old = this.ranges.length ? this.count : 0;
      this.room(Math.ceil(lead.total / each) + 4, this.wide, this.high);
      if (this.count && this.memory.room.x < this.count) fresh = 0;
      range = this.fill(lead, 0, each);
      this.ranges = [range];
      this.count = range.padded;
      fresh = Math.min(old, this.count);
      this.born = this.count;
      this.key = '';
    }
    const key = [now.a, now.b, box.left, box.right, box.top, box.bottom, now.totalLow, now.totalHigh, now.log, now.daily, now.aligned, now.average, chart.head].join();
    if (key === this.key) return;
    const first = !this.key;
    this.key = key;
    // Ink from where the line was a moment ago would look like another line, so it washes out while the line moves.
    if (!chart.playing) this.moved = 0.16;
    const before = first ? null : [m.view('home_x', this.count).slice(), m.view('home_y', this.count).slice()];
    this.places(range);
    this.springs(lead);
    const [x, y, hx, hy, days] = ['x', 'y', 'home_x', 'home_y', 'days'].map((name) => m.view(name, this.count));
    const born = chart.playing ? Math.min(this.count, Math.ceil(starsAt(lead, Math.max(0, chart.head - chart.shift(lead))) / each)) : this.count;
    if (before) for (let i = 0; i < this.count; i++) { x[i] += (hx[i] - before[0][i]) * 0.86; y[i] += (hy[i] - before[1][i]) * 0.86; } // they go along with the chart, and lag a little
    // A drop that is new begins on the line, on its own day.
    const shift = chart.shift(lead);
    const line = (i) => { x[i] = chart.place.x(days[i] + shift) / this.cell; y[i] = hy[i]; };
    if (first) for (let i = fresh; i < this.count; i++) line(i);
    else for (let i = this.born; i < born; i++) line(i);
    this.born = born;
    this.wake();
  }

  /** Fits the canvas and the grid to the stage. */
  fit() {
    const { chart, canvas, gl } = this;
    const { width, height } = chart;
    const ratio = Math.min(2, chart.ratio);
    if (this.width === width && this.height === height && this.ratio === ratio && this.mode === 'chart' && this.cell === 5) return;
    Object.assign(this, { width, height, ratio });
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    this.grid(5);
    this.key = '';
    this.ink.size(width, height);
    if (!this.thick) return;
    this.half = [Math.ceil(width / 2), Math.ceil(height / 2)];
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ...this.half, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) this.thick = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  grid(cell) {
    const { memory: m } = this;
    if (this.cell && this.cell !== cell) for (const name of ['x', 'y']) { const view = m.view(name, this.count); for (let i = 0; i < view.length; i++) view[i] *= this.cell / cell; }
    this.cell = cell;
    this.room(4, Math.ceil(this.width / cell) + 1, Math.ceil(this.height / cell) + 2);
  }

  /* Spilling */

  /** Lets go of the chart: the stars of every repository fall into a jar of their own. */
  spill() {
    const { chart, memory: m } = this;
    const { repos, box } = chart;
    if (!repos.length || this.mode !== 'chart') return;
    chart.stop(true);
    chart.unpin();
    chart.leave();
    this.mode = 'spilled';
    this.air = FLIGHT;
    const total = repos.reduce((sum, repo) => sum + repo.total, 0);
    const each = Liquid.each(total, this.most);
    const most = Math.max(...repos.map((repo) => repo.total)) / each;
    const gap = repos.length > 1 ? (this.width < 640 ? 8 : 22) : 0;
    const wide = (this.width - gap * (repos.length - 1)) / repos.length;
    const floor = box.bottom - 4;
    const cell = clamp(Math.sqrt((wide * floor * JAR * CROWD) / most), 5, 13);
    m.want('days', total / each + 4 * repos.length + 8);
    this.count = 0;
    this.room(Math.ceil(total / each) + 4 * repos.length + 8, this.wide, this.high);
    this.grid(cell);
    this.still();
    this.ranges = [];
    let from = 0;
    for (const repo of repos) { const range = this.fill(repo, from, each); this.places(range); this.ranges.push(range); from += range.padded; }
    this.count = this.born = from;
    m.view('x', from).set(m.view('home_x', from));
    m.view('y', from).set(m.view('home_y', from));
    const open = m.view('open', this.cells).fill(0);
    const bottom = Math.floor(floor / cell);
    this.ranges.forEach((range, k) => {
      const left = Math.max(1, Math.ceil((k * (wide + gap)) / cell));
      const right = Math.max(left + 2, Math.floor((k * (wide + gap) + wide) / cell) - (k === repos.length - 1 ? 0 : 0));
      Object.assign(range, { left, right: Math.min(right, this.wide - 1), bottom });
      for (let row = 1; row < bottom; row++) for (let column = left; column < range.right; column++) open[row * this.wide + column] = 1;
    });
    const area = Math.min(...this.ranges.map((range) => (range.right - range.left) * (bottom - 1)));
    this.usual = Math.max(CROWD * 0.6, most / (area * JAR));
    const [x, y, u, v] = ['x', 'y', 'u', 'v'].map((name) => m.view(name, from));
    for (const range of this.ranges) for (let i = range.from; i < range.from + range.padded; i++) {
      const to = range.left + 0.3 + Math.random() * (range.right - range.left - 0.6);
      x[i] = clamp(x[i], 1, this.wide - 2);
      y[i] = clamp(y[i], 1, bottom - 1);
      u[i] = (to - x[i]) / (FLIGHT * 0.97);
      v[i] = -(4 + Math.random() * 22) * (5 / cell);
    }
    this.label();
    chart.host.classList.add('spilled');
    this.took = 0;
    this.wake();
  }

  /** Every drop goes back to its place on the chart. */
  gather() {
    if (this.mode === 'chart') return;
    const { chart, memory: m } = this;
    const own = this.ranges.find((range) => range.repo === chart.lead) ?? this.ranges[0];
    const [x, y] = ['x', 'y'].map((name) => m.view(name, own.padded, own.from).slice());
    const scale = this.cell / 5;
    this.mode = 'chart';
    this.count = 0;
    this.key = '';
    this.ranges = [];
    this.grid(5);
    this.still();
    this.fit();
    this.sync();
    const [toX, toY] = [m.view('x', this.count), m.view('y', this.count)];
    for (let i = 0; i < this.count; i++) { const at = i % x.length; toX[i] = x[at] * scale; toY[i] = y[at] * scale; }
    this.jars.replaceChildren();
    chart.host.classList.remove('spilled');
    chart.wake();
    this.wake();
  }

  label() {
    const { chart, cell } = this;
    this.jars.innerHTML = html`${this.ranges.map((range, k) => {
      const level = (range.count / this.usual / (range.right - range.left)) * cell;
      return html`<div class="jar" style="left:${range.left * cell}px;width:${(range.right - range.left) * cell}px;height:${range.bottom * cell}px;--level:${Math.min(level, range.bottom * cell - 30).toFixed(0)}px"><b>${this.width < 640 && this.ranges.length > 3 ? compact(range.repo.total) : number(range.repo.total)}</b><span>${chart.names[k]}</span></div>`;
    })}`;
  }

  /** What the drops are, and how long moving them takes on this machine. */
  words() {
    const [range] = this.ranges;
    if (!range) return '';
    const drops = this.ranges.reduce((sum, { count }) => sum + count, 0);
    return `${number(drops)} drops, ${range.each === 1 ? 'one for each star' : `one for every ${range.each} stars`}. Blood moves them in ${this.took.toFixed(1)} ms a frame.`;
  }

  /* Moving */

  listen() {
    const { chart } = this;
    const at = (e) => { const r = chart.stage.getBoundingClientRect(); return [(e.clientX - r.left) / this.cell, (e.clientY - r.top) / this.cell]; };
    const move = (e) => {
      const [x, y] = at(e);
      const { hand } = this;
      const time = e.timeStamp;
      const dt = Math.max(4, time - (hand.time ?? 0)) / 1000;
      if (hand.on && dt < 0.12) { hand.u += ((x - hand.x) / dt - hand.u) * 0.5; hand.v += ((y - hand.y) / dt - hand.v) * 0.5; } else { hand.u = hand.v = 0; }
      Object.assign(hand, { x, y, time, on: true });
      if (this.mode === 'chart') { this.blow(x, y, hand.u, hand.v, 0.5); this.ink.push(x * this.cell, y * this.cell, hand.u * this.cell, hand.v * this.cell); }
      this.wake();
    };
    const off = () => { this.hand.on = false; };
    chart.stage.addEventListener('pointermove', move);
    chart.stage.addEventListener('pointerdown', (e) => {
      if (this.mode === 'spilled') { this.canvas.setPointerCapture(e.pointerId); move(e); } else { const [x, y] = at(e); this.burst(x, y, 70); this.ink.plunge(x * this.cell, y * this.cell, 13, 1.3, 7); }
    });
    for (const type of ['pointerleave', 'pointercancel']) chart.stage.addEventListener(type, off);
    chart.stage.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') off(); });
  }

  /** Changes the air around a point. */
  each(x, y, reach, change) {
    const { memory: m, wide, high } = this;
    const [gu, gv] = [m.view('gu', this.cells), m.view('gv', this.cells)];
    for (let row = Math.max(1, Math.floor(y - reach)); row < Math.min(high - 1, y + reach); row++) for (let column = Math.max(1, Math.floor(x - reach)); column < Math.min(wide - 1, x + reach); column++) {
      const near = 1 - ((column - x) ** 2 + (row - y) ** 2) / reach ** 2;
      if (near > 0) change(gu, gv, row * wide + column, near, column - x, row - y);
    }
  }
  blow(x, y, u, v, force) {
    const speed = Math.hypot(u, v);
    if (speed < 2) return;
    const most = Math.min(1, 95 / speed);
    this.each(x, y, 5, (gu, gv, i, near) => { gu[i] += (u * most - gu[i]) * near * force; gv[i] += (v * most - gv[i]) * near * force; });
    this.stirred = Math.max(this.stirred, Math.min(95, speed));
  }
  burst(x, y, force) {
    this.each(x, y, 7, (gu, gv, i, near, dx, dy) => { const far = Math.hypot(dx, dy) || 1; gu[i] += (dx / far) * near * force; gv[i] += (dy / far) * near * force; });
    this.stirred = Math.max(this.stirred, force);
    this.wake();
  }

  wake() { this.awake = this.tired ? 3 : AWAKE; if (!this.frame && !this.gone && this.seen) { this.last = 0; this.frame = requestAnimationFrame((time) => this.tick(time)); } }

  tick(time) {
    this.frame = 0;
    if (this.gone || this.chart.gone || !this.seen) return;
    const gap = this.last ? time - this.last : 16.7;
    const dt = clamp(gap / 1000, 1 / 144, 1 / 40);
    this.last = time;
    this.spent = 0;
    this.awake -= dt;
    const busy = this.mode === 'chart' ? this.rest(dt) : this.pour(dt);
    if (busy !== 'same') this.draw();
    this.took += (this.spent - this.took) * (this.took ? 0.06 : 1);
    // A machine that can't keep up gets fewer drops, each standing for more stars, and in the end ink that soon stands still.
    this.slow = gap > 34 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 24 && this.mode === 'chart') {
      this.slow = 0;
      if (this.most > 12_000) { this.most = Math.max(12_000, this.most / 2); this.sync(); } else { this.tired = true; this.awake = Math.min(this.awake, 1); }
    }
    if (busy) this.frame = requestAnimationFrame((next) => this.tick(next)); else this.last = 0;
  }

  rest(dt) {
    const { memory: m, cells } = this;
    if (!this.count) return false;
    if (this.stirred > 0.4) {
      this.ask('stir', ...['gu', 'gv', 'old_u', 'old_v', 'open', 'full'].flatMap((name) => m.part(name, cells)), this.wide, dt, Math.exp(-dt * 1.5), 8);
      this.stirred *= Math.exp(-dt * 1.7);
      if (this.stirred <= 0.4) this.still();
    }
    const back = 1 - Math.exp(-dt * (this.stirred > 0.4 ? 3.4 : 7));
    const far = this.ask('drift', ...['x', 'y', 'home_x', 'home_y'].flatMap((name) => m.part(name, this.count)), ...m.part('gu', cells), ...m.part('gv', cells), this.wide, dt, back);
    const drawn = this.chart.itemOf(this.chart.lead)?.drawn ?? 1;
    const calm = far <= 0.03 && this.stirred <= 0.4 && drawn >= 1 && !this.chart.frame;
    // Left alone, the ink runs at half the frames, and after a while it rests.
    const flows = this.awake > 0;
    this.owed += flows ? dt : 0;
    if (this.owed > (calm ? 0.03 : 0.012)) {
      this.rush += (1 - this.rush) * (1 - Math.exp(-this.owed * 0.9));
      this.moved = Math.max(0, (this.moved ?? 0) - this.owed);
      if (this.moved) this.rush = 4;
      this.ink.step(Math.min(this.owed, 1 / 30), this.moved ? { flow: 1, keep: 1e-6 } : { flow: 7 * this.rush, keep: this.chart.playing ? 0.4 : 0.9 });
      this.spent += this.ink.spent;
      this.owed = 0;
      return true;
    }
    return calm ? (flows ? 'same' : false) : true;
  }

  pour(dt) {
    const { memory: m, hand } = this;
    const flying = this.air > 0;
    this.air -= dt;
    const calm = Math.exp(-dt * 14);
    const reach = hand.on ? 46 / this.cell : 0.01;
    for (const range of this.ranges) {
      const walls = flying ? [1.01, this.wide - 1.01] : [range.left + 0.01, range.right - 0.01];
      this.ask('fall', ...['x', 'y', 'u', 'v'].flatMap((name) => m.part(name, range.padded, range.from)), dt, flying ? 340 / this.cell : 900 / this.cell, hand.x, hand.y, hand.u, hand.v, reach, walls[0], 1.01, walls[1], range.bottom - 0.01);
    }
    hand.u *= calm;
    hand.v *= calm;
    if (!flying) this.flow(this.count, this.usual);
    if ((this.told = (this.told ?? 0) + dt) > 0.4) { this.told = 0; this.onwords?.(this.words()); }
    return true;
  }

  /* Showing */

  draw() {
    const { gl, chart, memory: m, count, ratio } = this;
    const width = this.canvas.width;
    const height = this.canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!count) return;
    ['x', 'y'].forEach((name, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[i]);
      gl.bufferData(gl.ARRAY_BUFFER, m.view(name, count), gl.STREAM_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 1, gl.FLOAT, false, 0, 0);
    });
    gl.enable(gl.BLEND);
    const dots = (size, alpha, each) => {
      const { made, at } = this.points;
      gl.useProgram(made);
      gl.viewport(0, 0, width, height);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(at('box'), this.width, this.height);
      gl.uniform1f(at('cell'), this.cell);
      gl.uniform1f(at('size'), Math.max(1, size * ratio));
      for (const range of this.ranges) { gl.uniform4f(at('color'), ...this.color(range), alpha); each(range); }
    };
    if (this.mode === 'chart') {
      const { box, lead } = chart;
      const item = lead && chart.itemOf(lead);
      if (!item) return;
      // As much red whatever the number: many small drops, or a few bigger ones.
      const seen = Math.max(1, Math.min(this.born, (chart.now.totalHigh - chart.now.totalLow) / this.ranges[0].each));
      const share = 0.085 * (box.right - box.left) * (box.bottom - box.top);
      const size = clamp(Math.sqrt(share / seen), 1 / ratio, 3.4);
      const alpha = clamp(share / (seen * size * size), 0.2, 0.85) * item.alpha;
      const shown = 1 - (1 - item.drawn) ** 3;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor(box.left * ratio), Math.floor((this.height - box.bottom) * ratio), Math.max(0, Math.ceil((box.right - box.left) * shown * ratio)), Math.ceil(box.bottom * ratio));
      // Where history goes on outside the view, the ink comes out of nothing, as the lines do.
      const full = chart.extent();
      const [open, shut] = [chart.now.a > full.a + 0.5, chart.now.b < full.b - 0.5 && !chart.playing];
      const dark = document.documentElement.dataset.theme !== 'light';
      this.ink.draw({ red: chart.colors.red, page: chart.colors.panel, dark, strong: item.alpha,
        edge: [box.left - 1, box.left + (open ? 56 : 0), box.right - (shut ? 56 : 0), box.right + 1] });
      dots(size * 0.7, alpha * (dark ? 0.3 : 0.16), () => gl.drawArrays(gl.POINTS, 0, this.born));
      return;
    }
    const solid = this.thick ? clamp(-this.air / 0.25, 0, 1) : 0;
    // Single drops first: the splashes. The body of the liquid covers the rest of them.
    const size = clamp(Math.sqrt((this.cell ** 2 / this.usual) * 0.5), 1 / ratio, 3.4);
    dots(size, 0.8, (range) => gl.drawArrays(gl.POINTS, range.from, range.count));
    if (solid > 0) {
      const each = Math.max(1, Math.floor(count / 45_000)); // enough of them to know where the liquid is
      const reach = this.cell * 2.6; // half pixels, so 2.6 cells across on each side
      const { made, at } = this.soft;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
      gl.viewport(0, 0, ...this.half);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(made);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform2f(at('box'), this.width, this.height);
      gl.uniform1f(at('cell'), this.cell);
      gl.uniform1f(at('size'), reach);
      gl.uniform1f(at('weight'), ((this.cell ** 2 * each) / this.usual) * (3 / (Math.PI * reach ** 2)));
      this.buffers.forEach((buffer, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(i, 1, gl.FLOAT, false, 4 * each, 0); });
      gl.drawArrays(gl.POINTS, 0, Math.floor(count / each));
      this.buffers.forEach((buffer, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(i, 1, gl.FLOAT, false, 0, 0); });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.body.made);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(this.body.at('texel'), 1 / this.half[0], 1 / this.half[1]);
      gl.uniform1f(this.body.at('shown'), solid);
      gl.enable(gl.SCISSOR_TEST);
      for (const range of this.ranges) {
        gl.scissor(Math.round(range.left * this.cell * ratio), Math.round((this.height - range.bottom * this.cell) * ratio), Math.round((range.right - range.left) * this.cell * ratio), height);
        gl.uniform4f(this.body.at('walls'), (range.left * this.cell) / 2, (range.right * this.cell) / 2, (this.height - range.bottom * this.cell) / 2, reach / 2);
        gl.uniform3f(this.body.at('color'), ...this.color(range));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /** The ink under the line as the chart has it now, run down and stopped, for a picture. */
  poured() {
    const { chart } = this;
    const { lead, width, height, colors } = chart;
    if (!lead) return null;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width * 2, height * 2];
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    const ink = new Ink(gl, this.blood, 11);
    ink.size(width, height);
    this.springs(lead, ink);
    for (let i = 0; i < 260; i++) ink.step(1 / 45, { flow: i < 50 ? 22 : 7 });
    gl.viewport(0, 0, canvas.width, canvas.height);
    ink.draw({ red: colors.red, page: colors.panel, dark: document.documentElement.dataset.theme !== 'light' });
    ink.memory.free();
    return canvas;
  }

  color(range) {
    const { chart } = this;
    return rgb(range.repo === chart.lead ? chart.colors.red : chart.colors.tones[chart.itemOf(range.repo)?.tone ?? 0]);
  }

  destroy() {
    this.gone = true;
    this.watch.disconnect();
    cancelAnimationFrame(this.frame);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.remove();
    this.jars.remove();
  }
}
