// Pages and navigation. The server answers every address with this app and the data it needs first.
import { api, ApiError, html, number, compact, plural, dateRange, isoDate, longDate, fullDate, monthYear, shortDate, parseRepo, press, reducedMotion, shortNames, site, withSums } from './util.js';
import { Race, film, filmKind, filmSize } from './race.js';
import { Explorer, glide } from './explorer.js';
import { Dock } from './dock.js';
import { Finder } from './finder.js';
import { Lineup, readNames } from './lineup.js';
import { Liquid } from './liquid.js';
import { Pool } from './blood.js';
import { Spots } from './spots.js';
import { Curtain } from './curtain.js';
import { follow as followIt, followed, follows, news } from './watch.js';
import { TILES, between, tile, bars, vials, wins, several, glance, peers, table, shares } from './glance.js';
import { Blocks } from './blocks.js';
import { Family } from './family.js';
import { StarMap } from './map.js';
import { Vigil } from './vigil.js';
import { Eras, placeRow } from './eras.js';

const app = document.getElementById('app');
const FEATURED = 'oven-sh/bun';
const RIVALS = ['denoland/deno', 'sveltejs/svelte', FEATURED];
const RACERS = ['react/react', 'vuejs/vue', 'angular/angular', 'sveltejs/svelte', 'denoland/deno'];
const MOST = 5;
const $ = (selector, root = app) => root.querySelector(selector);
const $$ = (selector, root = app) => [...root.querySelectorAll(selector)];
const listPath = (page, repos) => `/${page}?repos=${repos.join(',')}`;

let live = []; // charts and races on the page, to stop when it goes
let visit = null; // aborts the previous page's requests

const own = (thing) => { live.push(thing); return thing; };
const show = (content) => { app.innerHTML = content; };

let forms = 0;
const askForm = (label, extra = '', { hint = 'owner/name', value = '' } = {}) => html`<form class="ask" data-ask novalidate>
  <div class="field"><input name="repo" type="text" value="${value}" placeholder="${hint}" aria-label="GitHub repository, owner/name" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"
    role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="found-${++forms}"><ul class="found" id="found-${forms}" role="listbox" aria-label="Repositories" hidden></ul></div>
  <button class="wide red">${label}</button>${extra}<p class="oops" role="alert"></p></form>`;

/** Suggestions under a field: the repositories the site already has. */
function suggest(input, list, choose) {
  let items = [];
  let active = -1;
  let asked = 0;
  const mark = (to) => {
    active = to;
    $$('li', list).forEach((li, i) => li.setAttribute('aria-selected', i === active));
    if (active < 0) input.removeAttribute('aria-activedescendant'); else input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
  };
  const close = () => { asked++; list.hidden = true; input.setAttribute('aria-expanded', 'false'); mark(-1); };
  const find = async () => {
    const text = input.value.trim();
    if (!text) return [];
    try { return (await api(`find?q=${encodeURIComponent(text)}`)).items; } catch { return []; } // the field works without them
  };
  const open = async () => {
    const ticket = ++asked;
    const found = await find();
    if (ticket !== asked || document.activeElement !== input) return;
    items = found;
    if (!items.length) { close(); return; }
    list.innerHTML = html`${items.map((item, i) => html`<li role="option" id="${list.id}-${i}" aria-selected="false"><span class="what"><b>${item.repo}</b> ${item.description}</span><span>${number(item.stars)}</span></li>`)}`;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    mark(-1);
  };
  input.addEventListener('input', open);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' && list.hidden) { e.preventDefault(); open(); return; }
    if (list.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(active + 1 < items.length ? active + 1 : 0); }
    if (e.key === 'ArrowUp') { e.preventDefault(); mark(active > 0 ? active - 1 : items.length - 1); }
    if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(items[active].repo); }
  });
  list.addEventListener('pointermove', (e) => { const i = $$('li', list).indexOf(e.target.closest('li')); if (i >= 0 && i !== active) mark(i); });
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keeps the focus in the field
  list.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) choose(items[$$('li', list).indexOf(li)].repo); });
  return { close };
}

/** Wires the repository fields. `act` gets a name and may answer, at once or later, with what is wrong with it. */
function onAsk(root, act) {
  for (const form of $$('[data-ask]', root)) {
    const input = form.elements.repo;
    const oops = $('.oops', form);
    const button = $('button', form);
    const calm = () => { oops.textContent = ''; input.removeAttribute('aria-invalid'); };
    const submit = (typed) => once(button, async () => {
      found.close();
      calm();
      const tell = (words) => { oops.textContent = words; };
      const repos = await readNames(typed.trim());
      let wrong = repos?.length ? undefined : 'Type it as owner/name, for example oven-sh/bun.';
      for (const repo of repos ?? []) wrong ??= await act(repo, tell);
      if (typeof wrong !== 'string') return;
      oops.textContent = wrong;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    });
    const found = suggest(input, $('.found', form), (repo) => { input.value = repo; submit(repo); });
    input.addEventListener('input', calm);
    form.onsubmit = (e) => { e.preventDefault(); submit(input.value); };
  }
}

/** Keeps what the reader chose in the address, so a reload or a shared link shows the same view. */
function keep(choices) {
  const query = new URLSearchParams(location.search);
  for (const [name, value] of Object.entries(choices)) if (value) query.set(name, value); else query.delete(name);
  const text = query.toString().replaceAll('%2F', '/').replaceAll('%2C', ',');
  history.replaceState(history.state, '', location.pathname + (text && `?${text}`));
  address = location.pathname + location.search;
}

/** A repository's name, which may also break after the slash. */
const parted = (name) => html`${name.split('/').map((part, i) => (i ? html`/<wbr>${part}` : part))}`;
const longestWord = (name) => Math.max(...name.split(/[ /-]/).map((word) => word.length + 1));
const sourceNote = (data) => {
  document.getElementById('source').textContent = `Star counts are GitHub's own, up to ${longDate(data.as_of)}.`;
};

/** Runs one press at a time. The button stays focusable meanwhile, so the keyboard keeps its place. */
async function once(button, work) {
  if (button.getAttribute('aria-disabled') === 'true') return;
  button.setAttribute('aria-disabled', 'true');
  try { await work(); } finally { button.removeAttribute('aria-disabled'); }
}

function say(button, text) {
  const label = button.dataset.label ??= button.textContent;
  button.textContent = text;
  clearTimeout(button.back);
  button.back = setTimeout(() => { button.textContent = label; }, 2000);
}

const savePng = (button, chart, title, file) => once(button, async () => {
  try {
    const repos = chart.repos ?? chart.options.repos;
    const blob = await chart.toPng(title, `${location.host}  /  GitHub stars up to ${longDate(repos[0].as_of)}`, repos.length === 1 ? plural(repos[0].total, 'star') : '');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${file}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    say(button, 'Saved');
  } catch { say(button, 'Could not save'); }
});

async function copy(button, text) {
  try { await navigator.clipboard.writeText(text); say(button, 'Copied'); } catch { say(button, 'Select the text to copy it'); }
}

const pictureName = (repo) => `${repo.replace('/', '-')}-stars.svg`;
const embedCode = (repo) => `[![Star history of ${repo}](${site.still ? pictureName(repo) : `${location.origin}/${repo}.svg`})](${location.origin}/${repo})`;
const savePicture = () => site.still && html` <button type="button" class="wide" data-save>Save picture</button>`;

/** Saves the picture that is on the page, wherever it was drawn. */
const saveShown = (button, img, file) => once(button, async () => {
  try {
    if (!img.complete) await img.decode();
    const link = document.createElement('a');
    link.href = img.src;
    link.download = file;
    link.click();
    say(button, 'Saved');
  } catch { say(button, 'Could not save'); }
});

/** A window with the page's link, the picture that comes with it, and the README code if there is one. */
const shareWindow = (poster, name, repo) => html`<dialog class="embed" aria-labelledby="share-title"><div class="stack"><div class="split close"><h2 class="lesser" id="share-title">Share</h2><button type="button" class="quiet" data-close>Close</button></div>
  ${repo && slip('share', 'What to share', [['link', 'Link'], ['readme', 'README']], 'link')}
  <div class="panes"><div class="stack" data-pane="link"><p class="mute">${site.still ? 'The link opens this chart for anybody. The picture is yours to post beside it.' : 'Chats and social networks show this picture with the link.'}</p><img data-src="${poster}" alt="Picture with the star history of ${name}" width="1200" height="630"><code></code><div><button type="button" class="wide" data-copy>Copy link</button>${savePicture()}</div></div>
  ${repo && html`<div class="stack" data-pane="readme" inert><p class="mute">${site.still ? 'The chart as it is today. Save it beside your README, and add this line.' : 'This chart stays up to date in your README.'}</p><img data-src="/${repo}.svg" alt="Star history of ${repo}" width="800" height="360"><code>${embedCode(repo)}</code><div><button type="button" class="wide" data-copy>Copy Markdown</button>${savePicture()}</div></div>`}</div></div></dialog>`;

/** `address` is for a page that was opened without naming its repositories. */
function onShare(address) {
  const dialog = $('dialog');
  const open = (name) => {
    for (const pane of $$('[data-pane]', dialog)) pane.inert = pane.dataset.pane !== name;
    const img = $(`[data-pane="${name}"] img`, dialog);
    if (!img.getAttribute('src')) site.picture(img, img.dataset.src); // loaded only when seen
  };
  $('[data-share]').onclick = () => {
    $('[data-pane="link"] code', dialog).textContent = location.origin + (location.search.includes('repos=') || location.pathname === address ? location.pathname + location.search : address);
    open($('[aria-pressed="true"]', dialog)?.value ?? 'link');
    dialog.showModal();
    for (const group of $$('.slip', dialog)) glide(group);
  };
  onSlip(dialog, (_, name) => open(name));
  $('[data-close]', dialog).onclick = () => dialog.close();
  dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
  for (const button of $$('[data-copy]', dialog)) button.onclick = () => copy(button, $('code', button.closest('[data-pane]')).textContent);
  for (const button of $$('[data-save]', dialog)) {
    const img = $('img', button.closest('[data-pane]'));
    button.onclick = () => saveShown(button, img, img.dataset.src.endsWith('.svg') ? pictureName(img.dataset.src.slice(1, -4)) : 'star-history.png');
  }
}

/* Pages */

/** Sets to start from. */
const SETS = [
  ['Frontend', ['react/react', 'vuejs/vue', 'angular/angular', 'sveltejs/svelte', 'solidjs/solid']],
  ['Runtimes', ['nodejs/node', 'denoland/deno', FEATURED]],
  ['Local AI', ['ollama/ollama', 'huggingface/transformers', 'open-webui/open-webui', 'comfy-org/comfyui', 'ggml-org/llama.cpp']],
  ['Languages', ['golang/go', 'rust-lang/rust', 'ziglang/zig', 'gleam-lang/gleam']],
  ['Editors', ['microsoft/vscode', 'neovim/neovim', 'zed-industries/zed', 'helix-editor/helix']],
  ['Databases', ['redis/redis', 'clickhouse/clickhouse', 'duckdb/duckdb', 'tursodatabase/turso', 'postgres/postgres']],
  ['Apps', ['flutter/flutter', 'electron/electron', 'tauri-apps/tauri', 'react/react-native']],
];
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const day = (text) => (/^\d{4}-\d\d-\d\d$/.test(text ?? '') ? Date.parse(text) / 86_400_000 : null);
const yearDay = (year, month = 0) => Date.UTC(year, month, 1) / 86_400_000;
const yearOf = (d) => new Date(d * 86_400_000).getUTCFullYear();
const calm = () => (reducedMotion() ? 'auto' : 'smooth');

