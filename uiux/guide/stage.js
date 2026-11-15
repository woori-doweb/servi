// UI/UX 팁 — demo stage: renders one catalog item's real markup in a shadow root and plays its auto demo.
// The auto demo moves a drawn cursor and replays steps (tap, hover, type, scroll, …) on the live markup, in a loop,
// only while the stage is on screen and nobody is using it. Real pointer/keyboard input takes over at once.
// The auto demo never moves the page's focus or scroll position.
// A stage is live while it is on screen in a visible tab and either its auto demo runs or the user took it over
// (not under reduced motion); endless animations and timed loops in the demo run only while it is live.
import { watchLoops } from './loops.js';

const CSS_HREF = '/uiux/guide/demos.css';
const CURSOR_SVG = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 1.5l12 7.2-5.3 1.2-2.6 5.1z" fill="#17171b" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// While a stage runs its auto demo, focus() and scrollIntoView() called by component code stay inside the stage.
const nativeFocus = HTMLElement.prototype.focus;
const nativeIntoView = Element.prototype.scrollIntoView;
const autoHost = el => { const r = el.getRootNode(); return r instanceof ShadowRoot && r.host.dataset.auto === '1' ? r.host : null; };
HTMLElement.prototype.focus = function focus(opts) {
  if (autoHost(this)) { this.classList.add('uim-focus'); return; }
  return nativeFocus.call(this, opts);
};
Element.prototype.scrollIntoView = function scrollIntoView(opts) {
  if (autoHost(this) || this.closest?.('.stage')) { scrollInside(this); return; }
  return nativeIntoView.call(this, opts);
};

