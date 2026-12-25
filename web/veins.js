// The vessels under the blocks. A program in Blood lets them grow from a heart to every place (`liquid/src/vein.blood`);
// this file draws them, and sends every beat of the heart down their ways.
import { Memory, blood, program } from './wet.js';

const [NODE, PIECE] = [8, 8]; // numbers in a row, as in `vein.blood`
const MOST = 6000; // pieces
const FRONTS = 4; // beats on their way at the same time
const FAST = 620; // pixels a beat runs in a second
const FAR = 1500; // where a beat is spent

const PIECES = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 box; uniform vec4 fronts, force; uniform float grown;
out vec2 p; flat out vec4 A, B;
float beat(float way) { vec4 behind = fronts - way; vec4 lit = mix(exp(behind / 14.), exp(-behind / 110.), step(0., behind)) * force; return max(max(lit.x, lit.y), max(lit.z, lit.w)); }
void main() {
  A = a; B = b;
  A.z *= 1. + .45 * beat(a.w); B.z *= 1. + .45 * beat(b.w);
  A.w = beat(a.w); B.w = beat(b.w);
  float far = max(A.z, B.z) + 1.5;
  vec2 way = normalize(b.xy - a.xy + 1e-4), side = vec2(-way.y, way.x);
  p = mix(a.xy - way * far, b.xy + way * far, float(gl_VertexID >> 1)) + side * far * (float(gl_VertexID & 1) * 2. - 1.);
  gl_Position = a.w > grown ? vec4(2, 2, 0, 1) : vec4(p.x / box.x * 2. - 1., 1. - p.y / box.y * 2., 0, 1);
}`;
const VESSEL = `#version 300 es
precision highp float; in vec2 p; flat in vec4 A, B; uniform vec3 calm, lit; uniform float ratio; out vec4 o;
void main() {
  vec2 way = B.xy - A.xy, off = p - A.xy; float s = clamp(dot(off, way) / max(dot(way, way), 1e-3), 0., 1.);
  float r = mix(A.z, B.z, s), away = length(off - way * s), one = .5 / ratio;
  // One thinner than a point of the screen is fainter instead.
  float body = (1. - smoothstep(max(r, one) - one, max(r, one) + one, away)) * min(1., r / one);
  float beat = mix(A.w, B.w, s), round = 1. - .3 * smoothstep(.2, 1., away / max(r, .7)) * step(1.2, r);
  float a = body * mix(.5 + .5 * smoothstep(.4, 2.6, r), 1., beat);
  o = vec4(mix(calm, lit, beat) * round * a, a);
}`;

export class Veins {
  /** Behind the content of `host`. Null where the browser can't. */
  static async behind(host) {
    const canvas = document.createElement('canvas');
    canvas.className = 'veins';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const exports = await blood();
    return host.isConnected ? new Veins(host, canvas, gl, exports) : null;
  }

  constructor(host, canvas, gl, exports) {
    Object.assign(this, { host, canvas, gl, blood: exports, memory: new Memory(exports), count: 0, fronts: [], grown: 0, full: FAR * 2, most: 1.5 }); // `full` is how far they have grown when they are done
    this.draws = program(gl, PIECES, VESSEL);
    this.buffer = gl.createBuffer();
    this.many = gl.createVertexArray();
    gl.bindVertexArray(this.many);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const place of [0, 1]) { gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 4, gl.FLOAT, false, PIECE * 4, place * 16); gl.vertexAttribDivisor(place, 1); }
    canvas.addEventListener('webglcontextlost', () => { this.gone = true; canvas.remove(); });
    host.prepend(canvas);
  }

  /**
   * Lets them grow over a room at (`left`, `top`) of the host. `heart` is where they come from, and `ends` are places served
   * first, as [x, y, need]. `many` is how many more there are, `seed` makes the net its own.
   */
  grow({ left, top, width, height, heart, ends, many, seed }) {
    this.fit(left, top, width, height);
    this.run('liquid_veins', ends.map(([x, y, need]) => [x - left, y - top, need]), 2 * (many + ends.length) + 2, [width, height, heart[0] - left, heart[1] - top, many, seed, 0.42, 0]);
  }

  /** The life of a repository as one vessel: `months` are the stars of each, `first` is which month of a year the first one is. Answers where the twigs end, as [x, y]. */
  family(width, height, months, first) {
    this.fit(0, 0, width, height);
    const places = this.run('liquid_family', months.map((stars) => [stars, 0, 0]), months.length * 22 + 80, [width, height, first, width < 500 ? 900 : 2600, 0.5, 0, 0, 0]);
    return months.map((_, i) => [places[i * 3 + 1], places[i * 3 + 2]]);
  }

  fit(left, top, width, height) {
    const ratio = Math.min(this.most, devicePixelRatio || 1);
    if (this.width !== width || this.height !== height || this.ratio !== ratio) { this.canvas.width = width * ratio; this.canvas.height = height * ratio; }
    Object.assign(this, { width, height, ratio });
    Object.assign(this.canvas.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }

  /** Calls the program with rows of three numbers and up to so many nodes, and keeps what it drew. Answers what it made of the rows. */
  run(name, rows, nodes, set) {
    const { memory: m, gl } = this;
    const sizes = { rows: rows.length * 3, nodes: nodes * NODE, pieces: MOST * PIECE, set: 8 };
    for (const [part, size] of Object.entries(sizes)) m.want(part, Math.max(1, size));
    m.view('rows', sizes.rows).set(rows.flat());
    m.view('set', 8).set(set);
    this.count = this.blood[name](...Object.entries(sizes).flatMap(([part, size]) => m.part(part, size)));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, m.view('pieces', this.count * PIECE), gl.STATIC_DRAW);
    this.stale = true;
    return Array.from(m.view('rows', sizes.rows));
  }

  /** Nothing is left of them. */
  wither() { if (this.count) this.stale = true; this.count = 0; }

  /** The heart beats once. */
  beat(force = 1) { if (this.fronts.length < FRONTS) this.fronts.push({ way: 0, force }); }

  /** Goes on by `dt` seconds. Answers whether anything still moves. */
  step(dt) {
    for (const front of this.fronts) front.way += FAST * dt;
    this.fronts = this.fronts.filter(({ way }) => way < FAR);
    this.grown = Math.min(this.full, this.grown + dt * 1100);
    return this.fronts.length > 0 || this.grown < this.full;
  }

  /** `calm` and `lit` are the colors of a vessel at rest, and where a beat passes. */
  draw(calm, lit) {
    const { gl, draws, fronts, canvas } = this;
    if (this.gone || !(this.stale || fronts.length || this.moved || this.grown !== this.shown)) return;
    this.shown = this.grown;
    this.stale = false;
    this.moved = fronts.length > 0; // one more picture, without the last beat
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // Where pieces lie over each other they are one vessel.
    gl.blendEquation(gl.MAX);
    gl.useProgram(draws.made);
    const four = (of) => Array.from({ length: FRONTS }, (_, i) => (fronts[i] ? of(fronts[i]) : 0));
    gl.uniform2f(draws.at('box'), this.width, this.height);
    gl.uniform4f(draws.at('fronts'), ...four(({ way }) => way));
    gl.uniform4f(draws.at('force'), ...four(({ way, force }) => force * (1 - way / FAR)));
    gl.uniform1f(draws.at('grown'), this.grown);
    gl.uniform1f(draws.at('ratio'), this.ratio);
    gl.uniform3f(draws.at('calm'), ...calm);
    gl.uniform3f(draws.at('lit'), ...lit);
    gl.bindVertexArray(this.many);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }

  destroy() {
    this.gone = true;
    this.memory.free();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.remove();
  }
}