const slip = (name, label, items, on) => html`<div class="slip" role="group" aria-label="${label}" data-slip="${name}">${items.map(([value, text]) => html`<button type="button" value="${value}" aria-pressed="${String(value) === String(on)}">${text}</button>`)}<i aria-hidden="true"></i></div>`;
/** Whatever can be pressed gives way under the hand at once, and springs back a little too far when it is let go. */
const PRESSED = '.add, .wide, .red, .put, .shut, .icon, #find, .dock .bar button, .slip button, .sets button, .basket button, .chips li, .years button, .small';
addEventListener('pointerdown', (e) => {
  const thing = e.target.closest?.(PRESSED);
  if (!thing || thing.disabled || e.button || reducedMotion()) return;
  const deep = thing.classList.contains('small') ? 0.975 : 0.9;
  const down = thing.animate([{ scale: 1 }, { scale: deep }], { duration: 70, easing: 'ease-out', fill: 'forwards' });
  const ends = ['pointerup', 'pointercancel', 'dragend'];
  const up = () => {
    for (const end of ends) removeEventListener(end, up, true);
    down.cancel();
    thing.animate([{ scale: deep }, { scale: 1 + (1 - deep) * 0.55, offset: 0.3 }, { scale: 1 - (1 - deep) * 0.2, offset: 0.6 }, { scale: 1 }], { duration: 420, easing: 'ease-in-out' });
  };
  for (const end of ends) addEventListener(end, up, true);
}, { passive: true });

