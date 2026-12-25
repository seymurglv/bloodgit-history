// The visitor's own GitHub token: its place on the site, and the word that it is needed or used up. It stays in
// this browser's storage, and `worker.js` sends it to GitHub and nowhere else.
import { html, number } from './util.js';

const NAME = 'github-token';
const NEW = 'https://github.com/settings/tokens/new?description=bloodgit-history';
const SHAPE = /^(gh[a-z]_[\w.-]{20,4000}|github_pat_\w{20,4000}|[\da-f]{40})$/;
const ICON = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.8" cy="13.2" r="3.7"/><path d="M9.5 10.5L16.5 3.5M13.2 6.8l2.6 2.6"/></svg>';
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** Asks GitHub about a token. This question is free: it doesn't count against the limit. */
async function check(token) {
  let response;
  try { response = await fetch('https://api.github.com/rate_limit', { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'omit', referrerPolicy: 'no-referrer' }); } catch { return { state: 'silent' }; }
  if (response.status === 401) return { state: 'refused' };
  if (!response.ok) return { state: 'silent' };
  const { limit, remaining, reset } = (await response.json()).resources.core;
  return { state: 'good', limit, remaining, reset: clock.format(reset * 1000), scopes: response.headers.get('x-oauth-scopes')?.trim() ?? '' };
}

export class Key {
  /** `change` hears every new token, and an empty one when it is removed. */
  constructor(change) {
    this.change = change;
    this.token = '';
    try { this.token = localStorage.getItem(NAME) ?? ''; } catch { /* storage may be off */ }
    this.quiet = new Set(); // what the visitor doesn't want to hear again

    this.button = document.createElement('button');
    Object.assign(this.button, { type: 'button', className: 'icon key', innerHTML: ICON });
    this.button.onclick = () => this.open();
    document.getElementById('theme').before(this.button);

    this.notice = document.createElement('div');
    this.notice.className = 'notice';
    this.notice.setAttribute('role', 'status');
    document.body.append(this.notice);

    this.host = document.createElement('dialog');
    this.host.className = 'keeper';
    this.host.setAttribute('aria-labelledby', 'key-title');
    document.body.append(this.host);
    this.host.addEventListener('click', (e) => { if (e.target === this.host || e.target.closest('[data-close]')) this.host.close(); });
    this.mark();

    // A page that says what went wrong gets the way out beside it.
    document.addEventListener('problem', ({ detail }) => {
      if (!['bad_token', 'rate_limited'].includes(detail.code)) return;
      this.hush();
      const way = document.createElement('button');
      Object.assign(way, { type: 'button', className: 'wide', textContent: this.token ? 'Change the token' : 'Add your GitHub token' });
      way.onclick = () => this.open();
      document.querySelector('.problem .links')?.prepend(way);
    });
    addEventListener('storage', (e) => { if (e.key === NAME) this.take(e.newValue ?? '', false); }); // another tab
  }

  mark(bad = false) {
    this.bad = bad;
    this.button.classList.toggle('bad', bad);
    this.button.classList.toggle('kept', this.token !== '' && !bad);
    const words = bad ? 'GitHub token: needs a new one' : this.token ? 'GitHub token: yours is in use' : 'GitHub token: add yours';
    this.button.setAttribute('aria-label', words);
    this.button.title = words;
  }

  take(token, keep = true) {
    this.token = token;
    if (keep) try { if (token) localStorage.setItem(NAME, token); else localStorage.removeItem(NAME); } catch { /* then it lasts as long as this page */ }
    this.quiet.clear();
    this.hush();
    this.mark();
    this.change(token);
  }

  /** Hears why a repository could not be read, and speaks up when a token is the way out. */
  trouble({ error }) {
    if (error === 'bad_token') this.mark(true);
    if (document.querySelector('.problem') || this.host.open || this.quiet.has(error)) return;
    if (error === 'bad_token') this.say(error, 'GitHub no longer accepts your token. It has expired or was deleted.', 'Renew it');
    else if (error === 'rate_limited' && !this.token) this.say(error, 'GitHub answers only 60 questions an hour without a token, and they are used up.', 'Add yours');
  }

