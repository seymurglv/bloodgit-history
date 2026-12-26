// All the JavaScript there is. A browser starts WebAssembly only from JavaScript, and lets it touch the page only
// through JavaScript. So this file starts a program written in Blood, `page.wasm` or in a worker `engine.wasm`, and
// hands it the functions of the browser it asks for by name: `call_setProperty_ss_v` is `it.setProperty(text, text)`.
// It knows nothing about this site.
if (globalThis.document) { // the page is dark or light before it is seen
  const root = document.documentElement;
  root.classList.add('js');
  try { root.dataset.theme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark'; } catch { /* storage may be off */ }
}
(async (address) => {
  const things = [null, globalThis]; // what the program holds, by number; below zero what it holds until an event is over
  const passing = [null];
  const [utf8, bytes] = [new TextDecoder(), new TextEncoder()];
  let program, self, last, busy = true;
  const thing = (at) => (at < 0 ? passing[-at] : things[at]);
  const number = (it) => (it == null ? 0 : 1 - passing.push(it));
  const said = (it) => { last = typeof it === 'string' ? bytes.encode(it) : new Uint8Array(it ?? 0); return last.length; };
  /** Tells the program that something happened. What happens meanwhile has to wait. */
  const tell = (what, it) => {
    if (busy) { queueMicrotask(() => tell(what, it)); return; }
    busy = true;
    try { program.event(self, what, number(it)); } finally { passing.length = 1; busy = false; }
  };
  /** Text, JSON, bytes, numbers, functions and things of the browser, out of plain numbers. */
  const read = (kinds, raw) => {
    let i = 0;
    const part = (Kind) => new Kind(program.memory.buffer, raw[i++] >>> 0, raw[i++] >>> 0);
    return Array.from(kinds, (kind) => {
      if (kind === 's') return utf8.decode(part(Uint8Array));
      if (kind === 'j') return JSON.parse(utf8.decode(part(Uint8Array)));
      if (kind === 'b') return part(Uint8Array);
      if (kind === 'F') return part(Float32Array);
      const one = raw[i++];
      return kind === 'o' ? thing(one) : kind === 'f' ? (it) => tell(one, it) : one;
    });
  };
  const link = (name) => {
    const [way, member, ...rest] = name.split('_');
    const [kinds, answer] = way === 'get' ? ['', rest[0]] : way === 'set' ? [rest[0], 'v'] : rest;
    const act = {
      get: (it) => it[member],
      set: (it, value) => { it[member] = value; },
      call: (it, ...values) => it[member](...values),
      new: (_, ...values) => new globalThis[member](...values),
    }[way];
    const give = { v: () => {}, n: (it) => it, o: number, s: said, j: (it) => said(JSON.stringify(it ?? null)) }[answer];
    const plain = /^n*$/.test(kinds);
    return (it, ...raw) => { try { return give(act(thing(it), ...(plain ? raw : read(kinds, raw)))); } catch (error) { console.warn(name, error); return said(); } };
  };
  const own = {
    take: (at, length) => { new Uint8Array(program.memory.buffer, at >>> 0, length >>> 0).set(last); },
    keep: (it) => things.push(thing(it)) - 1,
    kept: () => things.length,
    release: (_, count) => { things.length = count; },
  };
  const module = await WebAssembly.compileStreaming(fetch(new URL(`${globalThis.document ? 'page' : 'engine'}.wasm`, address)));
  const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({ name }) => [name, own[name] ?? link(name)]));
  program = (await WebAssembly.instantiate(module, { env })).exports;
  if (globalThis.document?.readyState === 'loading') await new Promise((done) => { addEventListener('DOMContentLoaded', done); });
  program.__wasm_call_ctors?.();
  self = program.start();
  busy = false;
})(globalThis.document ? document.currentScript.src : location.href);
