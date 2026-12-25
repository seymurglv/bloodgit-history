// Thick blood on blocks: a film along their upper edges, drips that hang from it, and drops that fall from one block to the
// next. It can be pulled off its edge in threads, and what falls past all blocks gathers in puddles. Programs in Blood move it
// (`liquid/src/drip.blood`, `thread.blood`, `puddle.blood`) and answer with strokes; this file melts them together and lights them.
import { Memory, WHOLE, blood, program, rgb } from './wet.js';

const NODES = 132; // of film on every block
const DRIPS = 96;
const DROPS = 72;
const [BLOCK, DRIP, DROP, STROKE] = [10, 11, 5, 6]; // numbers in a row, as in `drip.blood`
const OUT = 4000;
const ROUND = 16; // the corners of a block, as in the stylesheet
const SIDE = 12; // how far down its sides the film reaches
const EDGE = { left: 24, top: 14, foot: 64 }; // around the blocks, for what hangs over
const LONG = 44; // the longest drip on the face of a block
const [NODE, LINKS] = [5, 14]; // of a thread, as in `thread.blood`
const PIECES = 240; // of the ground
const DEEP = 19; // the deepest puddle
export const GROUND = 30; // how far below the blocks the ground is
const DRIED = [0.27, 0.05, 0.035]; // the color of blood that has dried