/** Tells a button where the pointer came in or left, so that its blood starts and ends there. While it is still on its way it keeps its place. */
function soak(e) {
  if (e.pointerType === 'touch') return;
  const full = e.type === 'pointerout';
  for (let thing = e.target.closest?.(SOAKED); thing; thing = thing.parentElement.closest(SOAKED)) {
    if (thing.contains(e.relatedTarget)) return;
    const level = parseFloat(getComputedStyle(thing).getPropertyValue('--soak'));
    if (full ? level < 99 : level > 1) continue;
    const box = thing.getBoundingClientRect();
    thing.style.setProperty('--at-x', `${(((e.clientX - box.left) / box.width) * 100).toFixed(1)}%`);
    thing.style.setProperty('--at-y', `${(((e.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  }
}
const SOAKED = 'button, .icon, .choose, .chips li';
addEventListener('pointerover', soak, { passive: true });
addEventListener('pointerout', soak, { passive: true });

/** Wires the slips under `root`: the pressed button gets the mark, `act` gets the name and the value. */
function onSlip(root, act) {
  for (const group of $$('[data-slip]', root)) {
    glide(group);
    document.fonts?.ready.then(() => glide(group));
    group.onclick = (e) => {
      const button = e.target.closest('button');
      if (!button) return;
      for (const other of $$('button', group)) other.setAttribute('aria-pressed', other === button);
      glide(group);
      act(group.dataset.slip, button.value);
    };
  }
}

/** One soft light for a whole list, which follows the pointer from row to row. */
function follow(list) {
  const light = document.createElement('i');
  light.className = 'light';
  light.setAttribute('aria-hidden', 'true');
  list.append(light);
  list.addEventListener('pointerover', (e) => {
    const row = e.target.closest('li');
    if (!row || e.pointerType !== 'mouse') return;
    if (!list.classList.contains('lit')) { light.style.transition = 'none'; void light.offsetWidth; }
    light.style.height = `${row.offsetHeight}px`;
    light.style.transform = `translateY(${row.offsetTop}px)`;
    void light.offsetWidth;
    light.style.transition = '';
    list.classList.add('lit');
  });
  list.addEventListener('pointerleave', () => list.classList.remove('lit'));
}

/** A life, or its last days, as a thin line. */
function spark(repo, days) {
  const daily = repo.daily.slice(-days);
  const size = Math.max(1, Math.ceil(daily.length / 30));
  const points = [];
  for (let end = daily.length; end > 0; end -= size) points.unshift(daily.slice(Math.max(0, end - size), end).reduce((a, b) => a + b, 0));
  const most = Math.max(1, ...points);
  const path = points.map((v, i) => `${((i / Math.max(1, points.length - 1)) * 88 + 1).toFixed(1)} ${(22 - (v / most) * 20).toFixed(1)}`).join('L');
  return html`<svg class="spark" viewBox="0 0 90 24" aria-hidden="true"><path pathLength="1" d="M${path}"/></svg>`;
}

/**
 * The repositories, their chart, and the bar at the bottom that works on it. `fixed` can't be taken off. `field` takes the place
 * of the lineup's own field. `onchange` gets the names whenever they change. `dockIn` is where the bar goes instead of the window.
 */
async function board(host, { names, fixed, signal, height, view = {}, onchange, field, tint, passes: told = true, dockIn }) {
  let shown = [];
  let chart;
  let dock;
  let turn = 0;
  if (height) host.style.setProperty('--tall', `${height}px`);
  host.innerHTML = '<div data-lineup></div><div data-explorer></div><div class="passes" data-passes></div>';

  const line = new Lineup($('[data-lineup]', host), { sets: SETS, fixed, field, change: (list, tell) => propose(list, tell), light: (name) => chart.light(name), hover: (name) => chart.setHover(name),
    tongues: () => chart.repos.map((repo) => repo.language), extra: (list) => list.length > 1 && html`<button type="button" class="quiet lined" data-align aria-pressed="false">From day one</button><a href="${listPath('race', list)}">Race them</a>` });
  const draw = (repos, overtakes) => {
    shown = repos.map((r) => r.repo);
    const labels = shortNames(shown);
    if (!told) return;
    const passes = [...overtakes].reverse().slice(0, 3);
    $('[data-passes]', host).innerHTML = html`${passes.map((o) => html`<button type="button" data-pass="${o.day}" data-by="${o.passer}"><b>${labels[shown.indexOf(o.passer)]}</b> passed ${labels[shown.indexOf(o.passed)]}, ${longDate(o.day)}</button>`)}`;
  };

  /** Whether all start together, on the button that changes it. */
  const aligned = () => $('[data-align]', host)?.setAttribute('aria-pressed', chart?.options.align === 'start');
  host.addEventListener('click', (e) => { if (e.target.closest('[data-align]')) chart.set({ align: chart.options.align === 'start' ? 'date' : 'start' }); });

  /** Reads the histories and moves the chart over to them. Only the latest wish counts. */
  const change = async (wish, tell) => {
    const mine = ++turn;
    host.setAttribute('aria-busy', 'true');
    try {
      const data = await (wish.length === 1 ? api(`repo/${wish[0]}`, signal, tell).then((repo) => ({ repos: [repo], overtakes: [] })) : wish.length ? api(`compare?repos=${wish.join(',')}`, signal, tell) : { repos: [], overtakes: [] });
      if (mine !== turn || signal.aborted) return;
      const repos = data.repos.map(withSums);
      draw(repos, data.overtakes);
      if (repos[0]) sourceNote(repos[0]);
      if (chart) chart.setRepos(repos, data.overtakes);
      else chart = own(new Explorer($('[data-explorer]', host), { repos, overtakes: data.overtakes, fixed, linked: !fixed, onremove: (repo) => line.drop(repo), onplay: (on) => dock?.label('play', on ? 'Stop' : 'Play', on ? 'stop' : 'play'), onspill: (on) => spilled(on), onlight: (name) => { line.light(name); if (chart) tint?.(name, chart); }, ...view, onchange: (now) => { line.light(now.lead); aligned(); view.onchange?.(now); } }));
      chart.chases = data.chases ?? [];
      line.show(shown, { labels: shortNames(shown), tone: (name) => chart.toneOf(name), lit: chart.options.lead });
      aligned();
      onchange?.(repos.map((r) => r.repo), chart);
    } finally { if (mine === turn) host.removeAttribute('aria-busy'); }
  };
  /** Changes the names and answers what is wrong, if anything. A name that was added is lit. */
  const propose = async (list, tell) => {
    const more = list.length > shown.length;
    try { await change(list, tell); if (more) chart?.light(shown.at(-1)); } catch (error) { return error.name === 'AbortError' ? undefined : explain(error).text; }
    return undefined;
  };
  const add = (repo, tell) => {
    if (shown.some((other) => same(other, repo))) return 'It is already on the chart.';
    if (shown.length >= MOST) return 'Five lines is the most that stays readable. Take one off first.';
    return propose([...shown, repo], tell);
  };
  const toggle = (repo) => {
    const there = shown.find((other) => same(other, repo));
    return there ? line.drop(there) : add(repo);
  };
  $('[data-passes]', host).onclick = (e) => {
    const button = e.target.closest('[data-pass]');
    if (!button) return;
    if (chart.options.align === 'start') chart.set({ align: 'date' });
    chart.light(button.dataset.by);
    chart.fly(+button.dataset.pass - 180, +button.dataset.pass + 180);
    chart.pin(+button.dataset.pass);
  };
  await change(names, view.tell);
  if (signal.aborted) return null;

  const help = $('#stage-help', host);
  const usual = help.textContent;
  const spilled = (on) => {
    dock.label('spill', on ? 'Put back' : 'Spill', on ? 'chart' : 'drop');
    help.textContent = on ? 'Drag through it' : usual;
  };
  const viewTray = (box) => {
    const { options } = chart;
    box.innerHTML = html`<dl class="ways"><div><dt>Count</dt><dd>${slip('mode', 'What to count', [['total', 'All stars'], ['daily', 'Per day']], options.mode)}</dd></div>
      ${shown.length > 1 && html`<div><dt>Line up</dt><dd>${slip('align', 'Line up by', [['date', 'By date'], ['start', 'From day one']], options.align)}</dd></div>`}
      <div><dt>Scale</dt><dd>${slip('scale', 'Scale', [['linear', 'Even'], ['log', 'Log']], options.scale)}</dd></div></dl><div class="two"><button type="button" class="wide" data-png>Save as picture</button><button type="button" class="wide" data-link>Copy link</button></div>`;
    $('[data-link]', box).onclick = (e) => copy(e.currentTarget, location.href);
    onSlip(box, (name, value) => chart.set({ [name]: value }));
    $('[data-png]', box).onclick = (e) => savePng(e.currentTarget, chart, shown.join(', '), shown.length === 1 ? shown[0].replace('/', '-') : 'star-history');
  };
  dock = own(new Dock([
    { name: 'play', icon: 'play', label: 'Play', act: () => { if (chart.playing) chart.stop(); else { see(host); chart.play(); } } },
    { name: 'spill', icon: 'drop', label: 'Spill', act: () => { if (chart.liquid?.mode === 'spilled') chart.gather(); else { see(host); chart.pour(); } } },
    { name: 'view', icon: 'tune', label: 'View', title: 'View', fill: viewTray },
  ].filter((button) => button.name !== 'play' || !reducedMotion()), '', dockIn));
  dock.toggle('spill', false);
  Liquid.over(chart).then((liquid) => {
    if (!liquid) return;
    liquid.onwords = (words) => { help.textContent = words; };
    dock.toggle('spill', true);
  }).catch(() => {}); // the chart is whole without it
  // The bar works on the chart, so it leaves together with it.
  if (!dockIn) {
  const gone = new IntersectionObserver(([entry]) => { if (!dock.shown) dock.host.classList.toggle('away', !entry.isIntersecting); }, { threshold: 0.3 });
  gone.observe($('.stage', host));
  own({ destroy: () => gone.disconnect() });
  }
  return { add, toggle, change, get chart() { return chart; }, get names() { return shown; } };
}

/** Brings the chart back when it is out of sight. */
function see(host) {
  const box = ($('.stage', host) ?? host).getBoundingClientRect();
  const under = box.bottom + 96 - innerHeight; // the dock lies over the foot of the window
  if (under > 0) scrollBy({ top: Math.min(under, box.top - 72), behavior: calm() });
  else if (box.top < 60) scrollBy({ top: box.top - 90, behavior: calm() });
}

const part = (name, title, words, content, extra = '') => html`<section class="part" data-part="${name}"><header><h2>${title}</h2><p>${words}</p>${extra}</header><div>${content}</div></section>`;
/** A block: its name, what it shows while it is small, and what when it is big. The first one on a page has no heading. */
const block = (name, title, words, face, large, more = '') => html`<section class="block" data-block="${name}"><div class="small"><button type="button" class="cover" aria-label="Open ${title}"></button><span class="ask-of">${title}</span><div class="face">${face}</div></div>
    <div class="large" tabindex="-1" aria-label="${title}">${words === null ? large : html`<header><h2>${title}</h2><p>${words}${more && html` ${more}`}</p><button type="button" class="shut" data-back aria-label="Back to the chart"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></header><div class="inner">${large}</div>`}</div></section>`;
/** What a block shows until it is known. */
const soon = tile({ says: '…', words: '' });
const floor = (words) => html`<p class="floor"><span>${press} a block to open it, drag it to move it${reducedMotion() ? '' : ', pull at the blood'}. ${words}</span><button type="button" class="quiet lined" data-usual hidden>Put the blocks back</button></p>`;
/** How much a page bleeds: by the stars its repository got in 30 days, from one to 40,000. */
const heatOf = (repo) => Math.min(1, 0.12 + Math.log10(1 + (repo?.habits?.pace.now ?? 0)) / 4.6);
/** The best year of a repository, and which part of its pace last month still had. */
function prime({ habits, daily }) {
  const best = habits.years.reduce((a, b) => (b.stars > a.stars ? b : a));
  return { year: best.year, part: daily.length < 365 || !best.stars ? 1 : (habits.pace.now * 365) / 30 / best.stars };
}
/** How far its blood has dried, 0..1: it begins where a month brings a fifth of what one of its best year did. */
const dryOf = (repo) => (repo ? Math.max(0, Math.min(1, (0.2 - prime(repo).part) / 0.17)) : 0);
/** The heart of a page beats once a minute for every star a day its repository gets now. */
const pulseOf = (repo) => Math.min(150, Math.round((repo?.habits?.pace.now ?? 0) / 30));
/** The blocks of a page. `desk` answers with the board in the first one, whose ink rests while it is small. */
function blocksOf(query, { heat, desk, onopen, ...rest }) {
  const usually = $('[data-usual]');
  const blocks = own(new Blocks($('.blocks'), { heat, open: query.get('open') ?? 'chart', ...rest,
    onopen: (name) => {
      keep({ open: name === 'chart' ? '' : name });
      const ink = desk()?.chart.liquid;
      if (ink) { ink.seen = name === 'chart'; ink.wake(); }
      onopen?.(name);
    },
    onorder: (moved) => { usually.hidden = !moved; } }));
  usually.hidden = !blocks.moved;
  usually.onclick = () => blocks.reset();
  $('[data-board]').addEventListener('click', (e) => { if (e.target.closest('.add')) blocks.freshen('chart'); });
  return blocks;
}
const grow = (blocks) => { blocks.freshen('chart', 500); for (const wait of [30, 260]) setTimeout(() => { const board = $('[data-board]'); if (board && !blocks.gone) blocks.grow($('.stage', board), board); }, wait); };
/** The lit repository is red in every block, as it is on the chart, and its last month says how much they bleed. */
function redden(blocks, name, chart) {
  const { style } = blocks.host;
  for (let i = 1; i <= MOST; i++) style.removeProperty(`--tone-${i}`);
  if (name) style.setProperty(chart.toneOf(name).slice(4, -1), 'var(--red)');
  const first = chart.repos.find((repo) => repo.repo === name);
  Object.assign(blocks, { heat: heatOf(first), dry: dryOf(first) });
  if (blocks.pulse && first) blocks.pulse = Math.max(1, pulseOf(first));
  blocks.renew();
}
/** Writes the small side of a block. */
function face(blocks, name, content) {
  $(`[data-block="${name}"] .face`).innerHTML = content;
  blocks.renew();
  if (blocks.open !== name) blocks.freshen(name, 200);
}
const RISING = { week: 7, month: 30, year: 365 };

async function home(signal, query) {
  show(html`<div class="page plain home"><h1 class="opening">The star history of any GitHub repository.</h1>
    ${askForm('Show', html`<p class="sets"><span>or try</span>${SETS.map(([label], i) => html`<button type="button" value="${i}">${label}</button>`)}</p>`, { hint: 'react, owner/name or GitHub link' })}
    <div class="blocks">
      ${block('chart', 'Stars', null, soon, html`<div data-board></div>`)}
      ${block('rising', 'Rising', `Most new stars. ${press} the plus to see one on the chart.`, soon, html`${slip('period', 'Period', [['week', '7 days'], ['month', '30 days'], ['year', 'Year']], 'week')}<ol class="rows stars"></ol><p class="oops" role="alert"></p>`, html`<a href="/top?by=week">Full list</a>`)}
      ${block('pool', 'Dripping now', 'Each drop is one star. A repository drips as fast as its stars came last week.', soon, html`<div data-pool></div>`)}
      ${block('days', 'Biggest days', 'Every drop is the best day of one repository.', soon, '', html`<a href="/map">All on one map</a>`)}
      ${block('luck', 'A random one', 'Nobody asked for it.', soon, '')}
      ${block('followed', 'You follow', 'The stars they got since you were last here. The list stays in this browser.', soon, '')}
      ${block('readme', 'Show it on GitHub', site.still ? 'The page of a project on GitHub begins with a file, README.md. This chart can stand in it.' : 'The page of a project on GitHub begins with a file, README.md. This chart can stand in it, and keeps itself up to date.', soon, html`<div class="readme"><figure><figcaption aria-hidden="true"><i></i>README.md</figcaption><div><b></b><span aria-hidden="true"></span><span aria-hidden="true"></span><img alt="" loading="lazy" width="800" height="360"></div></figure>
        <div class="embed"><ol><li>Copy this line.</li><li>Open README.md in your project on GitHub and press the pencil.</li><li>Paste it, and save.</li></ol><code></code><div><button type="button" class="wide" data-copy>Copy the line</button>${savePicture()}</div></div></div>`)}
    </div>${floor(`The more stars last month brought to the red one, the more it bleeds.${reducedMotion() ? '' : ' The heart under it beats with every star that drips in.'}`)}</div>`);
  $('[data-copy]').onclick = (e) => copy(e.currentTarget, $('.embed code').textContent);
  if (site.still) $('[data-save]').onclick = (e) => saveShown(e.currentTarget, $('.readme img'), pictureName(desk.names[0]));
  let pool;
  let sky;
  let dripping;
  const blocks = blocksOf(query, { heat: 0.6, kept: 'blocks-home', desk: () => desk, onopen: (name) => {
    pool?.destroy();
    pool = null;
    if (name === 'pool' && dripping) { pool = new Pool($('[data-pool]'), dripping.items); pool.count = Math.floor(dripping.fallen); }
    if (name === 'days') sky?.open();
  } });
  own({ destroy: () => pool?.destroy() });
  const look = () => blocks.choose('chart');

  const asked = chosen(query, null);
  // The set on the chart at first is an example, so the first repository somebody asks for takes its place.
  let example = !asked?.length;
  let desk;
  const marks = () => { for (const button of $$('[data-put]')) button.setAttribute('aria-pressed', Boolean(desk?.names.some((name) => same(name, button.dataset.put)))); };
  /** What the small blocks say about the repositories on the chart. */
  const company = (chart) => {
    const { repos } = chart;
    const all = repos.reduce((sum, repo) => sum + repo.total, 0) || 1;
    if (repos.length) face(blocks, 'chart', tile({ says: number(repos[0].total), small: chart.names[0], picture: html`<span class="mix toned" aria-hidden="true">${repos.map((repo) => html`<i style="flex:${repo.total / all};--tone:${chart.toneOf(repo.repo)}"></i>`)}</span>`, words: 'Back to the chart.' }));
    const [first] = repos;
    if (first) face(blocks, 'readme', tile({ says: 'One line', small: 'to paste', picture: html`<svg class="page-of" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true"><path d="M8 12h52M8 22h64M8 31h44"/><svg x="88" y="6" width="104" height="36" viewBox="0 0 600 120" preserveAspectRatio="none"><path class="run" d="${lifeLine(first)}"/></svg></svg>`, words: 'The chart on the page of your project.' }));
    offer();
  };
  const start = async (names) => {
    desk = await board($('[data-board]'), { names, signal, dockIn: $('[data-block="chart"] .large'), tint: (name, chart) => redden(blocks, name, chart), field: () => { $('.ask input').focus(); }, onchange: (now, chart) => {
      queueMicrotask(marks);
      company(chart);
      grow(blocks);
      redden(blocks, chart.options.lead, chart);
      if (desk) keep({ repos: now.join(',') });
      const [first] = now;
      $('.ask .wide').textContent = first && !example ? 'Add' : 'Show';
      if (!first) return;
      $('.readme img').alt = `Star history of ${first} as it appears in a README`;
      site.picture($('.readme img'), `/${first}.svg?theme=${document.documentElement.dataset.theme}`);
      $('.readme b').textContent = first.split('/')[1];
      $('.embed code').textContent = embedCode(first);
    } });
    marks();
    offer();
  };
  const fill = async (work, failed) => { try { await work(); } catch (error) { if (error.name !== 'AbortError' && !signal.aborted) failed?.(error); } };

  const mine = $('[data-block="followed"] .inner');
  mine.innerHTML = html`<p class="under" data-none>Nobody yet. Press Follow on the page of any repository, or begin with those on the chart.</p><ol class="rows stars"></ol><p class="after"><button type="button" class="quiet lined" data-these hidden></button></p><p class="oops" role="alert"></p>`;
  /** Those on the chart can be followed at once. */
  function offer() {
    const fresh = desk?.chart.repos.filter(({ repo }) => !follows(repo)) ?? [];
    const button = $('[data-these]', mine);
    button.hidden = !fresh.length;
    button.textContent = fresh.length === 1 ? `Follow ${fresh[0].repo.split('/')[1]}` : `Follow the ${fresh.length} on the chart`;
  }
  let lives = new Map();
  const watch = async () => {
    const all = followed();
    const read = await Promise.all(all.map((repo) => lives.get(repo) ?? api(`repo/${repo}`, signal).catch((error) => { if (error.name === 'AbortError') throw error; return null; })));
    if (signal.aborted) return;
    lives = new Map(read.map((repo, i) => [all[i], repo]).filter(([, repo]) => repo));
    const rows = read.map((repo, i) => {
      const back = repo && news(all[i], repo.total);
      const week = repo ? repo.daily.slice(-7).reduce((a, b) => a + b, 0) : 0;
      return { repo: all[i], life: repo, gain: back ? back.gain : week, since: back?.since };
    }).sort((a, b) => b.gain - a.gain);
    const says = (n) => `${n < 0 ? '−' : '+'}${number(Math.abs(n))}`;
    $('ol', mine).innerHTML = html`${rows.map(({ repo, life, gain, since }, i) => { const [owner, short] = repo.split('/'); return html`<li style="--i:${i}"><a href="/${repo}"><b>${short}</b><span>${life ? life.description || owner : 'could not be read now'}</span></a>${life ? spark(life, 30) : html`<span></span>`}<span class="gain">${life && html`${says(gain)} <small>${since ? 'since then' : 'in 7 days'}</small>`}</span><button type="button" class="put" data-leave="${repo}" aria-pressed="true" aria-label="Stop following ${repo}"><i aria-hidden="true"></i></button></li>`; })}`;
    follow($('ol', mine));
    $('[data-none]', mine).hidden = rows.length > 0;
    const known = rows.filter(({ life }) => life);
    const since = known.map((row) => row.since).filter(Boolean);
    const sum = known.reduce((all, { gain }) => all + gain, 0);
    if (!known.length) face(blocks, 'followed', tile({ says: 'Nobody', small: 'yet', words: 'Follow a few, and see here what came while you were away.' }));
    else {
      const most = Math.max(1, ...known.map(({ gain }) => gain));
      const day = since.length && shortDate(Math.floor(Math.min(...since) / 86_400_000));
      face(blocks, 'followed', tile({ says: says(sum), small: day ? `since ${day}` : 'in 7 days', picture: bars(known.map(({ gain }, i) => ({ share: Math.max(0, gain) / most, lit: !i })), 'life'), words: known.length > 1 ? `${known[0].repo.split('/')[1]} got the most of ${known.length}.` : `All of it ${known[0].repo.split('/')[1]}.` }));
    }
    offer();
  };
  mine.onclick = async (e) => {
    const button = e.target.closest('[data-leave]');
    let wrong;
    if (button) followIt(button.dataset.leave);
    else if (e.target.closest('[data-these]')) for (const repo of desk.chart.repos) { if (wrong || follows(repo.repo)) continue; lives.set(repo.repo, repo); wrong = followIt(repo.repo, repo.total); } else return;
    await watch();
    $('.oops', mine).textContent = wrong ?? '';
  };

  const rising = $('[data-block="rising"] .large');
  const list = $('ol', rising);
  let latest;
  const rise = async (period) => {
    latest = period;
    const days = RISING[period];
    list.setAttribute('aria-busy', 'true');
    const top = await api(`top?by=gained&days=${days}`, signal);
    const items = top.items.slice(0, 8);
    const lives = await Promise.all(items.map((item) => api(`repo/${item.repo}`, signal).catch(() => null)));
    if (latest !== period || signal.aborted) return;
    list.removeAttribute('aria-busy');
    $('header a', rising).href = `/top?by=${period}`;
    list.innerHTML = html`${items.map((item, i) => { const [owner, short] = item.repo.split('/'); return html`<li style="--i:${i}"><a href="/${item.repo}"><b>${short}</b><span>${item.description || owner}</span></a>${lives[i] ? spark(lives[i], days === 7 ? 30 : days) : html`<span></span>`}<span class="gain">+${number(item.value)}</span><button type="button" class="put" data-put="${item.repo}" aria-pressed="false" aria-label="Show ${item.repo} on the chart"><i aria-hidden="true"></i></button></li>`; })}`;
    follow(list);
    marks();
    const [first] = items;
    if (period === 'week' && first) face(blocks, 'rising', tile({ says: `+${compact(first.value)}`, small: first.repo.split('/')[1], picture: bars(items.map((item, i) => ({ share: item.value / first.value, lit: !i })), 'life'), words: 'The most new stars in 7 days.' }));
  };
  list.onclick = async (e) => {
    const button = e.target.closest('[data-put]');
    if (!button || !desk) return;
    // The example gives way to what is asked for.
    const wrong = example ? await desk.change([button.dataset.put]).then(() => { example = false; }, (error) => explain(error).text) : await desk.toggle(button.dataset.put);
    $('.oops', rising).textContent = wrong ?? '';
    if (wrong) { button.classList.remove('no'); void button.offsetWidth; button.classList.add('no'); } else look();
  };
  onSlip(rising, (_, value) => fill(() => rise(value)));

  onAsk(app, async (repo, tell) => {
    if (!desk) { go(`/?repos=${repo}`); return undefined; }
    if (!example && desk.names.some((name) => same(name, repo))) { look(); desk.chart.light(desk.names.find((name) => same(name, repo))); return undefined; }
    let wrong;
    if (example) { try { await desk.change([repo], tell); } catch (error) { if (error.name === 'AbortError') return undefined; wrong = explain(error).text; } } else wrong = await desk.add(repo, tell);
    if (wrong) return wrong;
    example = false;
    $('.ask .wide').textContent = 'Add';
    const field = $('.ask input');
    field.value = '';
    field.placeholder = 'Add another to compare';
    $('.ask .oops').textContent = '';
    if (matchMedia('(pointer: coarse)').matches) field.blur(); // its keyboard would hide the chart
    look();
    return undefined;
  });
  $('.ask .sets').onclick = (e) => { const button = e.target.closest('button'); if (button && desk) { example = false; look(); desk.change(SETS[button.value][1]).catch(() => {}); } };
  await Promise.all([
    fill(() => start(asked?.length ? asked : SETS[0][1]), (error) => {
      const host = $('[data-board]');
      host.innerHTML = html`<p class="failure" role="alert">${explain(error).text} <button type="button" class="quiet">Show an example</button></p>`;
      $('button', host).onclick = () => go('/');
    }),
    fill(() => rise('week')),
    fill(watch),
    fill(async () => { const top = await api('top?by=day', signal); if (signal.aborted) return;
      sky = bigDays($('[data-block="days"] .inner'), top.items);
      const [first] = top.items;
      if (first) face(blocks, 'days', tile({ says: `+${compact(first.value)}`, small: first.repo.split('/')[1], picture: html`<span class="peaks" aria-hidden="true">${top.items.slice(0, 14).map((item) => html`<i style="--h:${Math.max(6, (item.value / first.value) * 100).toFixed(1)}%"></i>`)}</span>`, words: `In one day, ${longDate(first.best.day)}.` }));
    }),
    fill(() => luck($('[data-block="luck"] .inner'), signal, (repo) => face(blocks, 'luck', tile({ says: repo.repo.split('/')[1], picture: html`<svg class="trace" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="${lifeLine(repo)}"/></svg>`, words: `${plural(repo.total, 'star')} since ${yearOf(repo.start)}.` })))),
    fill(async () => {
      const top = await api('top?by=gained&days=7', signal);
      const items = top.items.filter((item) => item.value > 0);
      if (signal.aborted || !items.length) return;
      dripping = { items, fallen: 0 };
      const rate = items.reduce((sum, item) => sum + item.value, 0) / (7 * 86_400);
      const tell = () => { const n = Math.floor(dripping.fallen); return tile({ says: number(n), small: n === 1 ? 'star since you came' : 'stars since you came', picture: html`<span class="tube" data-full="${(n % 100) / 100}" aria-hidden="true"><i style="--w:${n % 100}%"></i></span>`, words: `At last week's pace: one every ${rate > 1 ? 'second' : `${Math.round(1 / rate)} s`}.` }); };
      face(blocks, 'pool', tell());
      if (blocks.open === 'pool') blocks.onopen('pool');
      let was = performance.now();
      const clock = setInterval(() => {
        const now = performance.now();
        const before = Math.floor(dripping.fallen);
        dripping.fallen += ((now - was) / 1000) * rate;
        was = now;
        const n = Math.floor(dripping.fallen);
        if (n === before) return;
        const small = $('[data-block="pool"] .face');
        const says = $('.says', small);
        says.firstChild.textContent = `${number(n)} `;
        $('small', says).textContent = n === 1 ? 'star since you came' : 'stars since you came';
        $('.tube', small).dataset.full = (n % 100) / 100;
        $('.tube', small).firstElementChild.style.setProperty('--w', `${n % 100}%`);
        blocks.shed('pool');
        blocks.beat();
      }, 250);
      own({ destroy: () => clearInterval(clock) });
    }),
  ]);
}

/** The best day of each repository: when it was, and how many stars it brought. */
function bigDays(host, items) {
  if (!items.length) { host.innerHTML = html`<p class="under">No repository has a best day yet.</p>`; return null; }
  const days = items.map((item) => item.best.day);
  const year = yearOf(Math.max(...days));
  const first = yearOf(Math.min(...days));
  const [top, low] = [items[0].value * 1.35, items.at(-1).value / 1.15];
  const level = (v) => (Math.log(v / low) / Math.log(top / low)) * 100;
  const spans = { year: [yearDay(year), yearDay(year + 1)], all: [yearDay(first), yearDay(year + 1)] };
  host.innerHTML = html`${slip('span', 'Years', [['year', year], ['all', `Since ${first}`]], 'year')}
    <div class="sky"><div class="field-of">${[5000, 10_000, 20_000, 50_000].filter((v) => v > low && v < top).map((v) => html`<span class="level" style="bottom:${level(v).toFixed(2)}%">${compact(v)}</span>`)}<div data-times></div>
      ${items.map((item, i) => html`<a class="dot" href="/${item.repo}?day=${isoDate(item.best.day)}" aria-label="${item.repo}, ${number(item.value)} stars on ${longDate(item.best.day)}" data-at="${item.best.day}" style="bottom:${level(item.value).toFixed(2)}%;--size:${(17 + 40 * Math.sqrt(item.value / top)).toFixed(1)}px;--i:${i}"><i></i><span>${item.repo.split('/')[1]}</span></a>`)}</div></div><p class="under" data-tell>&nbsp;</p>`;
  const field = $('.field-of', host);
  const tell = $('[data-tell]', host);
  const usual = `${press} a drop to see that day.`;
  tell.textContent = usual;
  const say = (e) => { const i = $$('.dot', host).indexOf(e.target.closest?.('.dot')); tell.innerHTML = i < 0 ? usual : html`<b>${items[i].repo}</b> got ${number(items[i].value)} stars on ${longDate(items[i].best.day)}`; };
  field.addEventListener('pointerover', say);
  field.addEventListener('focusin', say);
  field.addEventListener('pointerleave', () => { tell.textContent = usual; });
  let span = 'year';
  const place = () => {
    const [from, to] = spans[span];
    const at = (d) => ((d - from) / (to - from)) * 100;
    const wide = field.clientWidth;
    const count = span === 'year' ? 12 : year - first + 1;
    const every = Math.ceil(count / Math.max(3, Math.floor(wide / 60)));
    const times = Array.from({ length: count }, (_, i) => (span === 'year' ? [yearDay(year, i), monthYear(yearDay(year, i)).slice(0, 3)] : [yearDay(first + i), String(first + i)]));
    $('[data-times]', host).innerHTML = html`${times.filter((_, i) => i % every === 0).map(([d, text]) => html`<span class="time" style="left:${at(d).toFixed(2)}%">${text}</span>`)}`;
    const dots = $$('.dot', host).map((dot) => ({ dot, d: +dot.dataset.at, size: dot.offsetWidth, x: (at(+dot.dataset.at) / 100) * wide, y: (parseFloat(dot.style.bottom) / 100) * field.clientHeight, w: dot.lastElementChild.offsetWidth }));
    const taken = [];
    for (const { dot, d, x, y, w, size } of dots) {
      const off = d < from;
      dot.style.left = `${at(d).toFixed(2)}%`;
      dot.classList.toggle('off', off);
      dot.inert = off;
      const flip = x + size / 2 + w + 6 > wide;
      dot.classList.toggle('flip', flip);
      // A name is written where it covers neither another name nor a drop.
      const left = flip ? x - size / 2 - w - 2 : x + size / 2 + 2;
      const free = !off && !taken.some(([l, b, r, t]) => left < r + 6 && left + w > l - 6 && y - 9 < t && y + 9 > b) && !dots.some((o) => o.dot !== dot && o.d >= from && o.x > left - 8 && o.x < left + w + 8 && Math.abs(o.y - y) < 17);
      dot.classList.toggle('named', free);
      if (free) taken.push([left, y - 9, left + w, y + 9]);
    }
    spots?.land(dots.map(({ d, x, y, size }, i) => ({ d, x, y: field.clientHeight - y, r: size * 0.29, seed: i })).filter((drop) => drop.d >= from).sort((p, q) => p.d - q.d));
  };
  let spots;
  onSlip(host, (_, value) => { span = value; place(); });
  const watch = new ResizeObserver(place);
  own({ destroy: () => watch.disconnect() });
  watch.observe(field);
  document.fonts?.ready.then(place);
  Spots.over(field).then((made) => { if (made && field.isConnected) { spots = own(made); place(); } }).catch(() => {}); // the round dots stay
  return { open: () => spots?.open() };
}

/** A repository nobody asked for. The next one is a click away. */
const lifeLine = (repo) => `M${Array.from({ length: 101 }, (_, i) => `${i * 6} ${(116 - (repo.sums[Math.round((i / 100) * (repo.sums.length - 1))] / (repo.total || 1)) * 108).toFixed(1)}`).join('L')}`;
async function luck(host, signal, told) {
  host.innerHTML = html`<a class="meet" href="/random"><b data-name>…</b><span data-about></span><span data-line></span><span class="under" data-count></span></a><button type="button" class="wide" data-again>Another one</button>`;
  const name = $('[data-name]', host);
  const button = $('[data-again]', host);
  let last;
  const roll = () => once(button, async () => {
    const stop = scramble(name, signal);
    let pick;
    for (let i = 0; i < 4; i++) { pick = (await api('random', signal)).repo; if (pick !== last) break; }
    last = pick;
    const repo = withSums(await api(`repo/${pick}`, signal));
    $('.meet', host).href = `/${pick}`;
    $('[data-about]', host).textContent = repo.description || 'No description';
    $('[data-count]', host).textContent = `${plural(repo.total, 'star')} since ${longDate(repo.start)}, best day ${number(repo.best.stars)}`;
    $('[data-line]', host).innerHTML = html`<svg viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="${lifeLine(repo)}"/></svg>`;
    told(repo);
    await stop(repo.repo);
  });
  button.onclick = () => roll().catch(() => {});
  await roll();
}

/** Letters tumble until the name is known, then lock from left to right. */
function scramble(el, signal) {
  const size = (text) => el.style.setProperty('--word', longestWord(text));
  if (reducedMotion()) return async (text) => { size(text); el.innerHTML = parted(text); };
  const letters = 'abcdefghijklmnopqrstuvwxyz-';
  const any = () => letters[Math.floor(Math.random() * letters.length)];
  const length = Math.max(8, el.textContent.length);
  el.style.minHeight = `${el.offsetHeight}px`; // the tumbling letters take one line, and the page keeps still under them
  el.setAttribute('aria-busy', 'true');
  let timer = setInterval(() => { el.textContent = Array.from({ length }, any).join(''); }, 50);
  signal.addEventListener('abort', () => clearInterval(timer), { once: true });
  return (text) => new Promise((done) => {
    clearInterval(timer);
    if (signal.aborted) { done(); return; }
    size(text);
    let n = 0;
    timer = setInterval(() => {
      n += Math.max(1, text.length / 12);
      el.textContent = [...text].map((c, i) => (i < n || c === '/' ? c : any())).join('');
      if (n < text.length) return;
      clearInterval(timer);
      el.innerHTML = parted(text);
      el.style.minHeight = '';
      el.removeAttribute('aria-busy');
      done();
    }, 40);
  });
}

const MILES = [100, 1000, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000];

/** An address from GitHub, if it is one that may be linked. */
function safeLink(text) {
  try { const link = new URL(text); return ['http:', 'https:'].includes(link.protocol) ? link : null; } catch { return null; }
}

/** What people on Hacker News said around a jump. */
const posts = (jump) => jump.posts?.length > 0 && html`<ul class="posts">${jump.posts.map((post) => html`<li><a href="${safeLink(post.url)?.href ?? '#'}" rel="nofollow noopener" title="${post.title}">${post.title}</a><span>Hacker News, ${longDate(post.day)}, ${plural(post.points, 'point')}, ${plural(post.comments, 'comment')}</span></li>`)}</ul>`;

async function repoPage(signal, name, query, random = false) {
  waiting(`Reading ${name}`);
  const repo = withSums(await api(`repo/${name}`, signal, progress));
  sourceNote(repo);
  if (repo.repo !== name && !random) { // another case, or renamed on GitHub
    history.replaceState(history.state, '', `/${repo.repo}${location.search}`);
    address = location.pathname + location.search;
  }
  document.title = `${repo.repo} star history · BloodGit History`;
  const [owner, short] = repo.repo.split('/');
  const end = repo.start + repo.daily.length;
  const home = safeLink(repo.homepage);
  const top = html`<div class="who"><h1 style="--word:${longestWord(repo.repo)}"><span>${owner}/</span><wbr>${short}</h1><p class="links">${random && html`<button type="button" class="wide red" data-roll>Another one</button>`}${repo.total > 0 && html`<button type="button" class="quiet" data-follow aria-pressed="${String(follows(repo.repo))}">${follows(repo.repo) ? 'Following' : 'Follow'}</button><button type="button" class="quiet" data-share>Share</button>`}</p><div class="about"><p>${repo.description || 'It has no description on GitHub.'}</p><p class="meta">${repo.language && html`<a href="/top?language=${encodeURIComponent(repo.language)}">${repo.language}</a>`}${repo.license && html`<span>${repo.license}</span>`}<a href="https://github.com/${repo.repo}">GitHub</a>${home && html`<a href="${home.href}" rel="nofollow noopener">${home.host.replace(/^www\./, '')}</a>`}</p></div></div>`;
  if (!repo.total) { show(html`<div class="page plain">${top}<p>No stars yet. The first one will show up here.</p></div>`); if (random) $('[data-roll]').onclick = rollAgain; return; }

  const biggest = repo.jumps[0]?.stars ?? 1;
  const miles = MILES.map((goal) => [goal, repo.sums.findIndex((sum) => sum >= goal)]).filter(([, at]) => at > 0);
  const [from, to] = [yearOf(repo.start), yearOf(end - 1)];
  const jumps = repo.jumps.length ? html`<ol class="rows jumps">${repo.jumps.map((j, i) => html`<li style="--i:${i}"><button type="button" data-jump="${i}"><span>${dateRange(j.from, j.to)}</span><span class="wet-bar"><i style="width:${Math.max(1.5, (j.stars / biggest) * 100).toFixed(1)}%"></i></span><b>+${number(j.stars)}</b><span>${j.release ? j.release.tag : j.from < (repo.releases_since ?? 0) ? 'older releases not read' : ''}</span></button>${posts(j)}</li>`)}</ol>`
    : html`<p class="under">${repo.too_young ? 'Too young to tell which days are unusual.' : 'It grew evenly: no day had four times its usual stars.'}</p>`;
  const reached = miles.length > 0 && html`<h3>Behind it</h3><ol class="rows miles">${miles.toReversed().map(([goal, at]) => html`<li><button type="button" data-mile="${repo.start + at}"><b>${number(goal)}</b><span>${longDate(repo.start + at)}</span><span>day ${number(at + 1)}</span></button></li>`)}</ol>`;
  const project = html`${glance(repo, null, ['alive', 'made'])}<dl class="facts">${repo.license && html`<div><dt>Licence</dt><dd>${repo.license}</dd></div>`}${repo.github && html`<div><dt>Forks</dt><dd>${number(repo.github.forks)}</dd></div>`}${repo.topics?.length > 0 && html`<div><dt>Topics</dt><dd class="topics">${repo.topics.map((topic) => html`<a href="https://github.com/topics/${encodeURIComponent(topic)}">${topic}</a>`)}</dd></div>`}</dl>`;
  show(html`<div class="page plain repo">${top}
    <div class="blocks">
      ${block('chart', 'Stars', null, TILES.chart(repo), html`<div data-board></div>`)}
      ${block('growth', 'Last 30 days', 'Counted day by day.', TILES.growth(repo, null), glance(repo, null, ['growing', 'yearly', 'releases']))}
      ${block('goal', repo.habits.goal ? `On the way to ${compact(repo.habits.goal.stars)}` : 'Milestones', 'How long each round number took.', TILES.goal(repo, null), html`${glance(repo, null, ['next'])}${reached}`)}
      ${block('jumps', 'Jumps', 'Days with at least four times the usual stars. What stands beside one came out near it, which is not proof that it was the cause.', TILES.jumps(repo, null), jumps)}
      ${block('place', 'Among the others', 'Of the repositories tracked here, not all of GitHub.', TILES.place(repo, null), '')}
      ${block('days', 'Every day', 'One vessel: a branch for every year, a twig for every month, as thick as the stars it brought.', TILES.days(repo, null), html`${slip('year', 'Year', [['', 'All years'], ...Array.from({ length: to - from + 1 }, (_, i) => [from + i, from + i])], '')}<div class="family"></div><div class="calendar" hidden></div><p class="under" data-tell>&nbsp;</p>${glance(repo, null, ['moment', 'rush'])}`)}
      ${block('project', 'The project', 'What GitHub says about it.', TILES.project(repo, null), project)}
    </div>${floor(dryOf(repo) > 0.15 ? `Its blood is drying: last month brought ${prime(repo).part < 0.01 ? 'less than 1' : Math.round(prime(repo).part * 100)}% of what a month of ${prime(repo).year} did.` : `The more stars last month brought, the more it bleeds.${reducedMotion() || !pulseOf(repo) ? '' : ` Its heart beats ${pulseOf(repo)} times a minute, once for every star it gets a day.`}`)}</div>
    ${shareWindow(`/${repo.repo}.png`, repo.repo, repo.repo)}`);
  onShare(`/${repo.repo}`);
  news(repo.repo, repo.total);
  $('[data-follow]').onclick = (e) => {
    const button = e.currentTarget;
    const wrong = followIt(repo.repo, repo.total);
    button.setAttribute('aria-pressed', follows(repo.repo));
    button.textContent = wrong ? 'Twelve is the most' : follows(repo.repo) ? 'Following' : 'Follow';
  };
  if (random) $('[data-roll]').onclick = rollAgain;
  for (const list of $$('.rows')) follow(list);

  const given = (query.get('with') ?? '').split(',').map(parseRepo).filter((other) => other && !same(other, repo.repo)).slice(0, MOST - 1);
  const view = { ...viewOf(query), lead: repo.repo };
  let ready = false;
  const settings = { fixed: repo.repo, signal, view, dockIn: $('[data-block="chart"] .large'), onchange: (names) => { if (ready) keep({ with: names.slice(1).join(','), from: '', to: '' }); settings.marks?.(); if (ready) blocks.freshen('chart', 700); } };
  const host = $('[data-board]');
  let desk;
  const blocks = onStage = blocksOf(query, { heat: heatOf(repo), dry: dryOf(repo), pulse: pulseOf(repo), desk: () => desk, falls: random, kept: 'blocks' });
  try { desk = await board(host, { ...settings, names: [repo.repo, ...given] }); } catch (error) {
    if (error.name === 'AbortError') return;
    if (!given.length) throw error;
    desk = await board(host, { ...settings, names: [repo.repo] }); // one of the others can't be had
  }
  if (signal.aborted) return;
  ready = true;
  const { chart } = desk;
  /** Everything on this page is about its own repository, by date. */
  const back = () => { blocks.choose('chart'); if (chart.options.align === 'start') chart.set({ align: 'date' }); if (chart.options.lead !== repo.repo) chart.light(repo.repo); see(host); };
  const near = (at, side) => { back(); chart.fly(at - side, at + side + 1); chart.pin(at); };
  const show30 = () => { back(); chart.unpin(); if (chart.options.mode !== 'daily') chart.set({ mode: 'daily' }); };
  const acts = {
    month: () => { show30(); chart.fly(end - 365, end); },
    daily: () => { show30(); chart.fly(null); },
    rush: () => { const { from, to } = repo.habits.rush; show30(); chart.fly(from - 70, to + 130); },
  };
  for (const box of $$('[data-block="growth"] .large, [data-block="days"] .large')) box.addEventListener('click', (e) => {
    const year = repo.habits.years.find((y) => y.year === +e.target.closest('[data-year]')?.dataset.year);
    if (year) { back(); chart.unpin(); chart.fly(Math.max(year.from, repo.start), Math.min(year.to, end)); return; }
    acts[e.target.closest('[data-act]')?.dataset.act]?.();
  });
  api(`place/${repo.repo}`, signal).then((place) => {
    if (signal.aborted) return;
    const [small, rows] = [$('[data-block="place"] .face'), $('[data-block="place"] .inner')];
    small.innerHTML = TILES.place(repo, place);
    rows.innerHTML = html`${glance(repo, place, ['standing'])}${place.peers.length > 0 && html`<h3>At the same age <span>Day ${number(place.age?.days ?? repo.daily.length)}, about ${number(repo.total)} stars, and what came next</span><button type="button" class="quiet lined" data-all>Compare them from day one</button></h3>${peers(repo, place)}`}`;
    blocks.renew();
    if (!place.peers.length) return;
    follow($('.peers', rows));
    const marks = () => { for (const button of $$('[data-put]', rows)) button.setAttribute('aria-pressed', desk.names.some((name) => same(name, button.dataset.put))); };
    marks();
    settings.marks = marks;
    const together = () => { blocks.choose('chart'); if (chart.options.align !== 'start' && desk.names.length > 1) chart.set({ align: 'start' }); see(host); };
    $('.peers', rows).onclick = async (e) => { const button = e.target.closest('[data-put]'); if (button && !(await desk.toggle(button.dataset.put))) together(); };
    $('[data-all]', rows).onclick = async () => { await desk.change([repo.repo, ...place.peers.map((peer) => peer.repo).slice(0, MOST - 1)]).catch(() => {}); together(); };
  }).catch(() => {}); // the page is whole without it
  for (const button of $$('[data-jump]')) button.onclick = () => { back(); chart.openJump(repo.jumps[button.dataset.jump]); };
  for (const button of $$('[data-mile]')) button.onclick = () => near(+button.dataset.mile, 60);
  days($('[data-block="days"] .large'), repo, (at) => near(at, 20));
  const best = day(query.get('day'));
  if (best != null && best >= repo.start && best < end) { chart.fly(best - 30, best + 31); chart.pin(best); }
}

/** All its years as one vessel, or a year of days, a dot each. */
function days(host, repo, act) {
  const box = $('.calendar', host);
  const tell = $('[data-tell]', host);
  const sorted = repo.daily.filter(Boolean).sort((a, b) => a - b);
  const steps = [0.5, 0.8, 0.95, 0.99].map((share) => sorted[Math.floor(sorted.length * share)] ?? Infinity);
  const level = (stars) => (stars ? 1 + steps.filter((step) => stars > step).length : 0);
  const end = repo.start + repo.daily.length;
  let usual = '';
  const draw = (year) => {
    const start = yearDay(year);
    const days = yearDay(year + 1) - start;
    const skip = (start + 3) % 7; // weeks begin on Monday; day 0 was a Thursday
    const cells = Array.from({ length: days }, (_, i) => {
      const at = start + i;
      const out = at < repo.start || at >= end;
      return html`<i${out ? html` class="out"` : html` class="l${level(repo.daily[at - repo.start])}" data-at="${at}"`} style="--w:${Math.floor((i + skip) / 7)}${i === 0 && html`;grid-row:${skip + 1}`}"></i>`;
    });
    const months = Array.from({ length: 12 }, (_, m) => html`<span style="grid-column:${Math.floor((yearDay(year, m) - start + skip + 6) / 7) + 1}">${monthYear(yearDay(year, m)).slice(0, 3)}</span>`);
    let sum = 0;
    for (let i = 0; i < days; i++) sum += repo.daily[start + i - repo.start] ?? 0;
    usual = `${plural(sum, 'star')} in ${year}. ${press} a dot to find that day on the chart.`;
    tell.textContent = usual;
    box.innerHTML = html`<div class="weeks" role="img" aria-label="${plural(sum, 'star')} in ${year}"><div class="months">${months}</div><div class="squares">${cells}</div></div>`;
    const seen = $('.l5', box);
    box.scrollLeft = seen ? seen.offsetLeft - box.clientWidth / 2 : 0;
  };
  const family = own(new Family($('.family', host), repo, pulseOf(repo), {
    tell: (at, stars) => { tell.textContent = at == null ? family.usual : `${monthYear(at)}: ${plural(stars, 'star')}`; },
    act: (at) => act(at + 15),
  }));
  const turn = (year) => {
    family.host.hidden = Boolean(year);
    box.hidden = !year;
    if (year) draw(+year); else tell.textContent = family.usual;
  };
  onSlip(host, (_, value) => turn(value));
  const tabs = $('.slip', host);
  const pressed = $('[aria-pressed="true"]', tabs);
  if (pressed && tabs.scrollWidth > tabs.clientWidth + 10) tabs.scrollLeft = pressed.offsetLeft - (tabs.clientWidth - pressed.offsetWidth) / 2;
  box.onpointerover = (e) => { const at = e.target.dataset?.at; tell.textContent = at ? `${fullDate(+at)}: ${plural(repo.daily[at - repo.start], 'star')}` : usual; };
  box.onpointerleave = () => { tell.textContent = usual; };
  box.onclick = (e) => { const at = e.target.dataset?.at; if (at) act(+at); };
  turn('');
}

/** The repositories in an address, without repeats. */
function chosen(query, usual) {
  const given = query.get('repos');
  if (given == null) return usual;
  const names = given.split(',').map(parseRepo).filter(Boolean);
  return names.filter((n, i) => names.findIndex((m) => same(m, n)) === i).slice(0, MOST);
}

/* Top */

const RANKINGS = {
  stars: { tab: 'All time', path: 'top?by=stars', text: 'All stars.' },
  week: { tab: '7 days', path: 'top?by=gained&days=7', text: 'Stars gained' },
  month: { tab: '30 days', path: 'top?by=gained&days=30', text: 'Stars gained' },
  year: { tab: 'Year', path: 'top?by=gained&days=365', text: 'Stars gained' },
  day: { tab: 'Best day', path: 'top?by=day', text: 'The most stars in one day.' },
};
const ERA_ROWS = 10; // as many as the curtain has strands

/** The field that keeps to one language. `tongues` are the server's, with how many repositories each has. */
const chooser = (tongues, chosen) => tongues.length > 1 && html`<label class="choose${chosen && ' on'}"><span aria-hidden="true">${chosen || 'All languages'}</span><select aria-label="Language"><option value="">All languages</option>${tongues.map(({ language, repos }) => html`<option value="${language}"${language === chosen && html` selected`}>${language} (${repos})</option>`)}</select></label>`;
function onChoose(act) {
  const choose = $('.choose select');
  if (choose) choose.onchange = () => { choose.previousElementSibling.textContent = choose.value || 'All languages'; choose.parentElement.classList.toggle('on', Boolean(choose.value)); act(choose.value); };
}
const monthOf = (text) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(text ?? '') ? Date.UTC(+text.slice(0, 4), +text.slice(5), 0) / 86_400_000 : null);

