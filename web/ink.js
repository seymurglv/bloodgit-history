// Ink in water. Blood moves it (`liquid/src/ink.blood`): it is let out along a line, sinks because it is heavier than the
// water, and curls on the way down. This file keeps its fields and lights them.
import { Memory, WHOLE, program, rgb } from './wet.js';

const FINE = 3; // cells of ink in a cell of water, both ways
const ROUNDS = 8; // how thoroughly the water settles in each step

// Thin ink is a veil and thick ink is solid. On paper it takes light away, on black it gives it back.
const SHADE = `#version 300 es
precision highp float; in vec2 at; uniform sampler2D ink; uniform vec2 cells, part; uniform vec3 red, page; uniform float dark, strong; uniform vec4 edge; out vec4 o;
// Smooth between cells, also in its slope: four reads for sixteen cells.
float d(vec2 p) {
  p = p * cells - .5; vec2 i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, pa = (i - .5 + w1 / a) / cells, pb = (i + 1.5 + w3 / b) / cells;
  return a.y * (a.x * texture(ink, pa).r + b.x * texture(ink, vec2(pb.x, pa.y)).r) + b.y * (a.x * texture(ink, vec2(pa.x, pb.y)).r + b.x * texture(ink, pb).r);
}
void main() {
  vec2 p = vec2(at.x, 1. - at.y) * part; vec2 one = 1. / cells;
  float here = d(p);
  // Threads thinner than the cells would blur, so what stands out from its surroundings stands out a little more.
  vec2 far = one * 2.6;
  float round = (texture(ink, p + far).r + texture(ink, p - far).r + texture(ink, p + vec2(far.x, -far.y)).r + texture(ink, p + vec2(-far.x, far.y)).r) * .25;
  here = max(0., here + (here - round) * 1.1) * strong;
  // It comes out of nothing where the picture goes on outside its frame.
  here *= smoothstep(edge.x, edge.y, p.x) * (1. - smoothstep(edge.z, edge.w, p.x));
  if (here < .002) discard;
  vec2 slope = vec2(d(p + vec2(one.x, 0)) - d(p - vec2(one.x, 0)), d(p + vec2(0, one.y)) - d(p - vec2(0, one.y))) * strong;
  vec3 n = normalize(vec3(-slope * 3.2, 1.));
  float lit = dot(n, normalize(vec3(-.45, -.75, .62)));
  float shine = pow(max(0., dot(n, normalize(vec3(-.3, -.55, 1.)))), 60.) * smoothstep(.25, .9, here);
  if (dark > .5) {
    // Deep and brown where it is thin, red where it is thick, and lit from above.
    float body = 1. - exp(-here * 1.9);
    vec3 c = mix(red * vec3(.34, .12, .3), red * vec3(1.02, .9, .95), smoothstep(.05, .95, body)) * smoothstep(0., .5, body) * (.42 + .82 * lit);
    c += vec3(1., .34, .32) * pow(clamp(here - .5, 0., 1.), 2.) * .4 + vec3(1., .8, .78) * shine * .16;
    o = vec4(c, clamp(max(c.r, body), 0., 1.));
  } else {
    vec3 through = exp(-here * (1.05 - .35 * lit) * (vec3(1.02) - red) * vec3(1.5, 2.1, 1.9));
    float least = min(through.g, min(through.r, through.b));
    o = vec4(page * (through - least) + vec3(1) * shine * .08, 1. - least);
  }
}`;

export class Ink {
  /** `cell` is the size of a cell of water in CSS pixels. */
  constructor(gl, blood, cell = 8) {
    Object.assign(this, { gl, blood, memory: new Memory(blood), cell, time: 0, spent: 0 });
    this.shade = program(gl, WHOLE, SHADE);
    this.texture = gl.createTexture();
  }