const STROKES = `#version 300 es
layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec3 c; uniform vec2 box, from; out vec2 p; flat out vec3 A, B, C;
void main() {
  float far = max(abs(a.z), abs(b.z)) + 9.;
  vec2 low = min(a.xy, b.xy) - far, high = max(a.xy, b.xy) + far;
  p = mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1)); A = a; B = b; C = c;
  gl_Position = vec4((p + from) / box * 2. - 1., 0, 1);
}`;
// Each stroke is a round body. What it adds falls off with the distance from its skin, so where two meet they become one.
// An end with a radius below zero goes on in the next stroke: there both fade over into each other.
const MELT = `#version 300 es
precision highp float; in vec2 p; flat in vec3 A, B, C; out vec4 o;
void main() {
  vec2 way = B.xy - A.xy, off = p - A.xy; float far = max(length(way), 1e-3); vec2 to = way / far;
  float s = dot(off, to), share = 1.;
  if (A.z < 0.) share *= smoothstep(-2.5, 2.5, s); else s = max(s, 0.);
  if (B.z < 0.) share *= smoothstep(-2.5, 2.5, far - s); else s = min(s, far);
  float wide = mix(abs(A.z), abs(B.z), clamp(s / far, 0., 1.)), r = max(wide, .5);
  vec2 d = off - to * s; float skin = (dot(d, d) - r * r) / (2. * r);
  if (skin > 9. || share <= 0.) discard;
  float much = exp(-.72 * skin) * min(1., wide * 1.6) * share;
  o = vec4(C * much, much);
}`;
const LIGHT = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D melt; uniform vec2 box; uniform float dark, ratio, dry; out vec4 o;
float depth(vec2 p) { return log(max(texture(melt, p / box).a, 1e-5)) / .72 - .1; }
float rise(vec2 p) { return 2.9 * sqrt(clamp(depth(p), 0., 12.)); }
vec2 chance(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5); }
// How far it is to the next crack: blood that dries breaks into small plates.
float plate(vec2 p) {
  vec2 c = floor(p), q = p - c; float one = 9., two = 9.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 at = vec2(x, y); float far = length(at + .15 + .7 * chance(c + at) - q);
    if (far < one) { two = one; one = far; } else two = min(two, far);
  }
  return two - one;
}
void main() {
  vec2 p = vec2(at.x, at.y) * box;
  float here = depth(p);
  float body = smoothstep(-.5, .5, here * ratio * .8);
  float shade = smoothstep(-3.5, 2., depth(p - vec2(1.5, 3.5))) * (dark > .5 ? .5 : .2) * (1. - body);
  if (body + shade < .004) discard;
  vec2 e = vec2(.7, 0);
  vec3 n = normalize(vec3(rise(p - e) - rise(p + e), rise(p - e.yx) - rise(p + e.yx), 1.5));
  float lit = max(0., dot(n, normalize(vec3(-.45, -.72, .62))));
  vec4 made = texture(melt, p / box);
  vec3 tint = made.rgb / max(made.a, 1e-5); // where two colors meet, each has its share
  float old = dry * (1. - smoothstep(.45, .75, tint.r)); // what is still fresh on a dry page shines
  vec3 c = mix(tint * tint * .3, tint * .77, smoothstep(.12, .72, lit));
  c = mix(c, tint * 1.14, smoothstep(.72, 1., lit) * .75);
  // Light that went in above comes out below.
  c += tint * tint * .8 * smoothstep(.35, .95, dot(n.xy, vec2(.5, .84))) * .55;
  // What lies has a line of light along its back.
  c += (tint * .6 + .4) * smoothstep(.93, 1., dot(n, normalize(vec3(0, -.66, .75)))) * smoothstep(.5, .95, abs(n.y) / (abs(n.x) + .12 + abs(n.y))) * .42;
  // A window is mirrored in it, and a second, dim one.
  vec2 seen = 2. * n.z * n.xy;
  vec2 q = abs(seen - vec2(-.44, -.7)) - vec2(.2, .13);
  float bright = min(1., max(tint.r, max(tint.g, tint.b)) * 1.25);
  bright *= 1. - .85 * old;
  c += bright * vec3(1., .9, .88) * (1. - smoothstep(0., .1, max(q.x, q.y))) * .8;
  q = abs(seen - vec2(.62, .2)) - vec2(.05, .3);
  c += bright * vec3(1., .6, .6) * (1. - smoothstep(0., .14, max(q.x, q.y))) * .16;
  if (old > .01) c *= mix(1., mix(.3, 1.12, smoothstep(.04, .2, plate(p / 7.))), old) * (1. - .35 * old * (1. - smoothstep(0., 1.6, here)));
  o = vec4(c * body, body + shade);
}`;

const between = (low, high) => low + Math.random() * (high - low);

export class Drip {
  /** Over `host`, for so many blocks. Null where there is no WebGL 2 that can add up fine shades. */
  static async over(host, count) {
    const canvas = document.createElement('canvas');
    canvas.className = 'drip';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const exports = await blood();
    return host.isConnected ? new Drip(host, canvas, gl, exports, count) : null;
  }

  constructor(host, canvas, gl, exports, count) {
    Object.assign(this, { host, canvas, gl, blood: exports, count, memory: new Memory(exports), pours: [], tubes: [], most: 2, strokes: 0, lively: 0, spent: 0 });
    const { memory: m } = this;
    for (const [name, size] of Object.entries({ blocks: count * BLOCK, film: count * NODES, sway: count * NODES, rate: count * NODES, drips: DRIPS * DRIP, drops: DROPS * DROP, out: OUT * STROKE, set: 8 })) { m.want(name, size); m.view(name).fill(0); }
    this.sizes = { blocks: count * BLOCK, film: count * NODES, sway: count * NODES, rate: count * NODES, drips: DRIPS * DRIP, drops: DROPS * DROP, out: OUT * STROKE, set: 8 };
    m.want('thread', LINKS * NODE);
    m.want('threaded', LINKS * STROKE);
    m.want('ends', 8);
    this.dry = 0;
    this.melt = program(gl, STROKES, MELT);
    this.light = program(gl, WHOLE.replace('at * 2. - 1.', 'vec2(at.x, 1. - at.y) * 2. - 1.'), LIGHT);
    this.buffer = gl.createBuffer();
    this.shades = gl.createBuffer();
    this.tints = new Float32Array(OUT * 3);
    this.whole = gl.createVertexArray();
    this.many = gl.createVertexArray();
    gl.bindVertexArray(this.many);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const place of [0, 1]) { gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 3, gl.FLOAT, false, STROKE * 4, place * 12); gl.vertexAttribDivisor(place, 1); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shades);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    this.texture = gl.createTexture();
    this.target = gl.createFramebuffer();
    canvas.addEventListener('webglcontextlost', () => { this.gone = true; canvas.remove(); });
    host.append(canvas);
  }

  view(name) { return this.memory.view(name, this.sizes[name]); }

  /** Fits the canvas to the blocks. */
  size(width, height) {
    const ratio = Math.min(this.most, devicePixelRatio || 1);
    if (this.width === width && this.height === height && this.ratio === ratio) return;
    Object.assign(this, { width, height, ratio });
    const [w, h] = this.box = [Math.round(width + EDGE.left * 2), Math.round(height + EDGE.top + EDGE.foot)];
    const { gl, canvas } = this;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    Object.assign(canvas.style, { left: `${-EDGE.left}px`, top: `${-EDGE.top}px`, width: `${w}px`, height: `${h}px` });
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
  }

  /** Tells where a block is now, and how fast it goes. */
  place(i, { x, y, w, h, u = 0, v = 0 }) { this.view('blocks').set([x, y, w, h, u, v, i * NODES, NODES, ROUND, SIDE], i * BLOCK); }

  /** Lays the ground out: from there on drops gather below the blocks. */
  ground(width, y) {
    const { memory: m } = this;
    if (!this.pool) for (const [name, size] of [['deep', PIECES], ['billow', PIECES], ['ripple', PIECES], ['pooled', PIECES * STROKE], ['pool', 12]]) { m.want(name, size); m.view(name, size).fill(0); }
    this.pool = { x: 0, y, step: width / PIECES, quake: this.pool?.quake ?? 0, strokes: 0 };
  }
  /** Some blood that is there from the start, `amount` 0..1, in puddles of its own. */
  spill(amount) {
    const deep = this.memory.view('deep', PIECES);
    const [a, b] = [between(0, 7), between(0, 7)];
    for (let i = 2; i < PIECES - 2; i++) deep[i] = Math.max(deep[i], Math.max(0, Math.sin(i * 0.06 + a) + 0.7 * Math.sin(i * 0.153 + b) - 1.35 + amount) * 14);
  }
  /** The ground shakes, and with it what lies there. */
  quake(force) { if (this.pool) this.pool.quake += force; }

  /* Where on the film of a block of a width something is, 0..1, and back. */
  static along(part, w) { const arc = ROUND * Math.PI / 2; return Math.max(0, Math.min(w, part * (2 * (SIDE + arc) + w - 2 * ROUND) - SIDE - arc + ROUND)); }
  static part(x, w) { const arc = ROUND * Math.PI / 2; const flat = w - 2 * ROUND; return (SIDE + arc + Math.max(0, Math.min(flat, x - ROUND))) / (2 * (SIDE + arc) + flat); }

  /** Lets blood run over the upper edge of a block, from `from` (0..1) both ways. */
  pour(i, amount, { from = 0, wait = 0, time = 0.7 } = {}) {
    // It never lies evenly: broad stretches are thick, and between them the edge stays dry.
    const [a, b] = [between(0, 7), between(0, 7)];
    const want = Float32Array.from({ length: NODES }, (_, n) => {
      const s = n / NODES;
      const patch = 0.42 + 0.5 * Math.sin(s * 15 + a) + 0.33 * Math.sin(s * 37 + b);
      const corner = Math.max(0, 1 - Math.min(n, NODES - 1 - n) / 9) * 0.7;
      return Math.max(0, Math.min(1.25, patch + corner)) * 7.5 * amount;
    });
    this.pours.push({ i, want, from, age: -wait, time });
  }

  /** New drips along a block. `clear(x)` says how many pixels below the upper edge are free there. */
  hang(i, amount, w, h, clear) {
    let x = between(20, 40);
    for (; x < w - 18; x += between(15, 62) / Math.max(0.45, amount)) {
      const room = Math.min(clear(x) - 9, LONG * between(0.35, 1));
      if (room > 6) this.add(i, Drip.part(x, w), room, 0);
    }
    // Down a side one runs now and then, and only some reach the lower edge and fall.
    for (const end of [0, 1]) {
      const far = between(0.3, 1.25);
      if (Math.random() < 0.3 + amount * 0.35) this.add(i, end, (h - ROUND - SIDE) * Math.min(1, far) + 2, far >= 1 ? 1 : 0);
    }
  }

  add(i, part, room, falls, long = 0, r = 1.4) {
    const drips = this.view('drips');
    for (let d = 0; d < drips.length; d += DRIP) if (drips[d + 4] <= 0) { drips.set([i, part, long, 0, r, room, falls, 0, 0, Math.random(), 1], d); return; }
  }

  /** A drip on one side of a block runs all the way down, and drops from there. */
  fall(i) {
    const drips = this.view('drips');
    const end = Math.random() < 0.5 ? 0 : 1;
    const long = this.view('blocks')[i * BLOCK + 3] - ROUND - SIDE + 2;
    for (let d = 0; d < drips.length; d += DRIP) if (drips[d + 4] > 0 && drips[d] === i && drips[d + 1] === end) { drips[d + 5] = long; drips[d + 6] = 1; return; }
    this.add(i, end, long, 1);
  }

  /** The drips on the face of a block let go; with `all` those on its sides too. */
  loosen(i, all = false) {
    const [drips, blocks] = [this.view('drips'), this.view('blocks')];
    for (let d = 0; d < drips.length; d += DRIP) {
      if (drips[d] !== i || drips[d + 4] <= 0 || (!all && drips[d + 6])) continue;
      const [x, w] = [blocks[i * BLOCK], blocks[i * BLOCK + 2]];
      const at = Drip.along(drips[d + 1], w);
      if (drips[d + 2] > 9) this.drop(x + at + drips[d + 7], blocks[i * BLOCK + 1] + drips[d + 2] + 4, between(-12, 12), 40, drips[d + 4]);
      drips[d + 4] = 0;
    }
  }

  drop(x, y, u, v, r) {
    const drops = this.view('drops');
    for (let d = 0; d < drops.length; d += DROP) if (drops[d + 4] <= 0) { drops.set([x, y, u, v, r], d); return; }
  }

  /* Pulling */

  /** What a hand at a place can take hold of: a drip, or the blood on an upper edge. Null where there is none. */
  near(x, y, reach = 8) {
    const [drips, blocks, film] = [this.view('drips'), this.view('blocks'), this.view('film')];
    let found = null;
    let least = reach;
    for (let d = 0; d < drips.length; d += DRIP) {
      if (drips[d + 4] <= 0 || drips[d + 2] < 5) continue;
      const block = blocks.subarray(drips[d] * BLOCK, drips[d] * BLOCK + 4);
      const [root, top] = [block[0] + Drip.along(drips[d + 1], block[2]), block[1]];
      const off = Math.abs(root + drips[d + 7] - x);
      if (drips[d + 1] > 0.02 && drips[d + 1] < 0.98 && y > top - 6 && y < top + drips[d + 2] + 10 && off < least) { least = off; found = { i: drips[d], part: drips[d + 1], d }; }
    }
    if (found) return found;
    for (let i = 0; i < this.count; i++) {
      const [bx, by, w] = blocks.subarray(i * BLOCK, i * BLOCK + 3);
      if (x < bx + 14 || x > bx + w - 14 || y < by - 10 || y > by + 5) continue;
      const part = Drip.part(x - bx, w);
      if (film[i * NODES + Math.round(part * (NODES - 1))] > 1.6) return { i, part };
    }
    return null;
  }

  /** Takes hold of what `near` found. */
  pull({ i, part, d }, x, y) {
    const [drips, film, nodes] = [this.view('drips'), this.view('film'), this.memory.view('thread', LINKS * NODE)];
    let [long, room, blood] = [3, 12, 420];
    if (d != null) { [long, room] = [drips[d + 2], drips[d + 5]]; blood += long * 3 + drips[d + 4] ** 2 * 3; drips[d + 4] = 0; }
    const at = Math.round(part * (NODES - 1));
    for (let n = Math.max(0, at - 3); n <= Math.min(NODES - 1, at + 3); n++) film[i * NODES + n] *= 0.75;
    this.thread = { i, part, room, x, y, count: LINKS, held: true, free: 0, strokes: 0 };
    const root = this.root();
    for (let n = 0; n < LINKS; n++) nodes.set([root.x, root.y + (long * n) / (LINKS - 1), 0, 0, blood / (LINKS - 1)], n * NODE);
  }
  root() { const { i, part } = this.thread; const [x, y, w] = this.view('blocks').subarray(i * BLOCK, i * BLOCK + 3); return { x: x + Drip.along(part, w), y }; }
  tug(x, y) { if (this.thread?.held) Object.assign(this.thread, { x, y }); }
  letGo() { if (this.thread) this.thread.held = false; }

  /** The thread goes on by `dt`. When it is back at the edge, a drip hangs there again. */
  spin(dt) {
    const { thread, memory: m } = this;
    if (!thread) return false;
    const root = this.root();
    const ends = m.view('ends', 8);
    for (let left = dt; left > 0.0002; left -= 1 / 240) {
      ends.set([Math.min(left, 1 / 240), root.x, root.y, thread.x, thread.y, thread.held ? 1 : 0, thread.count, 0]);
      thread.strokes = this.blood.liquid_thread(...m.part('thread', LINKS * NODE), ...m.part('drops', this.sizes.drops), ...m.part('threaded', LINKS * STROKE), ...m.part('ends', 8));
      if (ends[6] < thread.count) { thread.count = ends[6]; thread.held = false; this.shake(thread.i, 0.9, thread.part); }
    }
    if (thread.held) return true;
    thread.free += dt;
    const nodes = m.view('thread', LINKS * NODE);
    const end = (thread.count - 1) * NODE;
    const long = Math.hypot(nodes[end] - root.x, nodes[end + 1] - root.y);
    if (thread.count > 2 && (thread.free < 0.5 || (thread.free < 2.4 && (ends[7] > 40 || long > 34)))) return true;
    this.thread = null;
    this.add(thread.i, thread.part, Math.max(thread.room, Math.min(long, 34)), 0, Math.min(long, 34), 2.6);
    this.shake(thread.i, 0.3, thread.part);
    return true;
  }

  /** The puddles go on by `dt`. Answers how lively they are. */
  settle(dt, hand) {
    const { pool, memory: m } = this;
    if (!pool) return 0;
    const set = m.view('pool', 12);
    let lively = 0;
    for (let left = Math.min(dt, 0.05); left > 0.0005; left -= 1 / 60) {
      set.set([Math.min(left, 1 / 60), hand.x, hand.y, hand.u, hand.v, hand.on ? 1 : 0, pool.x, pool.y, pool.step, DEEP, pool.quake, 0]);
      pool.quake = 0;
      pool.strokes = this.blood.liquid_puddle(...['deep', 'billow', 'ripple'].flatMap((name) => m.part(name, PIECES)), ...m.part('drops', this.sizes.drops), ...m.part('pooled', PIECES * STROKE), ...m.part('pool', 12));
      lively = set[11];
    }
    return lively;
  }

  /** Something hit the block: its film trembles, and with `force` some of it flies off. */
  shake(i, force, at = null) {
    const [rate, film, blocks] = [this.view('rate'), this.view('film'), this.view('blocks')];
    const [x, y, w] = blocks.subarray(i * BLOCK, i * BLOCK + 3);
    for (let n = 0; n < NODES; n++) {
      const near = at == null ? 1 : Math.exp(-(((n / NODES - at) * 9) ** 2));
      rate[i * NODES + n] += Math.sin(n * 0.55) * 9 * force * near;
      if (force > 0.8 && film[i * NODES + n] > 2 && Math.random() < 0.09 * force * near) {
        film[i * NODES + n] *= 0.75;
        this.drop(x + (n / NODES) * w, y - 5, between(-150, 150), between(-340, -150) * force, between(0.9, 2.5));
      }
    }
  }

  /** Whether a drop is in the air. */
  get raining() { const drops = this.view('drops'); for (let d = 4; d < drops.length; d += DROP) if (drops[d] > 0) return true; return false; }

  /** How much blood lies on a block, in the mean of its film. */
  wet(i) { let sum = 0; const film = this.view('film'); for (let n = 0; n < NODES; n++) sum += film[i * NODES + n]; return sum / NODES; }

  /** Moves on by `dt` seconds. Answers whether anything still moves. */
  step(dt, hand) {
    const { memory: m, sizes } = this;
    const film = this.view('film');
    for (const pour of this.pours) {
      pour.age += dt;
      if (pour.age <= 0) continue;
      const front = (pour.age / pour.time) * 1.15;
      for (let n = 0; n < NODES; n++) {
        const far = Math.abs(n / NODES - pour.from) / Math.max(pour.from, 1 - pour.from);
        if (far > front) continue;
        const k = pour.i * NODES + n;
        const add = Math.min(pour.want[n], (dt / 0.35) * 6 * Math.max(0.2, pour.want[n] / 6));
        pour.want[n] -= add;
        film[k] = Math.min(8, film[k] + add);
      }
    }
    this.pours = this.pours.filter((pour) => pour.age < pour.time + 0.6);
    const from = performance.now();
    for (let left = Math.min(dt, 0.05); left > 0.0005; left -= 1 / 60) {
      m.view('set', 8).set([Math.min(left, 1 / 60), hand.x, hand.y, hand.u, hand.v, hand.on ? 1 : 0, this.height + EDGE.foot, this.above ?? this.count]);
      this.strokes = this.blood.liquid_drip(...Object.keys(sizes).flatMap((name) => m.part(name, sizes[name])));
      this.lively = m.view('set', 8)[7];
    }
    const pulled = this.spin(Math.min(dt, 0.05));
    const waves = this.settle(dt, hand);
    this.spent = performance.now() - from;
    return this.lively > 0.6 || this.pours.length > 0 || pulled || waves > 1.5;
  }

  /** `tubes`: [{ x, y, w, r, share, tint }], glass tubes to fill, lying. `more(put)` adds strokes of its own. All without a tint are red. */
  draw(red) {
    const { gl, box, ratio, tints } = this;
    if (this.gone || !box) return;
    const out = this.view('out');
    let count = Math.min(this.strokes, OUT - this.tubes.length);
    const fresh = rgb(red);
    const usual = fresh.map((v, i) => v + (DRIED[i] - v) * this.dry);
    for (let i = 0; i < count; i++) tints.set(usual, i * 3);
    const put = (stroke, tint = usual) => { if (count >= OUT) return; out.set(stroke, STROKE * count); tints.set(tint, 3 * count++); };
    for (const { x, y, w, r, share, show, tint } of this.tubes) if (show > 0.02) put([x + r, y, r * show, x + r + Math.max(0, w - 2 * r) * share, y, r * show], tint ?? fresh);
    const { pool, thread, memory: m } = this;
    if (pool) for (let i = 0; i < pool.strokes; i++) put(m.view('pooled', STROKE, i * STROKE));
    if (thread) for (let i = 0; i < thread.strokes; i++) put(m.view('threaded', STROKE, i * STROKE));
    this.more?.(put);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, ...box);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.melt.made);
    gl.uniform2f(this.melt.at('box'), ...box);
    gl.uniform2f(this.melt.at('from'), EDGE.left, EDGE.top);
    gl.bindVertexArray(this.many);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, count * STROKE), gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shades);
    gl.bufferData(gl.ARRAY_BUFFER, tints.subarray(0, count * 3), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(this.light.made);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform2f(this.light.at('box'), ...box);
    gl.uniform1f(this.light.at('dark'), document.documentElement.dataset.theme !== 'light' ? 1 : 0);
    gl.uniform1f(this.light.at('ratio'), ratio);
    gl.uniform1f(this.light.at('dry'), this.dry);
    gl.bindVertexArray(this.whole);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() { this.gone = true; this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); }
}