/** The places after the first `skip` of a ranking. */
const places = (items, by, skip = 0) => items.slice(skip).map((item, i) => html`<li${i + skip === 0 && html` class="leads"`} style="--i:${Math.min(i, 24)}">${placeRow(item, { rank: i + skip + 1, value: item.value, share: item.value / (items[0].value || 1), note: by === 'day' ? longDate(item.best.day) : null })}</li>`);

async function topPage(signal, query) {
  let by = Object.hasOwn(RANKINGS, query.get('by') ?? '') ? query.get('by') : 'stars';
  let tongue = query.get('language') ?? '';
  waiting('Counting');
  const { items: tongues } = await api('languages', signal).catch((error) => { if (error.name === 'AbortError') throw error; return { items: [] }; });
  if (!tongues.some(({ language }) => language === tongue)) tongue = '';
  const pathOf = (ranking) => RANKINGS[ranking].path + (tongue && `&language=${encodeURIComponent(tongue)}`);
  const [first, history] = await Promise.all([api(pathOf(by), signal), api(`eras?most=${ERA_ROWS}`, signal).catch((error) => { if (error.name === 'AbortError') throw error; return null; })]);
  sourceNote(first);
  show(html`<div class="page plain top-page"><div class="reading"><div><h1 class="figure">Today</h1><p class="note"></p></div><div class="sieve">${chooser(tongues, tongue)}${slip('by', 'Ranking', Object.entries(RANKINGS).map(([key, { tab }]) => [key, tab]), by)}</div></div>
    <div data-curtain></div><ol class="ranks" data-list></ol><p class="under" data-from></p></div>`);
  const list = $('[data-list]');
  const curtain = own(new Curtain($('[data-curtain]')));
  const [figure, note] = [$('.figure'), $('.reading .note')];
  const from = $('[data-from]');
  let eras;
  let dock;
  const tops = { [pathOf(by)]: first };
  const past = () => by === 'stars' && !tongue && eras && !eras.now;
  /** The first places hang from the curtain, the list goes on from there. */
  const lay = () => {
    const top = tops[pathOf(by)];
    const travels = by === 'stars' && !tongue && eras;
    list.hidden = Boolean(past());
    list.classList.toggle('dated', by === 'day');
    if (!travels) curtain.set(top.items.map((item) => ({ repo: item.repo, value: item.value, note: by === 'day' ? longDate(item.best.day) : '' })));
    if (!list.hidden) list.innerHTML = html`${places(top.items, by, Curtain.most($('[data-curtain]').clientWidth))}`;
    dock?.host.classList.toggle('away', !travels);
    if (!travels) {
      figure.textContent = by === 'day' ? 'Best days' : { week: 'This week', month: 'This month', year: 'This year', stars: 'All time' }[by];
      delete figure.dataset.text;
      note.textContent = top.period ? `${RANKINGS[by].text} from ${dateRange(top.period.from, top.period.to)}` : RANKINGS[by].text;
    }
    from.textContent = `Among the ${number(top.tracked)} ${tongue && `${tongue} `}repositories tracked here, not all of GitHub.${travels ? ' What was big once and is gone today is missing.' : ''}`;
  };
  if (history?.repos?.length) {
    dock = own(new Dock([{ name: 'play', icon: 'play', label: 'Play', act: () => eras.toggle() }], html`<label class="time"><span class="unseen">Month</span><input type="range"></label>`));
    if (reducedMotion()) $('[data-name="play"]', dock.host).hidden = true;
    let was = null;
    eras = own(new Eras(history, ERA_ROWS, { figure, note, onorder: (items) => { if (by === 'stars' && !tongue) curtain.set(items); }, range: $('input', dock.host),
      onplay: (on) => { dock.label('play', on ? 'Stop' : 'Play', on ? 'stop' : 'play'); },
      onmove: (month) => { if (!eras) return; if (Boolean(month) !== was) { was = Boolean(month); lay(); } if (!eras.frame) keep({ at: month ?? '' }); } }));
    const at = monthOf(query.get('at'));
    if (at != null) eras.seek(at);
  }
  lay();
  const turn = async () => {
    const path = pathOf(by);
    keep({ by: by === 'stars' ? '' : by, language: tongue, at: '' });
    eras?.stop();
    list.setAttribute('aria-busy', 'true');
    try {
      tops[path] ??= await api(path, signal);
      if (path !== pathOf(by) || signal.aborted) return;
      if (by === 'stars' && eras) eras.move(eras.last);
      lay();
    } catch (error) { if (error.name !== 'AbortError' && path === pathOf(by)) list.innerHTML = html`<li class="failure" role="alert">${explain(error).text}</li>`; } finally { if (path === pathOf(by)) list.removeAttribute('aria-busy'); }
  };
  onSlip(app, (_, value) => { by = value; turn(); });
  onChoose((value) => { tongue = value; turn(); });
}

