// Words and pictures for what the server found out about a repository (`src/habits.blood`): the answers under the chart of one repository, and the table that sets several side by side.
import { html, number, compact, plural, longDate, monthYear, press } from './util.js';

const percent = (part) => `${part > 0 && part < 0.01 ? '<1' : Math.round(part * 100)}%`;
const times = (n) => `×${n >= 10 ? Math.round(n) : n.toFixed(1)}`;
const daily = (n) => (n >= 10 || Number.isInteger(n) ? number(n) : n.toFixed(1));

/** Bars from the same floor. `marks`: [{ share, words, ...}], the last one or the one with `lit` in red. */
export const bars = (marks, more = '') => html`<span class="bars ${more}" aria-hidden="true">${marks.map(({ share, lit, words }) => html`<i class="${lit ? 'lit' : ''}" style="--h:${Math.max(share * 100, share > 0 ? 3 : 1).toFixed(1)}%"${words && html` data-words="${words}"`}></i>`)}</span>`;
/** A tube filled up to `share`. */
const tube = (share) => html`<span class="tube" data-full="${share.toFixed(4)}" aria-hidden="true"><i style="--w:${(share * 100).toFixed(1)}%"></i></span>`;

/** One tube for each repository, in its color, filled in proportion to the most. */
export const vials = (chart, values) => { const most = Math.max(...values, 0.0001); return html`<span class="vials" aria-hidden="true">${chart.repos.map((repo, i) => html`<span class="tube" data-full="${((values[i] ?? 0) / most).toFixed(4)}" style="--tone:${chart.toneOf(repo.repo)}"><i style="--w:${(((values[i] ?? 0) / most) * 100).toFixed(1)}%"></i></span>`)}</span>`; };

/** One answer: what is asked, the answer, its picture and a line that explains it. With `act` it is a button. */
const answer = ({ ask, says, small, picture, words, act, wide, last, alone }) => {
  const kind = `answer${wide ? ' broad' : ''}${last ?? ''}${alone ? ' alone' : ''}`;
  const inside = html`<span class="ask-of">${ask}</span><span class="says">${says}${small && html` <small>${small}</small>`}</span>${picture}<span class="words">${words}</span>`;
  return act ? html`<button type="button" class="${kind}" data-act="${act}">${inside}</button>` : html`<div class="${kind}">${inside}</div>`;
};

function growing(repo) {
  const { now, before, months } = repo.habits.pace;
  if (!months.length) return null;
  const most = Math.max(1, ...months);
  const change = before ? now / before - 1 : null;
  return { ask: 'Is it growing?', says: `+${number(now)}`, small: 'in 30 days', act: 'month', picture: bars(months.map((n, i) => ({ share: n / most, lit: i === months.length - 1 }))),
    words: change == null ? 'Its first months.' : Math.abs(change) < 0.05 ? 'About as many as in the 30 days before.' : change > 3 ? `${times(change + 1)} what the 30 days before brought.` : `${percent(Math.abs(change))} ${change > 0 ? 'more' : 'fewer'} than in the 30 days before.` };
}

/** The time between two days that were only estimated. Without `to` nobody can say how late it gets. */
export function between(from, to) {
  const [soon, late] = [from && monthYear(from), to && monthYear(to)];
  return !from ? 'Not at this pace' : !to ? `Not before ${soon.slice(0, 3)} ${soon.slice(-4)}` : soon === late ? soon : soon.slice(-4) === late.slice(-4) ? `${soon.slice(0, 3)} to ${late.slice(0, 3)} ${late.slice(-4)}` : `${soon.slice(0, 3)} ${soon.slice(-4)} to ${late.slice(0, 3)} ${late.slice(-4)}`;
}

function next(repo) {
  if (!repo.habits.goal) return null;
  const { stars: goal, before, from, to } = repo.habits.goal;
  const said = between(from, to);
  return { ask: `When will it have ${compact(goal)}?`, says: said, picture: tube((repo.total - before) / (goal - before)), words: `${number(goal - repo.total)} to go. An estimate, if stars keep coming as in the last 30, 90 or 365 days.` };
}