// scroll the stage's own scroll boxes so `el` is visible; never the page
function scrollInside(el, smooth = !reduced.matches) {
  const stage = el.closest('.stage');
  if (!stage) return;
  for (let box = el.parentElement; box; box = box.parentElement) {
    const cs = getComputedStyle(box);
    const scrolls = /(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth);
    if (scrolls) {
      const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
      let top = box.scrollTop, left = box.scrollLeft;
      if (r.top < b.top + 8) top += r.top - b.top - 8;
      else if (r.bottom > b.bottom - 8) top += Math.min(r.bottom - b.bottom + 8, r.top - b.top - 8);
      if (r.left < b.left + 8) left += r.left - b.left - 8;
      else if (r.right > b.right - 8) left += Math.min(r.right - b.right + 8, r.left - b.left - 8);
      if (top !== box.scrollTop || left !== box.scrollLeft) box.scrollTo({ top, left, behavior: smooth ? 'smooth' : 'auto' });
    }
    if (box === stage) break;
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class Stage {
  constructor(host, demo, behavior, { onState } = {}) {
    this.host = host;
    this.demo = demo;
    this.behavior = behavior;
    this.onState = onState || (() => {});
    this.playing = !reduced.matches;  // user intent (reduced motion: start paused)
    this.taken = false;                // the user touched the demo: stop until asked again
    this.visible = false;
    this.hold = false;                 // pointer over / focus inside
    this.token = 0;
    this.loop = null;
    this.shadow = host.attachShadow({ mode: 'open' });
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = CSS_HREF;
    this.shadow.appendChild(link);
    this.ready = link.sheet ? Promise.resolve() : new Promise(r => { link.onload = r; link.onerror = r; });
    this.driving = false;              // the stage itself is dispatching (el.click() fires trusted input/change)
    watchLoops(this.shadow);
    this.render();
    this.wire();
    this.onState(this);
  }

  render() {
    this.ctl?.abort();
    this.ctl = new AbortController();
    const stage = document.createElement('div');
    stage.className = 'stage';
    stage.innerHTML = this.demo.h;
    stage.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented) return;
      e.preventDefault();
      const href = a.getAttribute('href');
      if (href.length > 1 && href.startsWith('#')) {
        const t = stage.querySelector(href);
        if (t) scrollInside(t);
      }
    });
    stage.addEventListener('submit', e => e.preventDefault());
    if (this.stage) this.stage.replaceWith(stage); else this.shadow.appendChild(stage);
    this.stage = stage;
    this.cursor = null;
    const ctx = { signal: this.ctl.signal, reduced: reduced.matches, live: () => this.live, auto: () => this.auto };
    try { this.behavior?.(stage, ctx); } catch (e) { /* a broken demo must not break the page */ }
    this.syncLive();
  }

  wire() {
    const h = this.host;
    const takeover = e => {
      if (!e.isTrusted || this.taken || this.driving) return;
      if (e.type === 'keydown' && ['Tab', 'Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) return;
      this.taken = true;
      this.stop(true);
      this.syncLive();
      this.onState(this);
    };
    // a tap, typing or dragging takes over; scrolling the page past a demo (wheel, touch) does not
    ['click', 'input', 'keydown', 'dragstart'].forEach(t => h.addEventListener(t, takeover, { capture: true, passive: true }));
    h.addEventListener('pointerenter', () => { this.hold = true; });
    h.addEventListener('pointerleave', () => { this.hold = false; });
    h.addEventListener('focusin', () => { this.hold = true; });
    h.addEventListener('focusout', () => { this.hold = h.matches(':hover'); });
    this.io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.syncLive(); this.kick(); }, { threshold: 0.4 });
    this.io.observe(h);
    document.addEventListener('visibilitychange', () => this.syncLive());
  }

  get running() { return this.playing && !this.taken; }
  // the auto demo is (or would be) playing right now
  get auto() { return this.running && this.visible && !document.hidden; }
  get live() { return this.visible && !document.hidden && (this.running || (this.taken && !reduced.matches)); }
  syncLive() { this.host.dataset.live = this.live ? '1' : '0'; }

  setPlaying(on) {
    this.playing = on;
    if (on && this.taken) { this.taken = false; this.render(); }
    if (!on) this.stop(false);
    this.syncLive();
    this.kick();
    this.onState(this);
  }

  kick() {
    if (this.running && this.visible && !this.loop) this.loop = this.run().finally(() => { this.loop = null; });
  }

  stop(keepState) {
    this.token += 1;
    this.host.dataset.auto = '0';
    this.clearMarks();
    this.cursor?.classList.remove('on');
    if (!keepState) this.render();
  }

  async run() {
    await this.ready;
    const my = ++this.token;
    const alive = () => my === this.token && this.running && this.visible;
    let first = true;
    while (alive()) {
      if (!first) { this.render(); await this.wait(250, my); }
      first = false;
      this.host.dataset.auto = '1';
      for (const step of this.demo.s) {
        while (alive() && (this.hold || document.hidden)) await sleep(200);
        if (!alive()) break;
        try { await this.step(step, my); } catch (e) { /* skip a step whose target is missing */ }
      }
      this.host.dataset.auto = '0';
      this.clearSim();
      this.cursor?.classList.remove('on');
      if (alive()) await this.wait(700, my);
    }
    if (my === this.token) this.host.dataset.auto = '0';
  }

  async wait(ms, my) {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (my !== this.token) return;
      await sleep(Math.min(120, end - performance.now()));
    }
  }

  q(sel) { return sel ? this.stage.querySelector(sel) : null; }

  pos(el, fx, fy) {
    const s = this.stage.getBoundingClientRect(), r = el.getBoundingClientRect();
    const dx = fx == null ? Math.min(r.width / 2, 60) : r.width * fx, dy = r.height * (fy ?? 0.5);
    return { x: r.left - s.left + this.stage.scrollLeft + dx, y: r.top - s.top + this.stage.scrollTop + dy, cx: r.left + dx, cy: r.top + dy };
  }

  async moveTo(el, my, fx, fy) {
    if (!this.cursor || !this.cursor.isConnected) {
      this.cursor = document.createElement('div');
      this.cursor.className = 'uim-cursor';
      this.cursor.innerHTML = CURSOR_SVG;
      this.stage.appendChild(this.cursor);
      const s = this.stage;
      this.cursor.style.transform = `translate(${s.clientWidth * 0.75 + s.scrollLeft}px, ${s.clientHeight * 0.85 + s.scrollTop}px)`;
      await sleep(30);
    }
    scrollInside(el);
    await this.wait(el.closest('.stage') ? 120 : 0, my);
    const p = this.pos(el, fx, fy);
    this.cursor.classList.add('on');
    this.cursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
    await this.wait(480, my);
    return p;
  }

  chain(el, cls, on) { for (let n = el; n && n !== this.stage; n = n.parentElement) n.classList.toggle(cls, on); }
  clearSim() { this.stage.querySelectorAll('.uim-hover, .uim-active, .uim-focus').forEach(n => n.classList.remove('uim-hover', 'uim-active', 'uim-focus')); }
  clearMarks() { this.stage?.querySelectorAll('.uim-mark').forEach(m => m.remove()); }

  // a checkbox/radio click() fires trusted input/change events; they are the demo's, not the user's
  click(el) {
    this.driving = true;
    try { el.click(); } finally { this.driving = false; }
  }

  fire(el, type, p, Ctor = MouseEvent, extra = {}) {
    el.dispatchEvent(new Ctor(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, clientX: p?.cx, clientY: p?.cy, ...extra }));
  }

  async step([kind, a, b, c], my) {
    const el = kind === 'wait' || kind === 'blur' ? null : this.q(a);
    switch (kind) {
      case 'wait': return this.wait(a, my);
      case 'tap': {
        const p = await this.moveTo(el, my);
        if (my !== this.token) return; // the user took over on the way: never act for them
        this.cursor.classList.add('down'); this.chain(el, 'uim-active', true);
        ['pointerdown', 'mousedown'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        await this.wait(140, my);
        this.cursor.classList.remove('down'); this.chain(el, 'uim-active', false);
        if (my !== this.token) return;
        ['pointerup', 'mouseup'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        this.click(el);
        return this.wait(80, my);
      }
      case 'hover': {
        const p = await this.moveTo(el, my);
        if (my !== this.token) return;
        this.chain(el, 'uim-hover', true);
        ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'mousemove'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        await this.wait(b || 900, my);
        this.chain(el, 'uim-hover', false);
        ['pointerout', 'pointerleave', 'mouseout', 'mouseleave'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        return;
      }
      case 'press': {
        const p = await this.moveTo(el, my);
        if (my !== this.token) return;
        this.cursor.classList.add('down'); this.chain(el, 'uim-active', true); this.chain(el, 'uim-hover', true);
        ['pointerdown', 'mousedown'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        await this.wait(b || 600, my);
        this.cursor.classList.remove('down'); this.chain(el, 'uim-active', false); this.chain(el, 'uim-hover', false);
        if (my !== this.token) return;
        ['pointerup', 'mouseup'].forEach(t => this.fire(el, t, p, t.startsWith('pointer') ? PointerEvent : MouseEvent));
        this.click(el);
        return;
      }
      case 'focus': this.clearFocus(); el.classList.add('uim-focus'); this.fire(el, 'focus', null, FocusEvent); this.fire(el, 'focusin', null, FocusEvent); return this.wait(120, my);
      case 'blur': this.clearFocus(); return;
      case 'type': {
        await this.moveTo(el, my);
        if (my !== this.token) return;
        this.clearFocus(); el.classList.add('uim-focus');
        for (const ch of String(b)) {
          if (my !== this.token) return;
          el.value += ch;
          el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: ch, inputType: 'insertText' }));
          await this.wait(110, my);
        }
        if (my === this.token) el.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      case 'clear': el.value = ''; el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward' })); return;
      case 'key': {
        el.classList.add('uim-focus');
        for (const t of ['keydown', 'keyup']) el.dispatchEvent(new KeyboardEvent(t, { key: b, code: b, bubbles: true, cancelable: true, composed: true }));
        return this.wait(100, my);
      }
      case 'set': {
        await this.moveTo(el, my, el.type === 'range' ? (Number(b) - (el.min || 0)) / ((el.max || 100) - (el.min || 0)) : undefined);
        if (my !== this.token) return;
        el.value = b;
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return this.wait(150, my);
      }
      case 'scroll': {
        const box = el || this.stage;
        box.scrollBy({ top: Number(b), behavior: reduced.matches ? 'auto' : 'smooth' });
        return this.wait(450, my);
      }
      case 'drag': {
        const to = this.q(b);
        const dt = new DataTransfer();
        const p = await this.moveTo(el, my);
        if (my !== this.token) return;
        this.cursor.classList.add('down');
        this.fire(el, 'dragstart', p, DragEvent, { dataTransfer: dt });
        const p2 = await this.moveTo(to, my);
        if (my !== this.token) { this.fire(el, 'dragend', p2, DragEvent, { dataTransfer: dt }); this.cursor.classList.remove('down'); return; }
        for (const t of ['dragenter', 'dragover', 'drop']) this.fire(to, t, p2, DragEvent, { dataTransfer: dt, bubbles: true });
        this.fire(el, 'dragend', p2, DragEvent, { dataTransfer: dt });
        this.cursor.classList.remove('down');
        return;
      }
      case 'move': {
        const p = await this.moveTo(el, my, b ?? 0.5, c ?? 0.5);
        const r = el.getBoundingClientRect();
        // a short wander so pointer-following effects have something to follow
        for (let k = 0; k <= 8 && my === this.token; k++) {
          const fx = (b ?? 0.5) + Math.sin(k / 8 * Math.PI * 2) * 0.18, fy = (c ?? 0.5) + Math.cos(k / 8 * Math.PI * 2) * 0.18;
          const q = { cx: r.left + r.width * fx, cy: r.top + r.height * fy };
          const s = this.stage.getBoundingClientRect();
          this.cursor.style.transform = `translate(${q.cx - s.left + this.stage.scrollLeft}px, ${q.cy - s.top + this.stage.scrollTop}px)`;
          this.fire(el, 'pointermove', q, PointerEvent); this.fire(el, 'mousemove', q);
          await this.wait(110, my);
        }
        return p;
      }
      case 'fire': { const p = this.pos(el); this.fire(el, b, p); return this.wait(100, my); }
      case 'mark': {
        scrollInside(el);
        await this.wait(250, my);
        if (my !== this.token) return;
        const s = this.stage.getBoundingClientRect(), r = el.getBoundingClientRect();
        const m = document.createElement('div');
        m.className = 'uim-mark';
        if (r.top - s.top < 26) m.classList.add('below');
        const label = document.createElement('b'); label.textContent = b; m.appendChild(label);
        m.style.left = `${r.left - s.left + this.stage.scrollLeft - 3}px`;
        m.style.top = `${r.top - s.top + this.stage.scrollTop - 3}px`;
        m.style.width = `${r.width + 6}px`;
        m.style.height = `${r.height + 6}px`;
        this.stage.appendChild(m);
        requestAnimationFrame(() => m.classList.add('on'));
        await this.wait(c || 1100, my);
        m.classList.remove('on');
        setTimeout(() => m.remove(), 260);
        return;
      }
      case 'width': {
        el.style.transition = reduced.matches ? 'none' : 'width .7s cubic-bezier(.3,.7,.2,1), max-width .7s cubic-bezier(.3,.7,.2,1)';
        el.style.width = b;
        if (b !== '100%') el.style.maxWidth = b; else el.style.removeProperty('max-width');
        return this.wait(c || 1000, my);
      }
      default:
    }
  }

  clearFocus() {
    this.stage.querySelectorAll('.uim-focus').forEach(n => {
      n.classList.remove('uim-focus');
      if (n.matches('input, textarea, select, button, a, [tabindex]')) { n.dispatchEvent(new FocusEvent('blur')); n.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }
    });
  }
}
