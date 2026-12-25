// Lets the interface run without a server: what it asks the server for is answered by `worker.js`. This file
// loads instead of `app.js`, and loads that one when the way is laid.
import { Key } from './key.js';
import { site } from './util.js';

site.still = true;

const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
const asked = new Map();
let number = 0;
let loaded = 0;
let ready;
let failed;
const started = new Promise((done, stop) => { ready = done; failed = stop; });
started.catch((error) => console.error(error));

const key = new Key((token) => {
  worker.postMessage({ token });
  // What GitHub refused before may work now, so a page that says so is opened anew.
  document.dispatchEvent(new Event('again'));
});
worker.postMessage({ token: key.token });
worker.onerror = () => failed(new Error('the program did not load'));
worker.onmessage = ({ data }) => {
  if (data.loading) loaded = data.loading;
  if (data.ready) { worker.postMessage({ token: key.token }); ready(true); }
  if (data.broken) failed(new Error(data.broken));
  if (data.trouble) key.trouble(data.trouble);
  if (data.id) { asked.get(data.id)(data); asked.delete(data.id); }
};

async function ask(address) {
  await started;
  number += 1;
  return new Promise((done) => { asked.set(number, done); worker.postMessage({ id: number, address }); });
}

const json = (status, content) => new Response(JSON.stringify(content), { status, headers: { 'Content-Type': 'application/json' } });
const real = window.fetch;
window.fetch = async (address, options) => {
  if (typeof address !== 'string' || !address.startsWith('/-/') || address.startsWith('/-/web/')) return real(address, options);
  options?.signal?.throwIfAborted();
  const patience = new Promise((done) => { setTimeout(done, 1200, false); });
  try {
    if (!await Promise.race([started, patience])) return json(202, { error: 'pending', message: `Loading what this site knows: ${loaded}%` });
    const { status, type, timing, body } = await ask(address);
    return new Response(body, { status, headers: { 'Content-Type': type, 'Server-Timing': timing } });
  } catch { return json(502, { error: 'upstream', message: '' }); }
};

/* Pictures of the server are drawn here as well: most repositories have none among the files. */
const wanted = new WeakMap(); // the address last asked for in each `img`
site.picture = async (img, address) => {
  wanted.set(img, address);
  const { status, type, body } = await ask(address);
  if (status !== 200 || wanted.get(img) !== address) return;
  if (img.src) URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(new Blob([body], { type }));
};

await import('./app.js');