function moment(repo) {
  const share = repo.habits.burst;
  if (share == null) return null;
  const half = repo.half_days;
  return { ask: 'One big moment, or steady?', says: share >= 0.35 ? 'One big moment' : share >= 0.15 ? 'A few big moments' : 'Steady', act: 'daily', picture: tube(share),
    words: `Its ten best days brought ${percent(share)} of all stars${half ? `, and half of them came in ${plural(half, 'day')}` : ''}.` };
}

function rush(repo) {
  if (!repo.habits.rush) return null;
  const { from, before, after } = repo.habits.rush;
  const ratio = after / Math.max(before, 0.5);
  const most = Math.max(before, after, 1);
  return { ask: 'Did the rush last?', says: ratio >= 1.5 ? 'Yes' : ratio >= 1.1 ? 'A little' : 'No', small: ratio >= 1.1 && before >= 1 ? `${times(ratio)} the usual day` : '', act: 'rush', picture: bars([{ share: before / most }, { share: after / most, lit: true }], 'pair'),
    words: `${daily(before)} a day before the jump of ${monthYear(from)}, ${daily(after)} a day two months after it.` };
}

function releases(repo) {
  const lift = repo.release_lift;
  if (!lift?.usual) return null;
  const ratio = lift.week / lift.usual;
  const most = Math.max(lift.week, lift.usual);
  return { ask: 'Do releases bring stars?', says: ratio >= 1.5 ? 'Yes' : ratio >= 1.15 ? 'A little' : 'Hardly', small: ratio >= 1.15 ? `${times(ratio)} a usual week` : '', picture: bars([{ share: lift.usual / most }, { share: lift.week / most, lit: true }], 'pair'),
    words: `${number(lift.week)} stars in the week after one, ${number(lift.usual)} in any week. The middle of ${lift.releases} releases.` };
}

function alive({ github: hub }) {
  if (!hub) return null;
  const quiet = hub.read - hub.pushed;
  const { issues } = hub;
  const all = issues && issues.open + issues.closed;
  return { ask: 'Is anyone working on it?', says: hub.archived ? 'Archived' : hub.commits_year ? number(hub.commits_year) : 'Not lately', small: !hub.archived && hub.commits_year ? 'commits in a year' : '', picture: all ? tube(issues.closed / all) : '',
    words: `Last push ${quiet < 2 ? 'a day ago or less' : quiet < 60 ? `${quiet} days ago` : longDate(hub.pushed)}.${all ? ` ${percent(issues.closed / all)} of ${number(all)} issues are closed.` : ''}` };
}

function made({ github: hub }) {
  if (!hub?.languages?.length) return null;
  const [first, ...rest] = hub.languages;
  const other = 1 - hub.languages.reduce((sum, { share }) => sum + share, 0);
  return { ask: 'What is it written in?', says: first.name, small: percent(first.share), picture: html`<span class="mix" aria-hidden="true">${hub.languages.map(({ share }, i) => html`<i style="flex:${share.toFixed(3)};--n:${i}"></i>`)}${other > 0.01 && html`<i style="flex:${other.toFixed(3)};--n:7"></i>`}</span>`,
    words: rest.length ? `Then ${rest.slice(0, 3).map(({ name, share }) => `${name} ${percent(share)}`).join(', ')}.` : 'And nothing else.' };
}

function standing(place) {
  if (!place) return null;
  const rows = [['All stars', place.stars], ['Last 30 days', place.month], place.language && [`In ${place.language.name}`, place.language], ['At the same age', place.age], ['Forks', place.forks]].filter((row) => row && row[1] && row[1].of > 4);
  return { ask: 'Where does it stand?', says: `#${place.stars.rank}`, small: `of ${number(place.tracked)} tracked here`, wide: true, words: 'The further right, the closer to first place.',
    picture: html`<span class="stand">${rows.map(([name, { rank, of }]) => html`<span><span>${name}</span><span class="strip" aria-hidden="true"><i style="left:${(100 - ((rank - 1) / Math.max(1, of - 1)) * 100).toFixed(1)}%"></i></span><b>${rank} <small>of ${of}</small></b></span>`)}</span>` };
}

