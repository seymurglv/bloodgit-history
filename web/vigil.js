// The vessels behind a page that has nothing to show yet, or never will. While a repository is read they grow as far as the
// reading has come. Where nothing was found they are dry, and no heart beats in them.
import { reducedMotion } from './util.js';
import { Veins } from './veins.js';
import { rgb } from './wet.js';

const DRY = 0.16; // how much of the color is left in a dry vessel
const REACH = 1500; // pixels from the heart to the last twig

export class Vigil {
  /** Behind `host`, from a heart below the words. `alive` is whether blood runs in them. */
  constructor(host, alive) {
    Object.assign(this, { host, alive, share: alive ? 0.12 : 1 });
    host.classList.add('vigil');
    // Most pages are there before anybody waits.
    this.timer = setTimeout(() => Veins.behind(host).then((veins) => {
      if (!veins) return;
      if (this.gone) { veins.destroy(); return; }
      this.veins = veins;
      this.fit = () => {
        const box = host.getBoundingClientRect();
        // They begin below what is written.
        const from = Math.max(...[...host.children].filter((el) => el !== veins.canvas).map((el) => el.getBoundingClientRect().bottom)) + 14;
        const top = from - box.top;
        const [width, height] = [document.documentElement.clientWidth, Math.max(260, Math.min(innerHeight - from, 760))];
        const at = (x, y) => [x * width - box.left, top + y * height];
        veins.grow({ left: -Math.round(box.left), top, width, height, heart: at(0.36, 0.16), ends: [[...at(0.93, 0.12), 40], [...at(0.7, 0.85), 40], [...at(0.05, 0.6), 30], [...at(0.3, 0.9), 30]], many: Math.round((width * height) / 3000), seed: 11 });
        this.wake();
      };
      this.fit();
      if (reducedMotion() || !alive) veins.grown = veins.full = REACH * 2;
      addEventListener('resize', this.fit);
      document.addEventListener('themechange', this.fit);
      this.wake();
    }).catch((error) => console.warn(error)), alive ? 350 : 0);
  }

  /** How far the reading has come, 0..1. */
  come(share) { this.share = Math.max(this.share, share); this.wake(); }

  wake() { if (!this.frame && !this.gone && this.veins) { this.last = 0; this.frame = requestAnimationFrame((time) => this.tick(time)); } }
  tick(time) {
    this.frame = 0;
    if (this.gone) return;
    const { veins, alive } = this;
    const dt = Math.min(0.05, this.last ? (time - this.last) / 1000 : 0.016);
    this.last = time;
    const css = getComputedStyle(this.host);
    const [vein, red, ground, axis] = ['--vein', '--red', '--bg', '--axis'].map((name) => rgb(css.getPropertyValue(name).trim()));
    const moves = !reducedMotion() && alive;
    if (moves) {
      veins.full = REACH * this.share;
      this.due = (this.due ?? 0.2) - dt;
      if (this.due <= 0) { this.due = 0.9; veins.beat(); }
      veins.step(dt);
    }
    veins.draw(alive ? vein : axis.map((v, i) => ground[i] + (v * (1 - DRY) + vein[i] * DRY - ground[i]) * 0.5), red);
    if (moves) this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  destroy() {
    this.gone = true;
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    removeEventListener('resize', this.fit);
    document.removeEventListener('themechange', this.fit);
    this.veins?.destroy();
  }
}
