// The end of the front page: stars that fall into water, one drop for each, and open there as ink does.
import { html, number, reducedMotion } from './util.js';
import { colors } from './explorer.js';
import { blood, gloss } from './wet.js';
import { Ink } from './ink.js';

const WEEK = 7 * 86_400;
const NAMED = 7;
const LEVEL = 96; // where the water begins, in CSS pixels
const PULL = 900; // how fast a drop gets faster
const any = (low, high) => low + Math.random() * (high - low);

/** Calls `draw(seconds)` for every frame while `el` can be seen. */
function whileSeen(el, draw) {
  let frame = 0;
  let last = 0;
  const tick = (time) => { frame = requestAnimationFrame(tick); draw(Math.min(0.05, (time - last) / 1000 || 0.016)); last = time; };
  const watch = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(tick); }
  });
  watch.observe(el);
  return () => { watch.disconnect(); cancelAnimationFrame(frame); };
}

/** A wet drop at x, y: round below, drawn out above by `tail`, with light on it. */
function bead(ctx, x, y, r, tail, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, -0.25, Math.PI + 0.25);
  ctx.quadraticCurveTo(x - r * 0.45, y - r * 1.1, x, y - r - tail);
  ctx.quadraticCurveTo(x + r * 0.45, y - r * 1.1, x + r * 0.97, y - r * 0.25);
  ctx.fillStyle = color;
  ctx.fill();
  if (r < 1.6) return;
  ctx.drawImage(gloss(), x - r, y - r, r * 2, r * 2);
}

/**
 * The fastest repositories side by side. Each lets one drop fall for every star, at the average pace of its last week.
 * `items`: [{ repo, value }], the fastest first. The first ones have their names above them, the others drip in between.
 */
export class Pool {
  constructor(host, items) {
    this.items = items;
    this.count = 0;
    host.innerHTML = html`<div class="drippers">${items.slice(0, NAMED).map((item) => html`<a href="/${item.repo}"><b>${item.repo.split('/')[1]}</b><span>${every(WEEK / item.value)}</span></a>`)}</div><div class="water"><canvas></canvas><canvas></canvas></div><p class="fallen"><span>0</span> stars at that pace since you opened this page</p>`;
    this.links = [...host.querySelectorAll('.drippers a')];
    this.water = host.querySelector('.water');
    [this.deep, this.canvas] = this.water.children;
    this.told = host.querySelector('.fallen');
    // Nobody knows the moment of a star, only the pace, so each begins somewhere on the way to its next one; the named ones soon.
    this.sources = items.map((item, i) => { const wait = WEEK / item.value; return { every: wait, full: i < NAMED ? 1 - Math.min(0.9, (0.5 + ((i * 3) % NAMED) * 0.7) / wait) : any(0, 1) }; });
    this.drops = [];
    this.trails = []; // what still runs down after a drop
    this.sparks = [];
    this.recolor = () => { this.colors = colors(host); if (reducedMotion()) this.draw(0); };
    this.recolor();
    document.addEventListener('themechange', this.recolor);
    if (reducedMotion()) { host.parentElement.classList.add('still'); this.halt = () => {}; return; }
    this.last = performance.now();
    this.halt = whileSeen(this.water, (seconds) => this.draw(seconds));
    blood().then((exports) => { if (!this.gone) this.fill(exports); }).catch(() => {}); // without it the drops only make rings
    this.water.onpointermove = (e) => {
      const box = this.water.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      const time = e.timeStamp;
      if (this.hand && time - this.hand[2] < 120) {
        const dt = Math.max(4, time - this.hand[2]) / 1000;
        const [u, v] = [(x - this.hand[0]) / dt, (y - this.hand[1]) / dt].map((speed) => Math.max(-900, Math.min(900, speed)));
        this.ink?.push(x, y - LEVEL, u, v, 46);
        if (Math.abs(y - LEVEL) < 30) this.push(x, Math.max(-2, Math.min(2, v * 0.004)), 20);
      }
      this.hand = [x, y, time];
    };
    // Under the pointer or the focus a name's own drop is bigger, to show which one it is.
    this.links.forEach((link, i) => {
      for (const type of ['pointerenter', 'focus']) link.addEventListener(type, () => { this.sources[i].held = 1; });
      for (const type of ['pointerleave', 'blur']) link.addEventListener(type, () => { this.sources[i].held = 0; });
    });
  }

  fill(exports) {
    const gl = this.deep.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return;
    this.ink = new Ink(gl, exports, Math.max(5, this.water.clientWidth / 240));
    this.deep.addEventListener('webglcontextlost', () => { this.ink = null; });
  }

  destroy() { this.gone = true; this.halt(); this.ink?.gl.getExtension('WEBGL_lose_context')?.loseContext(); document.removeEventListener('themechange', this.recolor); }

  /** Pushes the surface down around x. */
  push(x, force, wide) { for (let i = Math.max(1, Math.floor((x - wide) / 4)); i <= Math.min(this.waves.length - 2, (x + wide) / 4); i++) this.speeds[i] += force * Math.cos(((i * 4 - x) / wide) * 1.57); }