function yearly(repo) {
  const all = repo.habits.years;
  if (all.length < 3) return null;
  const best = all.reduce((a, b) => (b.stars > a.stars ? b : a));
  const most = Math.max(1, best.stars);
  return { ask: 'Which was its best year?', says: String(best.year), small: `+${number(best.stars)}`, wide: true, words: `The last bar is ${all.at(-1).year} so far. ${press} a year to see it.`,
    picture: html`<span class="years${all.length > 12 ? ' many' : all.length > 8 ? ' crowded' : ''}">${all.map((y) => html`<button type="button" data-year="${y.year}" class="${y === best ? 'lit' : ''}" aria-label="${plural(y.stars, 'star')} in ${y.year}"><em>${compact(y.stars)}</em><i style="--h:${Math.max((y.stars / most) * 100, 1).toFixed(1)}%"></i><span>${String(y.year).slice(2)}</span></button>`)}</span>` };
}

const QUESTIONS = { growing, yearly, moment, rush, releases, next, standing: (_, place) => standing(place), alive, made };

/** The answers to some questions about one repository. `place` is where it stands among the others, or nothing. */
export function glance(repo, place, questions) {
  const all = questions.map((name) => QUESTIONS[name](repo, place)).filter(Boolean);
  const taken = all.reduce((sum, { wide }) => sum + (wide ? 2 : 1), 0) % 3;
  if (taken && all.length) all.at(-1).last = taken === 1 ? ' whole' : ' most'; // the last row has no hole
  const narrow = all.filter(({ wide }) => !wide);
  if (narrow.length % 2) narrow.at(-1).alone = true; // nor has it on a phone, where two stand side by side
  return html`<div class="glance">${all.map(answer)}</div>`;
}

/* The blocks of the page of one repository, while they are small: a name, an answer and a picture. */

export const tile = ({ says, small, picture, words }) => html`<span class="says${says.length > 16 && ' long'}">${says}${small && html` <small>${small}</small>`}</span>${picture}<span class="words">${words}</span>`;

/** Thin bars, one for each stretch of a life, the biggest in red. */
function life(repo, count = 46) {
  const size = Math.max(1, Math.ceil(repo.daily.length / count));
  const sums = [];
  for (let from = 0; from < repo.daily.length; from += size) sums.push(repo.daily.slice(from, from + size).reduce((a, b) => a + b, 0));
  const most = Math.max(1, ...sums);
  return bars(sums.map((n) => ({ share: Math.sqrt(n / most), lit: n === most })), 'life');
}

export const TILES = {
  growth(repo) {
    const now = growing(repo);
    return now ? tile(now) : tile({ says: number(repo.total), words: 'Its first days.' });
  },
  goal(repo) {
    const ahead = next(repo);
    if (!ahead) return tile({ says: number(repo.total), words: 'No round number is near.' });
    const { stars: goal } = repo.habits.goal;
    return tile({ ...ahead, words: `${number(goal - repo.total)} to go. An estimate.` });
  },
  jumps(repo) {
    if (!repo.jumps.length) return tile({ says: 'None', words: repo.too_young ? 'Too young to tell.' : 'It grew evenly.' });
    const [first] = repo.jumps;
    return tile({ says: `+${compact(first.stars)}`, small: first.release?.tag ?? monthYear(first.from), picture: html`<span class="peaks" aria-hidden="true">${repo.jumps.slice(0, 9).map((jump) => html`<i style="--h:${Math.max(6, Math.sqrt(jump.stars / first.stars) * 100).toFixed(1)}%"></i>`)}</span>`, words: repo.jumps.length > 1 ? `The biggest of ${repo.jumps.length} jumps.` : 'Its only jump.' });
  },
  place(repo, place) {
    if (!place) return tile({ says: '…', words: 'Counting the others.' });
    const { rank, of } = place.stars;
    const far = 100 - ((rank - 1) / Math.max(1, of - 1)) * 100;
    return tile({ says: `#${rank}`, small: `of ${number(place.tracked)} tracked here`, picture: html`<span class="strip" aria-hidden="true"><i style="left:${far.toFixed(1)}%"></i></span>`, words: place.language?.of > 4 ? `#${place.language.rank} of ${place.language.of} in ${place.language.name}.` : 'By all stars.' });
  },
  days: (repo) => tile({ says: number(repo.best.stars), small: 'on its best day', picture: life(repo), words: `${longDate(repo.best.day)}${repo.best.release ? `, near ${repo.best.release.tag}` : ''}.` }),
  project(repo) {
    const [work, code] = [alive(repo), made(repo)];
    if (!work) return tile({ says: repo.language || 'Unknown', words: repo.license && repo.license !== 'NOASSERTION' ? repo.license : 'More with a token.' });
    return tile({ says: work.says, small: work.small, picture: code?.picture ?? '', words: code ? `${code.says}, ${code.small}. ${work.words.split('.')[0]}.` : work.words });
  },
  chart(repo) {
    const count = 60;
    const points = Array.from({ length: count + 1 }, (_, i) => `${((i / count) * 200).toFixed(1)} ${(46 - (repo.sums[Math.round((i / count) * (repo.sums.length - 1))] / (repo.total || 1)) * 42).toFixed(1)}`).join('L');
    return tile({ says: number(repo.total), small: 'stars', picture: html`<svg class="trace" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true"><path d="M${points}"/></svg>`, words: 'Back to the chart.' });
  },
};

