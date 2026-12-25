// Drops seen from above: they land, open as ink does on wet paper, and dry. Nothing moves after that.
import { reducedMotion } from './util.js';
import { colors } from './explorer.js';
import { blood } from './wet.js';
import { Ink } from './ink.js';

const OPENING = 2.2; // seconds until all is dry
const STEP = 1 / 60;
const ROOM = 28; // around the field, in CSS pixels, for drops at its edge

/** Always the same number from 0 to 1 for the same pair. */
const chance = (seed, n) => { const v = Math.sin((seed + 1) * 91.7 + n * 37.3) * 43758.5; return v - Math.floor(v); };

export class Spots {
  /** Over a field, or null where there is no WebGL 2. */
  static async over(host) {
    const canvas = document.createElement('canvas');
    canvas.className = 'spots';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    return new Spots(host, canvas, new Ink(gl, await blood(), 5));
  }

  constructor(host, canvas, ink) {
    Object.assign(this, { host, canvas, ink, list: [], frame: 0, seen: false });
    host.prepend(canvas);
    host.classList.add('inked');
    this.redraw = () => this.draw();
    document.addEventListener('themechange', this.redraw);
    canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(this.frame); canvas.remove(); host.classList.remove('inked'); });
    this.watch = new IntersectionObserver(([entry]) => { if (entry.isIntersecting && !this.seen) { this.seen = true; this.open(); } }, { threshold: 0.25 });
    this.watch.observe(host);
  }

  /** `list`: [{ x, y, r, seed }] in CSS pixels, in the order they land. */
  land(list) {
    this.list = list;
    if (this.seen) this.open();
  }

  open() {
    cancelAnimationFrame(this.frame);
    const { host, canvas, ink } = this;
    const [wide, high] = [host.clientWidth + ROOM * 2, host.clientHeight + ROOM * 2];
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(wide * ratio);
    canvas.height = Math.round(high * ratio);
    ink.size(1, 1);
    ink.size(wide, high);
    let time = 0;
    let next = 0;
    const gap = Math.min(0.03, 0.7 / this.list.length);
    const step = () => {
      for (; next < this.list.length && next * gap <= time; next++) this.drop(this.list[next]);
      ink.step(STEP, { keep: 1, calm: 0.004, weight: 0, swirl: 10, fall: 0 });
      time += STEP;
    };
    if (reducedMotion()) { while (time < 1) step(); this.draw(); return; }
    let last = performance.now();
    const tick = (now) => {
      for (let due = Math.min(3, Math.round((now - last) / 1000 / STEP)); due > 0; due--) { step(); last = now; }
      this.draw();
      if (time < OPENING) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** A drop bursts into fingers. Off a big one fly two small ones, near enough to belong to it. */
  drop({ x, y, r, seed }) {
    const { ink } = this;
    const [cx, cy] = [x + ROOM, y + ROOM];
    ink.plunge(cx, cy, r * 1.3, 1.6, 0);
    const fingers = 5 + Math.floor(chance(seed, 0) * 3);
    for (let i = 0; i < fingers; i++) {
      const angle = ((i + chance(seed, i + 1) * 0.7) / fingers) * 6.283;
      const speed = r * (16 + 16 * chance(seed, i + 10));
      ink.push(cx + Math.cos(angle) * r * 0.7, cy + Math.sin(angle) * r * 0.7, Math.cos(angle) * speed, Math.sin(angle) * speed, Math.max(6, r * 0.55));
    }
    for (let i = 0; i < 2 && r > 9; i++) {
      const angle = chance(seed, i + 20) * 6.283;
      const far = r * (1.5 + chance(seed, i + 30) * 0.5);
      ink.plunge(cx + Math.cos(angle) * far, cy + Math.sin(angle) * far, r * 0.2, 1.2, 0);
    }
  }

  draw() {
    const { canvas, ink, host } = this;
    if (!ink.width) return;
    const { red, panel } = colors(host);
    const { gl } = ink;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    ink.draw({ red, page: panel, dark: document.documentElement.dataset.theme !== 'light', strong: 1.5 });
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.watch.disconnect();
    document.removeEventListener('themechange', this.redraw);
    this.ink.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
