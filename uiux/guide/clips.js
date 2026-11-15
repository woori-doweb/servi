// UI/UX 팁 — slide clips: the matching slide of the motion decks plays inside its card, without pressing anything.
// One slide per clip, rendered in a shadow root with the deck styles; its entrance animation replays while the
// clip is on screen and stops when it leaves; the slide's endless loops are held whenever the clip is not playing on
// screen. Reduced motion: the finished slide, no animation.
import { W, DECKS, plan, splitWords, prepCounter, entrance } from '../hero.js';
import { watchLoops } from './loops.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const decks = {};
const loadDeck = name => (decks[name] ||= DECKS[name]().then(m => m.default));
const clips = new Set();

class Clip {
  constructor(fig) {
    this.fig = fig;
    [this.deck, this.n] = fig.dataset.clip.split(':');
    this.n = Number(this.n);
    this.host = fig.querySelector('.clip-host');
    this.btn = fig.querySelector('[data-clip-toggle]');
    this.playing = !reduced.matches;
    this.visible = false;
    this.tl = null;
    this.timer = null;
    this.btn.addEventListener('click', () => this.set(!this.playing));
  }

  async mount() {
    const data = await loadDeck(this.deck);
    const slide = data.slides[this.n];
    const gsap = window.gsap;
    this.static = !gsap || reduced.matches;
    const sh = this.host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<link rel="stylesheet" href="/uiux/decks/deck.css"><link rel="stylesheet" href="/uiux/decks/${this.deck}.css">`
      + `<div class="world${this.static ? ' static' : ''}">${slide.html}</div>`;
    await Promise.all([...sh.querySelectorAll('link')].map(l => (l.sheet ? null : new Promise(r => { l.onload = r; l.onerror = r; }))));
    try { await document.fonts.ready; } catch (e) { /* optional */ }
    this.world = sh.querySelector('.world');
    this.world.classList.add('held');
    watchLoops(sh);
    this.slide = sh.querySelector('.slide');
    this.slide.classList.add('on');
    const fit = () => { this.world.style.transform = `scale(${this.host.clientWidth / W})`; };
    new ResizeObserver(fit).observe(this.host);
    fit();
    this.fig.querySelector('[data-clip-label]').textContent = slide.label;
    if (!this.static) {
      const p = plan(this.slide);
      p.units.forEach(u => {
        if (u.kind === 'title') u.words = splitWords(u.el);
        if (u.kind === 'count') u.counter = prepCounter(u.el);
      });
      const part = slide.kind === 'part' || /^PART\s*\d/.test(slide.label);
      this.tl = entrance(gsap, p, part);
      this.tl.eventCallback('onComplete', () => this.later(3800));
    }
    this.btn.hidden = this.static;
    this.sync();
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }, { threshold: 0.5 }).observe(this.host);
  }

  later(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.kick(true), ms); }

  kick(replay = false) {
    const live = this.playing && this.visible && !document.hidden;
    this.world?.classList.toggle('held', !live);
    if (!this.tl) return;
    if (live) {
      if (replay || this.tl.progress() === 1 || this.tl.progress() === 0) this.tl.play(0);
      else this.tl.resume();
    } else {
      clearTimeout(this.timer);
      this.tl.pause();
    }
  }

  set(on) {
    this.playing = on;
    if (!on && this.tl) this.tl.progress(1).pause(); // stopping shows the finished slide, not a half-built one
    this.sync();
    this.kick(on);
  }

  sync() {
    this.btn.setAttribute('aria-pressed', String(this.playing));
    this.btn.querySelector('[data-label]').textContent = this.playing ? '모션 멈춤' : '모션 재생';
  }
}

export function initClips(figs) {
  const near = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    near.unobserve(e.target);
    const c = new Clip(e.target);
    clips.add(c);
    c.mount().catch(() => e.target.classList.add('failed'));
  }), { rootMargin: '500px 0px' });
  figs.forEach(f => near.observe(f));
  document.addEventListener('visibilitychange', () => clips.forEach(c => c.kick()));
}
