// Small shared helpers: dates, numbers, markup and the API.
export const DAY = 86_400_000;

const format = (options) => { const f = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }); return (day) => f.format(day * DAY).replace(/Sept\b/, 'Sep'); };
export const shortDate = format({ day: 'numeric', month: 'short' });
export const longDate = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const fullDate = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const monthYear = format({ month: 'long', year: 'numeric' });

export const isoDate = (day) => new Date(day * DAY).toISOString().slice(0, 10);

/** "7 to 28 Sep 2023", without repeating the month or year. */
export function dateRange(from, to) {
  if (from === to) return longDate(from);
  const [a, b] = [new Date(from * DAY), new Date(to * DAY)];
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${longDate(from)} to ${longDate(to)}`;
  return `${a.getUTCMonth() === b.getUTCMonth() ? a.getUTCDate() : shortDate(from)} to ${longDate(to)}`;
}

export const number = (n) => Math.round(n).toLocaleString('en-US');
export const compact = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : String(n));
export const plural = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`;
/** What a visitor does to a thing here: a finger taps, a mouse clicks. */
export const press = matchMedia('(hover: none)').matches ? 'Tap' : 'Click';
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Writes a number. With `slow`, the digits that differ roll in. */
export function slide(el, text, slow) {
  const old = el.dataset.text ?? '';
  if (old === text) return;
  el.dataset.text = text;
  if (!slow || reducedMotion()) { el.textContent = text; return; }
  el.replaceChildren(...[...text].map((letter, i) => {
    const span = document.createElement('span');
    span.textContent = letter;
    if (old[old.length - text.length + i] !== letter) { span.className = 'turn'; span.style.setProperty('--i', i); }
    return span;
  }));
}

/** The part after the slash, or the whole name where two repositories share it. */
export function shortNames(repos) {
  const last = repos.map((r) => r.split('/')[1]);
  return last.map((name, i) => (last.some((other, j) => j !== i && other.toLowerCase() === name.toLowerCase()) ? repos[i] : name));
}

/** Cuts a name to `room` letters, from the end that keeps it different from the others. */
export function cutName(name, room, others) {
  if (name.length <= room) return name;
  const keep = Math.max(3, room - 1);
  const head = name.slice(0, keep);
  return others.some((other) => other !== name && other.startsWith(head)) ? `…${name.slice(-keep)}` : `${head}…`;
}

/** Accepts owner/name or a GitHub address; answers null for anything else. */
export function parseRepo(text) {
  const clean = text.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/[?#].*$/, '');
  const [owner, name] = clean.split('/');
  const bare = name?.replace(/\.git$/, '');
  if (!/^[a-z\d](?:[a-z\d_-]{0,37}[a-z\d])?$/i.test(owner ?? '')) return null;
  if (!/^[\w.-]{1,100}$/.test(bare ?? '') || /^\.{1,2}$/.test(bare)) return null;
  return `${owner}/${bare}`;
}

/** Adds a running total to a repository from the API: `sums[i]` is the total after day `i`. */
export function withSums(repo) {
  const sums = new Float64Array(repo.daily.length);
  let total = 0;
  repo.daily.forEach((stars, i) => { total += stars; sums[i] = total; });
  return { ...repo, sums };
}

/** Total stars at a day that may be fractional, counted from the repository's first day. */
export function starsAt(repo, day) {
  if (day < 0 || !repo.sums.length) return 0;
  const i = Math.min(Math.floor(day), repo.sums.length - 1);
  const before = i ? repo.sums[i - 1] : 0;
  return before + (repo.sums[i] - before) * Math.min(1, day - i);
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Markup { constructor(text) { this.text = text; } toString() { return this.text; } }
const render = (v) => (v instanceof Markup ? v.text : Array.isArray(v) ? v.map(render).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ESCAPES[c]));
/** Tagged template that escapes every value except markup made by `html` itself. */
export const html = (parts, ...values) => new Markup(parts.reduce((out, part, i) => out + render(values[i - 1]) + part));

/** `still`: no server stands behind the page, so nobody draws a picture for a README or a chat when it is asked for.
 *  `picture`: shows in an `img` what the server draws under an address. */
export const site = { still: false, picture(img, address) { img.src = address; } };

export class ApiError extends Error {
  constructor(code, message, repo) { super(message); this.code = code; this.repo = repo; }
}

/** Answers the server put into the page, by API path. */
const boot = JSON.parse(document.getElementById('boot')?.textContent || '{}');

const pause = (ms, signal) => new Promise((done, stop) => {
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); stop(signal.reason); }, { once: true });
});

/** Asks the server. While it is still reading GitHub, asks again and passes its words to `onwait`. */
export async function api(path, signal, onwait) {
  if (boot[path]) return boot[path];
  for (let wait = 700; ; wait = Math.min(wait * 1.25, 3000)) {
    const body = await ask(path, signal);
    if (body.error !== 'pending') return body;
    onwait?.(body.message);
    await pause(wait, signal);
  }
}

async function ask(path, signal) {
  let response;
  try { response = await fetch(`/-/api/${path}`, { signal }); } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('offline', 'Could not reach the server.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new ApiError(body?.error ?? 'upstream', body?.message ?? '', body?.repo);
  return body;
}