  /** Fits the water to a box of so many CSS pixels. What was in it is gone. */
  size(width, height) {
    if (width === this.width && height === this.height) return;
    const wide = Math.ceil(width / this.cell / 4) * 4;
    const high = Math.max(5, Math.ceil(height / this.cell));
    Object.assign(this, { walls: '', width, height, wide, high, cells: wide * high, across: wide * FINE, down: high * FINE });
    const { memory: m, cells } = this;
    for (const name of ['u', 'v', 'old_u', 'old_v', 'open', 'full']) { m.want(name, cells); m.view(name, cells).fill(0); }
    for (const name of ['ink', 'next']) { m.want(name, cells * FINE * FINE); m.view(name).fill(0); }
    for (const name of ['line', 'strength']) { m.want(name, this.across); m.view(name).fill(0); }
    m.want('set', 9);
    m.view('full', cells).fill(1);
    const open = m.view('open', cells);
    for (let i = 0; i < cells; i++) open[i] = i % wide > 0 && i % wide < wide - 1 && i >= wide && i < cells - wide ? 1 : 0;
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, this.across, this.down, 0, gl.RED, gl.FLOAT, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  /** CSS pixels from the left to the middle of a column of ink. */
  middle(column) { return ((column + 0.5) * this.cell) / FINE; }

  /** Puts walls where the picture ends: left, right and at the floor, in CSS pixels. */
  between(left, right, floor) {
    const { memory: m, cells, wide, cell } = this;
    const [a, b, c] = [Math.max(1, Math.floor(left / cell)), Math.min(wide - 1, Math.ceil(right / cell)), Math.min(this.high - 1, Math.ceil(floor / cell))];
    const key = `${a} ${b} ${c}`;
    if (key === this.walls) return;
    this.walls = key;
    const open = m.view('open', cells);
    for (let i = 0; i < cells; i++) open[i] = i % wide >= a && i % wide < b && i >= wide && i < c * wide ? 1 : 0;
    for (const [name, back] of [['u', 1], ['v', wide]]) { const speed = m.view(name, cells); for (let i = wide; i < cells; i++) if (!open[i] || !open[i - back]) speed[i] = 0; }
  }

  /** Tells where the ink comes from: `line(x)` is a height and `strength(x)` 0..1, both at CSS pixels; null for nowhere. */
  from(line, strength) {
    const { memory: m, across, down } = this;
    const [rows, runs] = [m.view('line', across), m.view('strength', across)];
    for (let i = 0; i < across; i++) {
      const x = this.middle(i);
      const y = line(x);
      rows[i] = y == null ? down : (y * FINE) / this.cell;
      runs[i] = y == null ? 0 : strength(x);
    }
  }

  /** Moves on by `dt` seconds. `flow` is how much the line lets out, `keep` how much of the ink is left after a second. */
  step(dt, { flow = 0, keep = 0.9, calm = 0.35, weight = 36, swirl = 18, fall = 0.8 } = {}) {
    const { memory: m, cells, across } = this;
    this.time += dt;
    m.view('set', 9).set([FINE, dt, weight, swirl, keep ** dt, calm ** dt, this.time, flow, fall]);
    const from = performance.now();
    this.blood.liquid_ink(...['ink', 'next'].flatMap((name) => m.part(name, cells * FINE * FINE)), ...['u', 'v', 'old_u', 'old_v', 'open', 'full'].flatMap((name) => m.part(name, cells)), ...m.part('line', across), ...m.part('strength', across), this.wide, ROUNDS, ...m.part('set', 9));
    this.spent = performance.now() - from;
    m.swap('ink', 'next');
  }

  /** A drop falls in at a place in CSS pixels. */
  plunge(x, y, size, amount, speed) {
    const { memory: m, cells } = this;
    const k = FINE / this.cell;
    this.blood.liquid_plunge(...m.part('ink', cells * FINE * FINE), ...m.part('u', cells), ...m.part('v', cells), this.wide, FINE, x * k, y * k, size * k, amount, speed);
  }

  /** Pushes the water around a place, in CSS pixels and pixels a second. */
  push(x, y, u, v, reach = 34) {
    const { memory: m, wide, high, cells, cell } = this;
    const [cx, cy, r] = [x / cell, y / cell, reach / cell];
    const [gu, gv] = [m.view('u', cells), m.view('v', cells)];
    for (let row = Math.max(1, Math.floor(cy - r)); row < Math.min(high - 1, cy + r); row++) for (let column = Math.max(1, Math.floor(cx - r)); column < Math.min(wide - 1, cx + r); column++) {
      const near = 1 - ((column - cx) ** 2 + (row - cy) ** 2) / r ** 2;
      if (near <= 0) continue;
      const i = row * wide + column;
      gu[i] += (u / cell - gu[i]) * near * 0.4;
      gv[i] += (v / cell - gv[i]) * near * 0.4;
    }
  }

  /** Draws into the view that is set, over what is there. `edge`: where it begins and ends from left to right, in CSS pixels. */
  draw({ red, page, dark, strong = 1, edge = [-2, -1, this.width + 1, this.width + 2] }) {
    const { gl, memory: m, across, down, cells } = this;
    const { made, at } = this.shade;
    gl.useProgram(made);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, across, down, gl.RED, gl.FLOAT, m.view('ink', cells * FINE * FINE));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // The water is a little bigger than the box it was fitted to, so the box is a part of the picture.
    const [wide, high] = [(across * this.cell) / FINE, (down * this.cell) / FINE];
    gl.uniform2f(at('part'), this.width / wide, this.height / high);
    gl.uniform2f(at('cells'), across, down);
    gl.uniform3f(at('red'), ...rgb(red));
    gl.uniform3f(at('page'), ...rgb(page));
    gl.uniform1f(at('dark'), dark ? 1 : 0);
    gl.uniform1f(at('strong'), strong);
    gl.uniform4f(at('edge'), ...edge.map((x) => x / wide));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