  measure() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    const [width, height] = [this.water.clientWidth, this.water.clientHeight];
    if (this.width === width && this.height === height) return;
    Object.assign(this, { width, height, ratio });
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.deep.width = this.canvas.width;
    this.deep.height = Math.round((height - LEVEL) * ratio);
    this.waves = new Float32Array(Math.ceil(width / 4) + 1);
    this.speeds = new Float32Array(this.waves.length);
    // The named ones drip under their names, the others where there is room.
    const left = this.water.getBoundingClientRect().left;
    const taken = [];
    this.sources.forEach((source, i) => {
      const box = this.links[i]?.getBoundingClientRect();
      source.x = box?.width ? box.left - left + 5 : null;
      for (let n = 1; i >= NAMED && source.x == null && n < 12; n++) { const x = ((i * 0.618 + n * 0.271) % 1) * width; if (x > 12 && x < width - 12 && !taken.some((other) => Math.abs(other - x) < 26)) source.x = x; }
      if (source.x != null) taken.push(source.x);
    });
  }

  draw(seconds) {
    if (reducedMotion()) return;
    this.measure();
    if (!this.width) return;
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    this.hang(ctx);
    this.fall(ctx, seconds);
    this.surface(ctx, seconds);
    this.open(seconds);
  }

  /** Each drop fills until the next star is due, then lets go. */
  hang(ctx) {
    const passed = (performance.now() - this.last) / 1000; // also counts the time out of sight
    this.last = performance.now();
    const before = this.count;
    this.sources.forEach((source, i) => {
      if (source.x == null) return;
      source.full += passed / source.every;
      if (source.full >= 1) {
        this.count += Math.floor(source.full);
        source.full %= 1;
        if (passed < 1) {
          this.drops.push({ x: source.x, y: 13, v: 20, r: i < NAMED ? 4.6 : 3.2 });
          const link = this.links[i];
          if (link) { link.classList.add('now'); setTimeout(() => link.classList.remove('now'), 900); }
        }
      }
      const r = (i < NAMED ? 4.4 : 3) * (0.3 + 0.7 * source.full ** 0.7) + (source.held ?? 0) * 1.6;
      ctx.globalAlpha = i < NAMED ? 1 : 0.55 + 0.45 * source.full;
      bead(ctx, source.x, 4 + r + 5 * source.full ** 4, r, r * 0.9 + 3 * source.full ** 4, this.colors.red);
      ctx.globalAlpha = 1;
    });
    if (this.count === before) return;
    this.told.firstElementChild.textContent = number(this.count);
    this.told.lastChild.textContent = ` star${this.count === 1 ? '' : 's'} at that pace since you opened this page`;
  }

  fall(ctx, seconds) {
    const { red } = this.colors;
    for (const drop of this.drops) {
      drop.v += PULL * seconds;
      drop.y += drop.v * seconds;
      bead(ctx, drop.x, Math.min(drop.y, LEVEL), drop.r, Math.min(14, 3 + drop.v * 0.02), red);
      if (drop.y < LEVEL) continue;
      drop.done = true;
      this.push(drop.x, drop.r * 1.1, 12);
      this.ink?.plunge(drop.x, drop.r + 7, drop.r * 3.2, 1.5, 34);
      this.trails.push({ x: drop.x, r: drop.r, left: 0.3 });
      for (let i = 0; i < 4; i++) this.sparks.push({ x: drop.x, y: LEVEL - 2, vx: any(-60, 60), vy: any(-150, -60), r: any(0.7, 1.6) });
    }
    this.drops = this.drops.filter((drop) => !drop.done);
    for (const spark of this.sparks) {
      spark.vy += PULL * seconds;
      spark.x += spark.vx * seconds;
      spark.y += spark.vy * seconds;
      bead(ctx, spark.x, spark.y, spark.r, 0, red);
      if (spark.vy > 0 && spark.y > LEVEL) { spark.done = true; this.push(spark.x, spark.r * 0.4, 6); }
    }
    this.sparks = this.sparks.filter((spark) => !spark.done);
  }

  /** Springs side by side carry the rings away. */
  surface(ctx, seconds) {
    const { waves, speeds, width } = this;
    for (let step = 0; step < 2 && seconds; step++) {
      for (let i = 0; i < waves.length; i++) speeds[i] = (speeds[i] + ((waves[i - 1] ?? waves[i]) + (waves[i + 1] ?? waves[i]) - 2 * waves[i]) * 0.24 - waves[i] * 0.004) * 0.988;
      for (let i = 0; i < waves.length; i++) waves[i] = Math.max(-16, Math.min(16, waves[i] + speeds[i] * 0.5));
    }
    this.time = (this.time ?? 0) + seconds;
    ctx.beginPath();
    for (let x = 0; x <= width + 4; x += 4) ctx.lineTo(x, LEVEL + (waves[x / 4] ?? 0) + Math.sin(x * 0.011 + this.time * 0.7) * 0.9);
    ctx.strokeStyle = this.colors.axis;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** What fell in goes on under the surface. */
  open(seconds) {
    const { ink, deep } = this;
    if (!ink) return;
    ink.size(this.width, this.height - LEVEL);
    for (const trail of this.trails) { ink.plunge(trail.x + any(-1, 1), 5, trail.r * 1.3, seconds * 9, seconds * 60); trail.left -= seconds; }
    this.trails = this.trails.filter((trail) => trail.left > 0);
    ink.step(Math.max(1 / 120, Math.min(1 / 30, seconds)), { keep: 0.94, weight: 34, calm: 0.62, swirl: 15, fall: 0.5 });
    const { gl } = ink;
    gl.viewport(0, 0, deep.width, deep.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    ink.draw({ red: this.colors.red, page: this.colors.panel, dark: document.documentElement.dataset.theme !== 'light', strong: 1.15 });
  }
}

const every = (seconds) => (seconds < 90 ? `a star every ${Math.round(seconds)} s` : `a star every ${Math.round(seconds / 60)} min`);
