// The time machine: the ranking as it stood on any day, and the way from one day to the next.
import { html, number, monthYear, longDate, isoDate, slide } from './util.js';

const PLAY_SECONDS = 28;

/** One place in a ranking. The same row serves the time machine and the plain lists. */
export const placeRow = ({ repo, description, language }, { rank, value, share, note }) => {
  const [owner, short] = repo.split('/');
  return html`<span class="place">${rank}</span><a href="/${repo}"><b>${short}</b><span>${description || owner}</span></a><span class="tongue">${language}</span><span class="wet-bar" aria-hidden="true"><i style="width:${(share * 100).toFixed(2)}%"></i></span><span class="gain">${number(value)}</span>${note != null && html`<span class="tongue">${note}</span>`}`;
};

export class Eras {
  /** `data` is the server's answer: month ends and totals. `parts`: figure, note, range, onplay, onmove, onorder([{ repo, value }]). */
  constructor(data, most, parts) {
    Object.assign(this, parts);
    this.data = data;
    this.most = Math.min(most, data.repos.length);
    this.last = data.days.length - 1;
    this.at = this.last;
    this.range.min = 0;
    this.range.max = this.last;
    this.range.step = 'any';
    this.range.oninput = () => { const to = +this.range.value; this.stop(); this.move(to); };
    this.range.onchange = () => this.rest();
    this.range.onkeydown = (e) => { const way = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -12, PageUp: 12 }[e.key]; if (!way) return; e.preventDefault(); this.stop(); this.move(Math.round(this.at) + way); };
    this.move(this.at);
  }

  get day() { const i = Math.floor(this.at); const { days } = this.data; return days[i] + ((days[i + 1] ?? days[i]) - days[i]) * (this.at - i); }

  /** Goes to the month of a date. */
  seek(day) { const i = this.data.days.findIndex((d) => d >= day); this.move(i < 0 ? this.last : i); }

  starsOf(repo) {
    const at = this.at - repo.from;
    if (at < 0) return 0;
    const i = Math.floor(at);
    return repo.stars[i] + ((repo.stars[i + 1] ?? repo.stars[i]) - repo.stars[i]) * (at - i);
  }

  move(at) {
    this.at = Math.max(0, Math.min(this.last, at));
    const order = this.data.repos.map((repo) => ({ repo, stars: this.starsOf(repo) })).filter((row) => row.stars >= 1).sort((a, b) => b.stars - a.stars).slice(0, this.most);
    this.onorder(order.map(({ repo, stars }) => ({ repo: repo.repo, value: Math.round(stars) })));
    const day = Math.round(this.day);
    this.now = this.at >= this.last;
    slide(this.figure, this.now ? 'Today' : monthYear(day), false);
    const [first] = order;
    this.note.textContent = first ? `${first.repo.repo} leads with ${number(first.stars)} stars` : '';
    this.range.value = this.at;
    this.range.style.setProperty('--done', `${(this.at / this.last) * 100}%`);
    this.range.setAttribute('aria-valuetext', `${longDate(day)}: ${this.note.textContent}`);
    this.onmove?.(this.now ? null : isoDate(day).slice(0, 7));
  }

  play() {
    if (this.at >= this.last) this.move(0);
    let before = 0;
    const step = (now) => {
      const seconds = before ? Math.min(0.05, (now - before) / 1000) : 0;
      before = now;
      this.move(this.at + (seconds * this.last) / PLAY_SECONDS);
      if (this.at >= this.last) this.stop(); else this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
    this.onplay(true);
  }
  stop() { if (!this.frame) return; cancelAnimationFrame(this.frame); this.frame = 0; this.onplay(false); this.rest(); }
  /** Between two month ends the totals are a guess, so it comes to rest on one. */
  rest() { this.move(Math.round(this.at)); }
  toggle() { if (this.frame) this.stop(); else this.play(); }
  destroy() { cancelAnimationFrame(this.frame); }
}