  say(why, words, act) {
    this.notice.innerHTML = html`<p>${words}</p><button type="button" class="wide red">${act}</button><button type="button" class="quiet">Not now</button>`;
    const [go, no] = this.notice.querySelectorAll('button');
    go.onclick = () => this.open();
    no.onclick = () => { this.quiet.add(why); this.hush(); };
  }

  hush() { this.notice.replaceChildren(); }

  open() {
    this.hush();
    if (this.token && !this.bad) this.showKept(); else this.showEmpty();
    this.host.showModal();
  }

  showEmpty(words = this.bad ? 'GitHub no longer accepts the token that was here. It has expired or was deleted.' : '') {
    this.host.innerHTML = html`<div class="stack"><div class="split close"><h2 class="lesser" id="key-title">Your GitHub token</h2><button type="button" class="quiet" data-close>Close</button></div>
      <p class="mute">This site has no server. Your browser asks GitHub, which answers 60 questions an hour, enough for about five repositories. With a token it answers 5,000, and tells about releases and activity too.</p>
      <ol class="steps"><li><p><a href="${NEW}" target="_blank" rel="noopener noreferrer">Create a token on GitHub</a>. Tick none of the boxes: this site reads only what is public. When its time is up, you will be told here.</p></li>
        <li><form novalidate><label for="key-field">Paste it here</label><div class="ask"><div class="field"><input id="key-field" type="password" placeholder="ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></div><button class="wide red">Save</button></div><p class="oops" role="alert">${words}</p></form></li></ol>
      <p class="small mute">It is kept in this browser and sent only to api.github.com. You can remove it here at any time.</p></div>`;
    const form = this.host.querySelector('form');
    const [input, button, oops] = [form.querySelector('input'), form.querySelector('button'), form.querySelector('.oops')];
    const complain = (text) => { oops.textContent = text; input.setAttribute('aria-invalid', 'true'); input.focus(); };
    input.oninput = () => { oops.textContent = ''; input.removeAttribute('aria-invalid'); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (button.getAttribute('aria-disabled') === 'true') return;
      const token = input.value.trim();
      if (!SHAPE.test(token)) { complain(token ? 'This does not look like a GitHub token. It starts with ghp_ or github_pat_.' : 'Paste the token first.'); return; }
      button.setAttribute('aria-disabled', 'true');
      const found = await check(token);
      button.removeAttribute('aria-disabled');
      if (found.state === 'refused') { complain('GitHub does not accept this token. Copy it once more, or create another.'); return; }
      if (found.state === 'silent') { complain('GitHub did not answer. Check your connection and try again.'); return; }
      this.take(token);
      this.showKept(found);
    };
  }

  async showKept(found) {
    this.host.innerHTML = html`<div class="stack"><div class="split close"><h2 class="lesser" id="key-title">Your GitHub token</h2><button type="button" class="quiet" data-close>Close</button></div>
      <p>It is in use, and ends in <code>${this.token.slice(-4)}</code>. You don’t need to enter it again.</p>
      <p class="mute" data-left role="status">Asking GitHub how much of this hour is left</p>
      <p class="small mute">It is kept in this browser and sent only to api.github.com. To end it everywhere, <a href="https://github.com/settings/tokens" target="_blank" rel="noopener noreferrer">delete it on GitHub</a>.</p>
      <div class="acts"><button type="button" class="wide" data-new>Replace it</button><button type="button" class="wide" data-gone>Remove it from this browser</button></div></div>`;
    this.host.querySelector('[data-new]').onclick = () => { this.showEmpty(''); this.host.querySelector('input').focus(); };
    this.host.querySelector('[data-gone]').onclick = () => { this.take(''); this.showEmpty(''); };
    const now = found ?? await check(this.token);
    const left = this.host.querySelector('[data-left]');
    if (now.state === 'refused') { this.mark(true); this.showEmpty(); return; }
    if (!left) return;
    if (now.state === 'silent') { left.textContent = 'GitHub did not say how much of this hour is left.'; return; }
    left.textContent = `GitHub will answer ${number(now.remaining)} more questions until ${now.reset}, of ${number(now.limit)} an hour.`;
    if (now.scopes) left.insertAdjacentHTML('afterend', html`<p class="failure">This token may do more than read what is public (${now.scopes}). It works, but one without any boxes ticked is safer here.</p>`);
  }
}
