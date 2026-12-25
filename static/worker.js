// The site's server, inside the visitor's browser: it runs the program, asks GitHub and Hacker News what the
// program wants to know, and keeps what was read. The page talks to it in `page.js`.
import { startEngine } from './engine.js';

const GITHUB = 'https://api.github.com/';
const TOGETHER = 3; // repositories read at the same time
const KEPT = 300; // repositories kept in the browser

let token = '';
let ask; // answers an address, once the program runs

/* What was read before, in the browser's own database. The site works without it. */

const store = new Promise((done) => {
  try {
    const request = indexedDB.open('bloodgit-history', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records', { keyPath: 'name' });
    request.onsuccess = () => done(request.result);
    request.onerror = request.onblocked = () => done(null);
  } catch { done(null); }
});
async function records(mode, act) {
  const db = await store;
  if (!db) return null;
  return new Promise((done) => {
    const change = db.transaction('records', mode);
    const request = act(change.objectStore('records'));
    change.oncomplete = () => done(request?.result ?? null);
    change.onerror = change.onabort = () => done(null);
  });
}
const saved = async () => ((await records('readonly', (all) => all.getAll())) ?? []).sort((a, b) => b.fetched - a.fetched);
const forget = () => records('readwrite', (all) => all.clear());
async function keep(json) {
  const { repo, fetched } = JSON.parse(json);
  await records('readwrite', (all) => all.put({ name: repo.toLowerCase(), fetched, json }));
  for (const { name } of (await saved()).slice(KEPT)) await records('readwrite', (all) => all.delete(name));
}

/* GitHub and Hacker News */

/** Asks one question of the program. The answer ends with a line that says how it went, as the program expects. */
async function carry(question) {
  const cut = question.indexOf('\n');
  const [address, body] = cut < 0 ? [question] : [question.slice(0, cut), question.slice(cut + 1)];
  // The token is GitHub's alone.
  const headers = token && address.startsWith(GITHUB) ? { Authorization: `Bearer ${token}` } : {};
  try {
    const response = await fetch(address, { method: body === undefined ? 'GET' : 'POST', body, headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000) });
    const words = await response.text();
    return `${words}\n${response.status} ${response.headers.get('x-ratelimit-remaining') ?? 1} ${response.headers.get('x-ratelimit-reset') ?? 0}`;
  } catch { return '\n0'; }
}

let desk = { answers: new Map(), wanted: [] }; // of the reading that runs now
const world = {
  send(name) {
    if (!waiting.includes(name)) waiting.push(name);
    setTimeout(readNext); // the program is busy with the question that led here
    return true;
  },
  find(question) {
    const answer = desk.answers.get(question);
    if (answer === undefined) desk.wanted.push(question);
    return answer;
  },
  missing: () => desk.wanted.length > 0,
  hasToken: () => token !== '',
};

const waiting = [];
let reading = 0;
function readNext() {
  while (waiting.length && reading < TOGETHER) {
    reading += 1;
    read(waiting.shift()).finally(() => { reading -= 1; readNext(); });
  }
}

/** Runs the reading of a repository again and again, each time with the answers that were missing the last time. */
async function read(name) {
  const mine = { answers: new Map(), wanted: [] };
  const began = Math.floor(Date.now() / 1000);
  for (;;) {
    mine.wanted = [];
    desk = mine;
    const { status, body } = ask(`/-/read/${began}/${name}`);
    const words = new TextDecoder().decode(body);
    if (status === 200) { await keep(words); return; }
    if (status !== 202) { postMessage({ trouble: JSON.parse(words) }); return; }
    await Promise.all(mine.wanted.map(async (question) => mine.answers.set(question, await carry(question))));
  }
}

/* Loading */

async function load(name, tell) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const parts = [];
  const reader = response.body.getReader();
  for (let got = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    tell?.(got);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** The records of the site with the visitor's own behind them, as one JSON list. */
async function joined(site, own) {
  const end = site.lastIndexOf(93); // the closing bracket
  return new Uint8Array(await new Blob([site.subarray(0, end), ...own.map(({ json }) => `,\n${json}`), '\n]\n']).arrayBuffer());
}

async function start() {
  const setup = await (await fetch(new URL('setup.json', import.meta.url))).json();
  let told = 0;
  const [wasm, site, own, ...fonts] = await Promise.all([
    load('engine.wasm'),
    load('records.json', (got) => {
      const part = Math.min(99, Math.floor((got / setup.size) * 100));
      if (part >= told + 5) { told = part; postMessage({ loading: part }); }
    }),
    saved(),
    ...setup.fonts.map((name) => load(name)),
  ]);
  const run = (list) => startEngine(wasm, { records: list, fonts }, world);
  if (!own.length) return run(site);
  try { return await run(await joined(site, own)); } catch {
    // Something in the browser's database can't be used, so the site starts without it.
    await forget();
    return run(site);
  }
}

const started = new Promise((begin) => { onmessage = ({ data }) => { token = data.token ?? ''; begin(); }; }).then(start);
started.then((answers) => {
  ask = answers;
  onmessage = ({ data }) => {
    if (data.token !== undefined) { token = data.token; ask('/-/token'); return; }
    const { status, type, timing, body } = ask(data.address);
    postMessage({ id: data.id, status, type, timing, body }, [body.buffer]);
  };
  postMessage({ ready: true });
}).catch((error) => postMessage({ broken: error.message }));