/* Map */

async function mapPage(signal, query) {
  waiting('Drawing the map');
  const [data, { items }] = await Promise.all([api('field', signal), api('languages', signal).catch((error) => { if (error.name === 'AbortError') throw error; return { items: [] }; })]);
  sourceNote({ as_of: data.days.at(-1) });
  const chosen = items.some(({ language }) => language === query.get('language')) ? query.get('language') : '';
  show(html`<div class="page plain top-page map-page"><div class="reading"><div><h1 class="figure">Today</h1><p class="note"></p></div><div class="sieve">${chooser(items, chosen)}</div></div>
    <div class="ocean"></div><p class="told" aria-live="polite"></p><p class="under">Each drop is one of the ${number(data.tracked)} repositories tracked here. Right: more stars. Up: more of them in the month before. The tail points to where it came from, and vessels lead to others in the same language.</p></div>`);
  const told = $('.told');
  const usual = matchMedia('(hover: none)').matches ? 'Tap a drop to see the way it took.' : 'Point at a drop to see the way it took, click to keep it.';
  let map;
  const dock = own(new Dock([{ name: 'play', icon: 'play', label: 'Play', act: () => map.toggle() }], html`<label class="time"><span class="unseen">Month</span><input type="range"></label>`));
  if (reducedMotion()) $('[data-name="play"]', dock.host).hidden = true;
  const tell = (repo) => { told.innerHTML = repo ? map.words(repo) : usual; };
  map = own(new StarMap($('.ocean'), data, { figure: $('.figure'), note: $('.reading .note'), range: $('input', dock.host), tongue: chosen,
    onplay: (on) => dock.label('play', on ? 'Stop' : 'Play', on ? 'stop' : 'play'),
    onpick: (repo) => { tell(repo); if (map && !map.running) keep({ repo: map.picked?.repo ?? '' }); },
    onmove: (month) => { if (!map) return; if (map.picked) tell(map.picked); if (!map.running) keep({ at: month ?? '' }); } }));
  tell(null);
  onChoose((value) => { map.choose(value); keep({ language: value }); });
  const at = monthOf(query.get('at'));
  if (at != null) map.seek(at);
  const kept = data.repos.find((repo) => same(repo.repo, query.get('repo') ?? ''));
  if (kept) map.pick(kept);
}

