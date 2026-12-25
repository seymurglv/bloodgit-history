// What everything wet on the page shares: the Blood program that moves it, its memory, and a little WebGL.

let compiled;
const module = () => (compiled ??= fetch(new URL('liquid.wasm', import.meta.url)).then((response) => response.arrayBuffer()).then((bytes) => WebAssembly.compile(bytes)));
/** A fresh copy of the Blood program (`liquid/`), with memory of its own. */
export async function blood() {
  const { exports } = await WebAssembly.instantiate(await module(), {});
  exports.__wasm_call_ctors?.();
  return exports;
}

/** The memory of the Blood program, by name. Its size changes the place of everything, so views are made when needed. */
export class Memory {
  constructor(exports) { this.exports = exports; this.at = {}; this.room = {}; }
  /** Makes room for `count` numbers, and forgets what was there if they don't fit. */
  want(name, count) {
    if (this.room[name] >= count) return;
    if (this.at[name]) this.exports.blood_free(this.at[name], this.room[name] * 4);
    const at = this.exports.blood_alloc(count * 4, 16) >>> 0;
    if (!at) throw new Error('no memory for the drops');
    this.at[name] = at;
    this.room[name] = count;
  }
  free() { for (const name of Object.keys(this.at)) this.exports.blood_free(this.at[name], this.room[name] * 4); Object.assign(this, { at: {}, room: {} }); }
  view(name, count = this.room[name], from = 0) { return new Float32Array(this.exports.memory.buffer, this.at[name] + from * 4, count); }
  /** A part of an array, as the program takes it: where it is, and how long. */
  part(name, count, from = 0) { return [this.at[name] + from * 4, count]; }
  /** Lets two arrays of the same size change places. */
  swap(a, b) { [this.at[a], this.at[b], this.room[a], this.room[b]] = [this.at[b], this.at[a], this.room[b], this.room[a]]; }
}

/** The corners of one triangle that covers everything. */
export const WHOLE = `#version 300 es
out vec2 at; void main() { at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(at * 2. - 1., 0, 1); }`;

export function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) || 'the drops could not be drawn');
  const places = new Map();
  return { made, at: (name) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name)); return places.get(name); } };
}

let sheen;
/** The light on a round drop, white above on the left and dark below, as a picture to lay over a disc of any color. */
export function gloss() {
  if (sheen) return sheen;
  sheen = document.createElement('canvas');
  sheen.width = sheen.height = 96;
  const ctx = sheen.getContext('2d');
  const light = ctx.createRadialGradient(31, 33, 0, 48, 48, 50);
  for (const [at, tone] of [[0, '255 255 255 / .6'], [0.24, '255 255 255 / .12'], [0.55, '0 0 0 / 0'], [1, '0 0 0 / .42']]) light.addColorStop(at, `rgb(${tone})`);
  ctx.fillStyle = light;
  ctx.arc(48, 48, 48, 0, 7);
  ctx.fill();
  return sheen;
}

/** So much of one color in another, both as #rrggbb. */
export const blend = (a, b, part) => { const [p, q] = [rgb(a), rgb(b)]; return `rgb(${p.map((v, i) => Math.round((v * part + q[i] * (1 - part)) * 255)).join(' ')})`; };
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
