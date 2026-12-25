// The repositories a visitor follows, and how many stars they had when the visitor was last here. The list is kept in
// this browser and goes nowhere else.
import { parseRepo } from './util.js';

const NAME = 'followed';
const APART = 6 * 3_600_000; // so long nothing happens between two visits
const MOST_FOLLOWED = 12;

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const count = (n) => (Number.isFinite(n) && n >= 0 ? n : 0);

/** What is in the storage, as far as it makes sense: anybody can write anything there. */
function read() {
  let kept;
  try { kept = JSON.parse(localStorage.getItem(NAME)); } catch { /* storage may be off, or hold something else */ }
  const list = (Array.isArray(kept?.list) ? kept.list : []).map((one) => ({ repo: parseRepo(String(one?.repo ?? '')), then: count(one?.then), now: count(one?.now), since: count(one?.since) })).filter(({ repo }) => repo);
  return { seen: count(kept?.seen), list: list.slice(0, MOST_FOLLOWED) };
}
function write(kept) { try { localStorage.setItem(NAME, JSON.stringify(kept)); } catch { /* then it lasts as long as this page */ } }

let state;
/** The list. The first time on a visit, what was known at the end of the last one becomes what is compared with. */
function open() {
  if (state) return state;
  state = read();
  if (state.seen && Date.now() - state.seen > APART) for (const one of state.list) Object.assign(one, { then: one.now, since: state.seen });
  state.seen = Date.now();
  write(state);
  return state;
}

export const followed = () => open().list.map((one) => one.repo);
export const follows = (repo) => open().list.some((one) => same(one.repo, repo));

/** Follows a repository that has `total` stars, or stops. Answers what is wrong, if anything. */
export function follow(repo, total) {
  const { list } = open();
  const at = list.findIndex((one) => same(one.repo, repo));
  if (at >= 0) list.splice(at, 1);
  else if (list.length >= MOST_FOLLOWED) return `${MOST_FOLLOWED} is the most you can follow. Let one go first.`;
  else list.push({ repo, then: total, now: total, since: Date.now() });
  state.seen = Date.now();
  write(state);
  return undefined;
}

/**
 * What came since the last visit: { gain, since } with the time of that visit, or null where this is the first one.
 * `total` is what the repository has now, and is remembered for the next time.
 */
export function news(repo, total) {
  const one = open().list.find((other) => same(other.repo, repo));
  if (!one) return null;
  one.now = total;
  state.seen = Date.now();
  write(state);
  return Date.now() - one.since > APART ? { gain: total - one.then, since: one.since } : null;
}