/* Random */

async function randomPage(signal, kept) {
  show(html`<div class="page plain repo"><div class="who"><h1 data-name>…</h1></div></div>`);
  const stop = scramble($('[data-name]'), signal);
  let pick = kept;
  for (let i = 0; i < 4 && (!pick || (!kept && pick === lastPick)); i++) pick = (await api('random', signal)).repo;
  lastPick = pick;
  await new Promise((done) => { setTimeout(done, kept || reducedMotion() ? 0 : 450); });
  if (signal.aborted) return;
  history.replaceState({ ...history.state, pick }, '');
  await stop(pick);
  if (!signal.aborted) await repoPage(signal, pick, new URLSearchParams(location.search), true);
}
let lastPick = null;
let onStage = null;
const rollAgain = async () => { if (onStage && !onStage.gone) await onStage.leaveAll(); history.replaceState({ ...history.state, pick: null }, '', '/random'); route(); };

/* Compare */

const overtakeRows = (overtakes, repos, chases = []) => {
  if (repos.length < 2) return html`<p class="under">Add another repository to see who passed whom.</p>`;
  const names = shortNames(repos.map((r) => r.repo));
  const of = (name) => names[repos.findIndex((r) => r.repo === name)];
  // GitHub's dates begin on day 15675, 1 December 2012. Before it only two early repositories could have met.
  const early = repos.filter((r) => r.start < 15675);
  const undated = early.length > 1 ? early.filter((r) => r.undated).map((r) => r.repo) : [];
  const coming = chases.length > 0 && html`<h3>Coming <span>An estimate, if stars keep coming as in the last 30, 90 or 365 days</span></h3><ol class="rows passed coming">${chases.map((c) => html`<li><button type="button" data-chase="${c.passer}"><span><b>${of(c.passer)}</b> may pass ${of(c.passed)}</span><span>${between(c.from, c.to)}</span><span>${number(c.gap)} to go</span></button></li>`)}</ol>`;
  return html`${coming}${coming && overtakes.length > 0 && html`<h3>So far</h3>`}${overtakes.length
    ? html`<ol class="rows passed">${overtakes.map((o) => html`<li><button type="button" data-day="${o.day}" data-by="${o.passer}"><span><b>${of(o.passer)}</b> passed ${of(o.passed)}</span><span>${longDate(o.day)}</span><span>at ${number(o.stars)}</span></button></li>`)}</ol>`
    : html`<p class="under">Nobody here has passed another and stayed ahead for a week.</p>`}${undated.length > 0 && html`<p class="under">GitHub has no dates for the first stars of ${undated.join(', ')}, so overtakes before December 2012 are not listed.</p>`}`;
};

