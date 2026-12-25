// Starts the site's program, `engine.blood`, and asks it for addresses as one would ask the server.

const text = new TextDecoder();
const encode = (s) => new TextEncoder().encode(s);

/**
 * `records` and `fonts` are what the server reads from its files, and so is `template`, which only whole
 * pages need, with the site's address, `origin`. `world` is what the program can reach:
 * `send(name)` has a repository read, `find(question)` gives an answer that is there or notes that it isn't,
 * `missing()` says whether one wasn't, `hasToken()`. Returns a function that answers an address.
 */
export async function startEngine(wasm, { records, fonts, template = '', origin = '' }, world) {
  let engine;
  let question; // the address the program is about to receive
  let answer;
  let found;
  const bytes = () => new Uint8Array(engine.memory.buffer);
  const read = (at, length) => text.decode(bytes().slice(at >>> 0, (at >>> 0) + (length >>> 0)));
  const env = {
    bh_now: () => performance.now(),
    bh_wall: () => Date.now(),
    bh_dice: () => crypto.getRandomValues(new Uint32Array(1))[0],
    // The program is a loop that waits here. Waiting means leaving the module with its stack put aside
    // (Asyncify) and coming back to the same place with the next address.
    bh_next(into) {
      if (engine.asyncify_get_state() !== 2) { engine.asyncify_start_unwind(aside); return 0; }
      engine.asyncify_stop_rewind();
      bytes().set(question, into >>> 0);
      return question.length;
    },
    bh_answer(status, kind, kindLength, timing, timingLength, body, bodyLength) {
      answer = { status, type: read(kind, kindLength), timing: read(timing, timingLength), body: bytes().slice(body >>> 0, (body >>> 0) + (bodyLength >>> 0)) };
    },
    bh_send: (at, length) => Number(world.send(read(at, length))),
    bh_find(at, length) {
      const here = world.find(read(at, length));
      if (here === undefined) return -1;
      found = encode(here);
      return found.length;
    },
    bh_take: (into) => bytes().set(found, into >>> 0),
    bh_missing: () => Number(world.missing()),
    bh_has_token: () => Number(world.hasToken()),
  };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  engine = instance.exports;
  engine.__wasm_call_ctors?.();
  const put = (content) => {
    const at = engine.blood_alloc(content.length, 16) >>> 0;
    if (!at) throw new Error('no memory for the data');
    bytes().set(content, at);
    return [at, content.length];
  };
  const [aside] = put(new Uint8Array(1 << 16));
  new Uint32Array(engine.memory.buffer, aside, 2).set([aside + 8, aside + (1 << 16)]);
  const inputs = [records, encode(template), ...fonts, encode(origin)].flatMap(put);
  engine.bh_run(...inputs);
  if (engine.asyncify_get_state() !== 1) throw new Error('the engine did not start');
  engine.asyncify_stop_unwind();

  const ask = (address) => {
    question = encode(address);
    if (question.length > 4096) return { status: 414, type: 'text/plain', timing: '', body: new Uint8Array() };
    engine.asyncify_start_rewind(aside);
    engine.bh_run(...inputs);
    engine.asyncify_stop_unwind();
    return answer;
  };
  /** A browser's clock is too coarse for one drawing, so it is drawn until 20 ms have passed. */
  const timed = (address) => {
    const started = performance.now();
    let drawings = 0;
    let last;
    do { last = ask(address); drawings += 1; } while (performance.now() - started < 20);
    return { ...last, timing: `draw;dur=${((performance.now() - started) / drawings).toFixed(3)}` };
  };
  return (address) => (address.startsWith('/-/chart.svg') ? timed(address) : ask(address));
}