/** Those who had about as many stars when they were as old. */
export const peers = (repo, place) => html`<ol class="rows peers">${place.peers.map((peer) => { const [owner, short] = peer.repo.split('/'); return html`<li><a href="/${peer.repo}"><b>${short}</b><span>${peer.description || owner}</span></a><span data-of="then">${number(peer.then)}</span><span data-of="a year on">+${number(peer.later - peer.then)}</span><span data-of="today">${number(peer.stars)}</span><button type="button" class="put" data-put="${peer.repo}" aria-pressed="false" aria-label="Compare with ${peer.repo} from day one"><i aria-hidden="true"></i></button></li>`; })}</ol>`;

/* Several side by side */

/** The rows of the table: [name, its number, how it is written, what is best: 1 the most, -1 the least, 0 nothing]. */
function measures(repos) {
  const goal = [100_000, 50_000, 10_000, 5000, 1000, 500, 100, 10].find((n) => repos.every((repo) => repo.total >= n));
  const change = (repo) => { const { now, before } = repo.habits.pace; return before ? now / before - 1 : null; };
  const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n) > 3 ? times(Math.abs(n) + 1).slice(1) + '×' : `${Math.round(Math.abs(n) * 100)}%`}`;
  const hub = (pick) => (repo) => (repo.github ? pick(repo.github) : null);
  return [
    ['Growth', [
      ['Stars', (r) => r.total, number, 1],
      ['Last 30 days', (r) => r.habits.pace.now, (n) => `+${number(n)}`, 1],
      ['Against the 30 days before', change, signed, 1, true],
      ['Last year', (r) => r.habits.pace.year, (n) => `+${number(n)}`, 1],
      goal && [`Days to ${compact(goal)}`, (r) => r.habits.milestones.find(({ stars }) => stars === goal).days, number, -1],
    ]],
    ['Character', [
      ['First star', (r) => r.start, (day) => longDate(day).slice(-8), 0, true],
      ['Best day', (r) => r.best.stars, number, 1],
      ['Brought by the ten best days', (r) => r.habits.burst, percent, 0],
      ['A week with a release', (r) => (r.release_lift?.usual ? r.release_lift.week / r.release_lift.usual : null), (n) => `${times(n)} usual`, 1],
    ]],
    ['The project', [
      ['Commits in a year', hub((h) => h.commits_year), number, 1],
      ['Pull requests merged', hub((h) => h.pulls?.merged ?? null), number, 1],
      ['Issues closed', hub((h) => (h.issues ? h.issues.closed / Math.max(1, h.issues.closed + h.issues.open) : null)), percent, 1],
      ['Forks', hub((h) => h.forks), number, 1],
      ['Last push', hub((h) => (h.archived ? null : h.pushed)), longDate, 0, true],
      ['Written in', (r) => r.github?.languages?.[0]?.name ?? (r.language || null), String, 0, true],
      ['Licence', (r) => (r.license && r.license !== 'NOASSERTION' ? r.license : null), String, 0, true],
    ]],
  ].map(([group, rows]) => [group, rows.filter(Boolean)]);
}

/** In how many of the rows each repository is the best, and how many rows have one. */
export function wins({ repos }) {
  const won = repos.map(() => 0);
  let rows = 0;
  for (const [, list] of measures(repos)) for (const [, of, , best] of list) {
    const values = repos.map(of);
    const known = values.filter((v) => typeof v === 'number');
    if (!best || known.length < 2 || new Set(known).size < 2) continue;
    rows++;
    const top = best > 0 ? Math.max(...known) : Math.min(...known);
    values.forEach((v, i) => { if (v === top) won[i]++; });
  }
  return { won, rows };
}

/** The same questions to several repositories, side by side. */
export const several = (chart, questions) => html`<div class="several" style="--n:${chart.repos.length}">${chart.repos.map((repo, i) => html`<section data-of-repo="${repo.repo}" style="--tone:${chart.toneOf(repo.repo)}"><h3><i class="drop" aria-hidden="true"></i><a href="/${repo.repo}">${chart.names[i]}</a></h3>${glance(repo, null, questions)}</section>`)}</div>`;

/** Everything about each repository in a column of its own. */
export function table(chart) {
  const { repos, names } = chart;
  const rows = measures(repos).map(([group, list]) => html`<tbody><tr class="group"><th scope="rowgroup" colspan="${repos.length + 1}"><span>${group}</span></th></tr>${list.map(([name, of, say, best, plain]) => {
    const values = repos.map(of);
    const known = values.filter((v) => typeof v === 'number');
    if (!values.some((v) => v != null)) return '';
    const top = repos.length > 1 && known.length > 1 && best && new Set(known).size > 1 ? (best > 0 ? Math.max(...known) : Math.min(...known)) : null;
    const most = Math.max(...known, 0.0001);
    return html`<tr><th scope="row">${name}</th>${values.map((v, i) => html`<td class="${v != null && v === top ? 'best' : ''}${plain ? ' plain-cell' : ''}">${v == null ? html`<span class="none">–</span>` : say(v)}${!plain && v != null && html`<i class="bar" style="--w:${((v / most) * 100).toFixed(1)}%;--tone:${chart.toneOf(repos[i].repo)}" aria-hidden="true"></i>`}</td>`)}</tr>`;
  })}</tbody>`);
  return html`<div class="scroll"><table class="matrix" style="--n:${repos.length}"><thead><tr><td></td>${repos.map((repo, i) => html`<th scope="col"><a href="/${repo.repo}"><i class="drop" style="--tone:${chart.toneOf(repo.repo)}" aria-hidden="true"></i>${names[i]}</a></th>`)}</tr></thead>${rows}</table></div>`;
}

/** Whose year it was: the new stars of each year, shared out. */
export function shares(chart) {
  const { repos, names } = chart;
  const each = repos.map((repo) => repo.habits.years);
  const [first, last] = [Math.min(...each.map((list) => list[0].year)), Math.max(...each.map((list) => list.at(-1).year))];
  const rows = [];
  for (let year = last; year >= first; year--) {
    const stars = each.map((list) => list.find((y) => y.year === year)?.stars ?? 0);
    const all = stars.reduce((a, b) => a + b, 0);
    if (!all) continue;
    const won = stars.indexOf(Math.max(...stars));
    rows.push(html`<li><button type="button" data-year="${year}" aria-label="${year}: ${names[won]} got the most, ${percent(stars[won] / all)}. ${names.map((name, i) => `${name} ${number(stars[i])}`).join(', ')}"><span>${year}</span><span class="share">${stars.map((n, i) => n > 0 && html`<i style="flex:${n / all};--tone:${chart.toneOf(repos[i].repo)}" data-words="${names[i]}, +${number(n)} in ${year}">${n / all > 0.13 && percent(n / all)}</i>`)}</span><span class="won"><i class="drop" style="--tone:${chart.toneOf(repos[won].repo)}"></i>${names[won]}</span></button></li>`);
  }
  return html`<ol class="rows shares">${rows}</ol><p class="under" data-tell>&nbsp;</p>`;
}