async function comparePage(signal, query) {
  const names = chosen(query, RIVALS);
  waiting('Reading the histories');
  show(html`<div class="page plain compare"><h1 class="opening">Compare up to five repositories.</h1>
    <div class="blocks">
      ${block('chart', 'Stars', null, soon, html`<div data-board></div>`)}
      ${block('month', 'Last 30 days', 'Is each of them growing, and when will it have its next round number?', soon, '')}
      ${block('days', 'Best day', 'What one day brought, and whether it was one big moment or steady work.', soon, '')}
      ${block('side', 'Side by side', 'The best of each row stands out. Where more isn’t better, nothing does.', soon, '')}
      ${block('years', 'Whose year was it?', 'Of all new stars that year, how many went to each.', soon, '')}
      ${block('passed', 'Overtakes', 'Who passed whom, and who is about to. A lead counts once it has lasted a week.', soon, '')}
      ${block('project', 'The projects', 'What GitHub says about them.', soon, '')}
    </div>${floor(`The more stars last month brought to the red one, the more it bleeds.${reducedMotion() ? '' : ' Its heart beats once a minute for every star it gets a day.'}`)}</div>`);
  const host = $('[data-board]');
  let desk;
  const blocks = blocksOf(query, { heat: 0.6, pulse: 60, kept: 'blocks-compare', desk: () => desk });
  /** The lit repository is red in the table and in the years, as it is on the chart. */
  const tint = (name, chart) => {
    redden(blocks, name, chart);
  };
  const fill = (chart) => {
    const { repos } = chart;
    document.title = `${shortNames(repos.map((r) => r.repo)).join(' / ') || 'Compare'} · BloodGit History`;
    if (!repos.length) return;
    const large = (name) => $(`[data-block="${name}"] .inner`);
    const most = (values) => values.indexOf(Math.max(...values));
    const tell = (name, values, say, words) => { const i = most(values); face(blocks, name, tile({ says: chart.names[i], small: say(values[i]), picture: vials(chart, values), words })); };
    face(blocks, 'chart', tile({ says: chart.names[most(repos.map((repo) => repo.total))], small: compact(Math.max(...repos.map((repo) => repo.total))), picture: vials(chart, repos.map((repo) => repo.total)), words: 'Back to the chart.' }));
    tell('month', repos.map((repo) => repo.habits.pace.now), (n) => `+${compact(n)}`, repos.length > 1 ? 'The most new stars of them.' : 'New stars.');
    tell('days', repos.map((repo) => repo.best.stars), (n) => `+${compact(n)}`, `On ${longDate(repos[most(repos.map((repo) => repo.best.stars))].best.day)}.`);
    const { won, rows } = wins(chart);
    const best = Math.max(...won);
    if (rows && won.filter((n) => n === best).length > 1) face(blocks, 'side', tile({ says: 'A tie', small: `${best} of ${rows} each`, picture: vials(chart, won), words: 'Measures of growth and work.' }));
    else if (rows) tell('side', won, (n) => `best in ${n} of ${rows}`, 'Measures of growth and work.'); else face(blocks, 'side', tile({ says: 'Alone', words: 'Add another to compare with.' }));
    tell('project', repos.map((repo) => repo.github?.commits_year ?? 0), (n) => number(n), 'The most commits in a year.');
    large('month').innerHTML = several(chart, ['growing', 'next']);
    large('days').innerHTML = several(chart, ['moment', 'rush']);
    large('project').innerHTML = several(chart, ['alive', 'made']);
    large('side').innerHTML = table(chart);
    const last = chart.overtakes.at(-1);
    const [ahead] = chart.chases;
    face(blocks, 'passed', last ? tile({ says: chart.nameOf(last.passer), small: `passed ${chart.nameOf(last.passed)}`, picture: html`<span class="mix toned" aria-hidden="true">${[last.passer, last.passed].map((name, i) => html`<i style="flex:${i ? 0.47 : 0.53};--tone:${chart.toneOf(name)}"></i>`)}</span>`, words: ahead ? `${longDate(last.day)}. Next: ${chart.nameOf(ahead.passer)} passes ${chart.nameOf(ahead.passed)}, maybe.` : `${longDate(last.day)}, ${chart.overtakes.length > 1 ? `the last of ${chart.overtakes.length}` : 'the only one'}.` }) : ahead ? tile({ says: chart.nameOf(ahead.passer), small: `may pass ${chart.nameOf(ahead.passed)}`, picture: vials(chart, repos.map((repo) => repo.total)), words: `${between(ahead.from, ahead.to)}, an estimate.` }) : tile({ says: 'Nobody', words: 'No lead here ever changed.' }));
    const passed = large('passed');
    passed.innerHTML = overtakeRows(chart.overtakes, repos, chart.chases);
    for (const button of $$('[data-chase]', passed)) button.onclick = () => { look(); chart.unpin(); if (chart.options.align === 'start') chart.set({ align: 'date' }); chart.light(button.dataset.chase); const end = Math.max(...repos.map((repo) => repo.start + repo.daily.length)); chart.fly(end - 730, end); };
    for (const list of $$('.rows', passed)) follow(list);
    for (const button of $$('[data-day]', passed)) button.onclick = () => {
      const at = +button.dataset.day;
      look();
      if (chart.options.align === 'start') chart.set({ align: 'date' });
      chart.light(button.dataset.by);
      chart.fly(at - 180, at + 180);
      chart.pin(at);
    };
    const now = Math.max(...repos.map((repo) => repo.habits.years.at(-1).year));
    const year = repos.map((repo) => repo.habits.years.find((one) => one.year === now)?.stars ?? 0);
    const whole = year.reduce((a, b) => a + b, 0) || 1;
    face(blocks, 'years', tile({ says: chart.names[most(year)], small: `${Math.round((Math.max(...year) / whole) * 100)}% of ${now}`, picture: html`<span class="mix toned" aria-hidden="true">${year.map((n, i) => n > 0 && html`<i style="flex:${n / whole};--tone:${chart.toneOf(repos[i].repo)}"></i>`)}</span>`, words: 'Of their new stars this year.' }));
    large('years').innerHTML = shares(chart);
    const list = $('.rows', large('years'));
    follow(list);
    const line = $('[data-tell]', large('years'));
    const usual = `${press} a year to see it on the chart.`;
    line.textContent = usual;
    list.onpointerover = (e) => { line.textContent = e.target.closest('[data-words]')?.dataset.words ?? usual; };
    list.onpointerleave = () => { line.textContent = usual; };
    tint(chart.options.lead, chart);
  };
  /** In the big blocks a year leads to that year on the chart, and an answer to its repository. */
  const look = () => blocks.choose('chart');
  $('.blocks').addEventListener('click', (e) => {
    const { chart } = desk ?? {};
    const button = e.target.closest('.inner [data-year], .inner [data-act]');
    if (!chart || !button) return;
    look();
    if (chart.options.align === 'start') chart.set({ align: 'date' });
    const own = button.closest('[data-of-repo]')?.dataset.ofRepo;
    if (own) chart.light(own);
    const year = +button.dataset.year;
    const full = chart.extent();
    if (year) chart.fly(Math.max(full.a, yearDay(year)), Math.min(full.b, yearDay(year + 1)));
  });
  try {
    desk = await board(host, { names, signal, tint, passes: false, dockIn: $('[data-block="chart"] .large'), view: viewOf(query), onchange: (now, chart) => { if (desk) keep({ repos: now.join(','), from: '', to: '' }); fill(chart); grow(blocks); } });
  } catch (error) {
    const rest = names.filter((n) => !same(n, error.repo ?? ''));
    if (rest.length === names.length || !rest.length) throw error;
    host.innerHTML = html`<p class="failure" role="alert">${explain(error).text} <a href="${listPath('compare', rest)}">Go on without it</a></p>`;
    for (const small of $$('.block:not([data-block="chart"])')) small.hidden = true;
  }
}

/** How the address asks for the chart to be, and what writes it back. */
function viewOf(query) {
  const view = { from: day(query.get('from')), to: day(query.get('to')), scale: query.get('scale') === 'log' ? 'log' : 'linear', mode: query.get('show') === 'daily' ? 'daily' : 'total', align: query.get('align') === 'start' ? 'start' : 'date',
    onchange: ({ align, scale, mode, from: a, to: b }) => {
      const dated = align === 'date' && a != null;
      keep({ align: align === 'start' ? align : '', scale: scale === 'log' ? scale : '', show: mode === 'daily' ? mode : '', from: dated ? isoDate(a) : '', to: dated ? isoDate(b) : '', day: '' });
    } };
  if (view.from == null || view.to == null) { delete view.from; delete view.to; }
  return view;
}

/* Race */

async function racePage(signal, query) {
  const names = chosen(query, RACERS);
  waiting('Lining them up');
  let data = { repos: [], overtakes: [] };
  if (names.length > 1) {
    try { data = await api(`compare?repos=${names.join(',')}`, signal, progress); } catch (error) {
      const rest = names.filter((n) => !same(n, error.repo ?? ''));
      if (rest.length === names.length || rest.length < 2) throw error;
      show(html`<div class="page plain"><p class="failure" role="alert">${explain(error).text} <a href="${listPath('race', rest)}">Race without it</a></p></div>`);
      return;
    }
  }
  const repos = data.repos.map(withSums);
  const shown = repos.length ? repos.map((r) => r.repo) : names;
  const race = (list) => go(listPath('race', list));
  let run;
  let line;
  const lineup = () => { line = new Lineup($('[data-lineup]'), { sets: SETS, hover: (name) => run?.look(name ? shown.indexOf(name) : null), change: async (list) => { race(list); }, tongues: () => repos.map((repo) => repo.language), extra: (list) => list.length > 1 && html`<a href="${listPath('compare', list)}">See the chart</a>` });
    line.show(shown, { labels: shortNames(shown), tone: (name) => `var(--tone-${shown.indexOf(name) + 1})` }); };
  if (repos.length < 2) {
    show(html`<div class="page plain"><h1 class="opening">A race needs two. <span>Add a repository to begin.</span></h1><div data-lineup></div></div>`);
    lineup();
    return;
  }
  sourceNote(repos[0]);
  const title = shortNames(shown).join(' / ');
  document.title = `${title} race · BloodGit History`;
  show(html`<div class="page plain"><h1 class="unseen">Race: ${title}</h1><div data-lineup></div><div data-track></div>
    ${part('passed', 'Overtakes', `${press} one to go there.`, overtakeRows(data.overtakes, repos))}</div>`);
  lineup();
  let dock;
  run = own(new Race($('[data-track]'), { repos, overtakes: data.overtakes, onlead: (name) => line.light(name), onplay: (on) => dock?.label('play', on ? 'Stop' : 'Play', on ? 'stop' : 'play') }));
  onSlip($('[data-track]'), (_, value) => { run.speed = +value; });
  for (const list of $$('.rows')) follow(list);
  for (const button of $$('[data-day]')) button.onclick = () => { run.pause(); run.seek(+button.dataset.day + 1); see($('[data-track]')); };

  const video = (box, tray) => {
    const ticket = new AbortController();
    const over = () => { if (!box.isConnected || tray.shown?.name !== 'video') ticket.abort(); };
    run.pause();
    run.waits = false;
    box.innerHTML = html`<canvas class="film" aria-hidden="true"></canvas><p class="film-bar"><i></i></p><p class="under" role="status">Filming. It takes as long as the video, about a quarter of a minute.</p>`;
    const bar = $('.film-bar i', box);
    film($('canvas', box), repos, data.overtakes, { site: location.host, signal: ticket.signal, onprogress: (part) => { over(); bar.style.width = `${part * 100}%`; } }).then(({ blob, file }) => {
      if (ticket.signal.aborted || !box.isConnected) return;
      const address = URL.createObjectURL(blob);
      own({ destroy: () => URL.revokeObjectURL(address) });
      // The last picture of the film stays above the button.
      for (const old of $$('.film-bar, .under', box)) old.remove();
      box.insertAdjacentHTML('beforeend', html`<button type="button" class="wide red" data-save>Save video, ${filmSize(blob.size)}</button>`);
      $('[data-save]', box).onclick = (e) => {
        const link = document.createElement('a');
        link.href = address;
        link.download = `${shortNames(shown).join('-').replaceAll('/', '-')}-race.${file}`;
        link.click();
        say(e.currentTarget, 'Saved');
      };
    }).catch((error) => { if (!ticket.signal.aborted) { console.error(error); box.innerHTML = html`<p class="under" role="alert">This browser could not film it.</p>`; } });
  };
  dock = own(new Dock([
    ...(reducedMotion() ? [] : [{ name: 'play', icon: 'play', label: 'Play', act: () => { see($('[data-track]')); run.toggle(); } }]),
    ...(filmKind() ? [{ name: 'video', icon: 'film', label: 'Video', title: 'A video of the race', fill: video }] : []),
  ]));
  if (run.playing) dock.label('play', 'Stop', 'stop');
}

/* States */

function waiting(text) {
  show(html`<div class="waiting" role="status"><h2>${text}</h2><div class="pulse"></div><p class="mute" data-progress></p></div>`);
  vigil = own(new Vigil($('.waiting'), true));
}
let vigil;
const progress = (words) => {
  const line = $('[data-progress]');
  if (!line) return;
  line.textContent = words;
  const [, done, all = 100] = words.replaceAll(',', '').match(/(\d+)(?:%| of (\d+))/) ?? [];
  if (done) vigil.come(done / all);
};

function explain(error) {
  const about = error.repo ? ` ${error.repo}` : '';
  return {
    not_found: { title: 'No such repository', text: `GitHub has no public repository${about} here. Check the spelling: it is owner/name.` },
    bad_name: { title: 'That is not a repository name', text: 'Type it as owner/name, for example oven-sh/bun.' },
    rate_limited: { title: 'GitHub wants a break', text: `${error.message || 'The hourly limit of requests to GitHub is used up.'} Repositories already read still work.` },
    not_here: { title: 'Not on this site', text: `This site runs without GitHub right now and does not have${about || ' this repository'}. The field suggests the ones it has as you type.` },
    bad_token: { title: 'GitHub does not accept the token', text: 'It has expired or was deleted. Repositories already read still work.' },
    busy: { title: 'A queue has formed', text: 'Too many histories are being read right now. Try again in a minute.' },
    offline: { title: 'No connection', text: 'The server did not answer. Check your connection and try again.' },
  }[error.code] ?? { title: 'The history did not load', text: 'Something went wrong while reading it. Try again.' };
}

function problem(error) {
  const { title, text } = explain(error);
  document.title = `${title} · BloodGit History`;
  const again = !['not_found', 'bad_name', 'not_here'].includes(error.code);
  show(html`<div class="page plain problem"><h1>${title}</h1><p class="under">${text}</p>${askForm('Show history', '', { value: error.repo ?? '' })}<p class="links"><a href="/top">Top repositories</a><a href="/random">A random one</a>${again && html`<button type="button" class="quiet" data-again>Try again</button>`}</p></div>`);
  own(new Vigil($('.problem'), false));
  onAsk(app, (repo) => go(`/${repo}`));
  const button = $('[data-again]');
  if (button) button.onclick = () => route();
  document.dispatchEvent(new CustomEvent('problem', { detail: error }));
}

/* Navigation */

const TITLES = { '/': 'BloodGit History: the star history of any GitHub repository', '/top': 'Top repositories · BloodGit History', '/random': 'Random repository · BloodGit History', '/compare': 'Compare · BloodGit History', '/race': 'Race · BloodGit History', '/map': 'Map · BloodGit History' };

let address = ''; // the page on the screen, to tell a move from a jump inside it

async function route() {
  address = location.pathname + location.search;
  const { pick, y = 0 } = history.state ?? {};
  visit?.abort();
  visit = new AbortController();
  const { signal } = visit;
  for (const thing of live.splice(0)) thing.destroy();
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(location.search);
  document.title = TITLES[path] ?? 'BloodGit History';
  for (const link of document.querySelectorAll('nav a')) if (link.pathname === path) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  try {
    if (path === '/') await home(signal, query);
    else if (path === '/top') await topPage(signal, query);
    else if (path === '/map') await mapPage(signal, query);
    else if (path === '/random') await randomPage(signal, pick);
    else if (path === '/compare') await comparePage(signal, query);
    else if (path === '/race') await racePage(signal, query);
    else {
      const repo = path.split('/').length === 3 ? parseRepo(decodeURI(path.slice(1))) : null;
      if (!repo) throw new ApiError('bad_name', '');
      await repoPage(signal, repo, query);
    }
    if (y && !signal.aborted) scrollTo(0, y);
  } catch (error) {
    if (error.name === 'AbortError' || signal.aborted) return;
    if (!(error instanceof ApiError)) console.error(error);
    problem(error);
  }
}

/* The browser would restore the scroll before the page has its content, so each history entry keeps its own. */
history.scrollRestoration = 'manual';
let resting;
addEventListener('scroll', () => {
  clearTimeout(resting);
  resting = setTimeout(() => history.replaceState({ ...history.state, y: Math.round(scrollY) }, ''), 200);
}, { passive: true });

function go(to) {
  clearTimeout(resting);
  history.replaceState({ ...history.state, y: Math.round(scrollY) }, '');
  history.pushState(null, '', to);
  const change = () => { route(); scrollTo(0, 0); app.focus({ preventScroll: true }); };
  if (!document.startViewTransition || reducedMotion()) { change(); return; }
  const turn = document.startViewTransition(change);
  for (const end of [turn.ready, turn.finished]) end.catch(() => {}); // a quick reader opens the next page before this one has faded in
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href]');
  if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (link.origin !== location.origin || link.target || link.pathname.startsWith('/-/')) return;
  e.preventDefault();
  if (link.classList.contains('skip')) { app.focus(); return; }
  if (link.href !== location.href) go(link.href);
  else if (link.pathname === '/random') $('[data-roll]')?.click();
});
/* Somebody made it worth trying again, by adding a token where the site has no server. */
document.addEventListener('again', () => { if ($('.problem, .failure, h1.name')) route(); });
addEventListener('popstate', () => {
  clearTimeout(resting);
  if (address !== location.pathname + location.search) route();
});

const themeButton = document.getElementById('theme');
const nameTheme = () => { 
  const other = document.documentElement.dataset.theme === 'dark' ? 'Light' : 'Dark';
  themeButton.setAttribute('aria-label', `${other} theme`);
  themeButton.title = `${other} theme`;
};
themeButton.onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('theme', next); } catch { /* storage may be off */ }
  nameTheme();
  document.dispatchEvent(new Event('themechange'));
};
nameTheme();

const finder = new Finder(go);
const finding = document.getElementById('find');
finding.onclick = () => finder.open();
if (/Mac|iPhone|iPad/.test(navigator.platform)) $('kbd', finding).textContent = '⌘K';
route();
