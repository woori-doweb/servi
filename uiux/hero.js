// UI/UX 팁 — hero motion player.
// Plays the author's motion decks (built by scripts/build_uiux.py) inside a shadow root, scaled down from the
// 1920×1080 design canvas. The entrance and transition rules are ported from the decks' runtime/player.js;
// the full-page HUD is replaced by page controls, and the speaker notes become a readable caption.
// No inline styles anywhere (the site CSP allows style files only); GSAP writes through the CSSOM.
// The slide's own endless motion (CSS loops, GSAP ambient drift) runs only while autoplay is on, the player is on
// screen and the tab is visible; paused, it holds where it is.
import { watchLoops } from './guide/loops.js';

export const W = 1920;
const H = 1080;
export const DECKS = {
  states: () => import('./decks/states.js'),
  heuristics: () => import('./decks/heuristics.js'),
};
const GROUPS = {
  intro: '도입', states: '상태', flow: '흐름', summary: '정리', closing: '마무리',
  nielsen: 'Nielsen 10원칙', skills: '역량과 법칙', process: '프로세스와 평가',
};
// slide label -> section of this page that explains the same term
const LINKS = {
  states: {
    '8가지 상태 지도': '#states', '상태 1 · 기본': '#state-default', '상태 2 · 호버': '#state-hover',
    '상태 3 · 액티브': '#state-active', '상태 4 · 포커스': '#state-focus', '상태 5 · 디스에이블드': '#state-disabled',
    '상태 6 · 로딩': '#state-loading', '상태 7 · 선택됨': '#state-selected', '상태 8 · 에러': '#state-error',
    '왜 이름인가': '#prompt', '한 흐름 속의 상태': '#states', '한눈에 보기': '#states', '마무리': '#prompt',
  },
  heuristics: {
    'UI·UX·사용성·휴리스틱': '#basics', 'CRM 고객 등록 예시': '#basics', '휴리스틱이란': '#basics',
    '10원칙 한눈에': '#heuristics', '특히 중요한 5가지': '#heuristics-core',
    '원칙 1 · 시스템 상태의 가시성': '#h1', '원칙 2 · 현실 세계와의 일치': '#h2', '원칙 3 · 사용자 통제와 자유': '#h3',
    '원칙 4 · 일관성과 표준': '#h4', '원칙 5 · 오류 예방': '#h5', '원칙 6 · 기억보다 인식': '#h6',
    '원칙 7 · 유연성과 효율성': '#h7', '원칙 8 · 심미성과 간결함': '#h8', '원칙 9 · 오류 인식·진단·복구': '#h9',
    '원칙 10 · 도움말과 문서': '#h10', 'UX 심리 법칙': '#laws', '법칙 1 · 피츠의 법칙': '#law-fitts',
    '법칙 2 · 힉의 법칙': '#law-hick', '법칙 3 · 야콥의 법칙': '#law-jakob', '법칙 4 · 게슈탈트 원리': '#law-gestalt',
    '핵심 역량 9': '#process', '예시 · 정보구조': '#process', '예시 · 사용자 흐름': '#process',
    '버튼의 4가지 상태': '#screens', '반드시 설계할 상태': '#screens', '예시 · 화면 상태 ①': '#screens',
    '예시 · 화면 상태 ②': '#screens', '웹 접근성 WCAG 2.2': '#a11y', '예시 · 접근성 ①': '#a11y-contrast',
    '예시 · 접근성 ②': '#a11y-target', '작업 프로세스 5단계': '#process', '예시 · 프로세스 적용': '#process',
    '개발 인계 산출물': '#handoff', '예시 · 시안만 받은 개발자': '#handoff', '휴리스틱 평가 방법': '#evaluation',
    '고객 등록 평가 예시': '#evaluation', '수치 검증 지표': '#metrics', '예시 · 개선 전후 비교': '#metrics',
    '최종 검수 체크리스트': '#checklist', '초급 vs 숙련 관점': '#judgement', '우선순위와 운영 5단계': '#process', '왜 필요한가': '#basics', '예시 · 같은 요청, 다른 결과물': '#screens',
  },
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- unit planning and entrance timelines (ported from the decks' runtime/player.js) ---------- */
const UNIT_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'IMG', 'BUTTON', 'TABLE', 'UL', 'OL', 'LI', 'SVG']);
const EL_MAX = 48;
const isTransparent = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
const isAmbient = el => el.hasAttribute('data-ambient') && !el.children.length && !(el.textContent || '').trim();
function isUnit(el, cs) {
  if (!el.children.length) return true;
  if (UNIT_TAGS.has(el.tagName.toUpperCase())) return true;
  const rounded = parseFloat(cs.borderTopLeftRadius) >= 6 || cs.display === 'grid';
  if (!rounded) return false;
  return !((el.textContent || '').trim().length > 220 || el.children.length >= 7);
}
function kindOf(el, cs) {
  if (el.dataset.motion && el.dataset.motion !== 'none') return el.dataset.motion;
  const tag = el.tagName.toUpperCase();
  const txt = (el.textContent || '').trim();
  const fs = parseFloat(cs.fontSize) || 16;
  if (tag === 'IMG') return 'img';
  if (tag === 'SVG') return 'pop';
  if (!txt && !el.querySelector('img')) {
    const w = el.offsetWidth, h = el.offsetHeight;
    const hasBg = !isTransparent(cs.backgroundColor) || cs.backgroundImage !== 'none';
    if (hasBg && h <= 6 && w >= 14) return 'line';
    if (hasBg && h >= 40 && h > w * 1.2) return 'bar';
    return 'pop';
  }
  if (fs >= 150) return 'giant';
  if (fs >= 30 && /^\d[\d,.]*\s*[^\s\d]{0,3}$/.test(txt) && txt.length <= 8) return 'count';
  if (fs >= 30 || /^H[1-3]$/.test(tag)) return 'title';
  const ls = parseFloat(cs.letterSpacing) || 0;
  if (fs <= 22 && ls >= fs * 0.1 && txt.length < 40) return 'eyebrow';
  if (parseFloat(cs.borderTopLeftRadius) >= 6 || cs.display === 'grid' || !isTransparent(cs.backgroundColor)
    || (parseFloat(cs.borderTopWidth) >= 1 && cs.borderTopStyle !== 'none' && el.children.length)) return 'card';
  return 'up';
}
export function plan(slide) {
  const sec = slide.querySelector('section');
  const units = [], ambient = [];
  const walk = (el, depth) => {
    if (units.length >= EL_MAX || el.dataset.motion === 'none') return;
    if (el.classList.contains('page-foot')) return;
    if (isAmbient(el)) { ambient.push(el); return; }
    const cs = getComputedStyle(el);
    const kids = [...el.children];
    if (el.dataset.motion || depth >= 5 || isUnit(el, cs) || kids.length > 14) {
      units.push({ el, kind: kindOf(el, cs), op: Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1 });
      return;
    }
    kids.forEach(k => walk(k, depth + 1));
  };
  [...sec.children].forEach(k => walk(k, 1));
  return { units, ambient };
}
function textNodes(root) {
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (w.currentNode.nodeValue.trim()) out.push(w.currentNode);
  return out;
}
export function splitWords(el) {
  textNodes(el).forEach(n => {
    const frag = document.createDocumentFragment();
    n.nodeValue.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
      const m = document.createElement('span'); m.className = 'wm';
      const w = document.createElement('span'); w.className = 'w'; w.textContent = part;
      m.appendChild(w); frag.appendChild(m);
    });
    n.parentNode.replaceChild(frag, n);
  });
  return [...el.querySelectorAll('.w')];
}
export function prepCounter(el) {
  const tn = textNodes(el).find(n => /\d/.test(n.nodeValue)); if (!tn) return null;
  const m = tn.nodeValue.match(/^(\s*)(\d[\d,]*)(.*)$/s); if (!m || /^\.\d/.test(m[3])) return null;
  const span = document.createElement('span'); span.className = 'cnt'; span.textContent = m[2];
  const frag = document.createDocumentFragment();
  if (m[1]) frag.appendChild(document.createTextNode(m[1]));
  frag.appendChild(span); if (m[3]) frag.appendChild(document.createTextNode(m[3]));
  tn.parentNode.replaceChild(frag, tn);
  span.style.display = 'inline-block'; span.style.minWidth = span.offsetWidth + 'px';
  return { span, target: Number(m[2].replace(/,/g, '')), comma: m[2].includes(','), pad: /^0\d/.test(m[2]) ? m[2].length : 0 };
}
export function entrance(gsap, p, part) {
  const tl = gsap.timeline({ paused: true });
  const step = Math.min(0.085, 1.5 / Math.max(1, p.units.length));
  p.units.forEach((u, order) => {
    const at = 0.12 + Math.min(order, 24) * step;
    const { el, op } = u;
    switch (u.kind) {
      case 'title': {
        const ws = u.words && u.words.length ? u.words : null;
        if (ws) {
          tl.fromTo(el, { opacity: 0 }, { opacity: op, duration: 0.01 }, at);
          const g = Math.min(0.07, 0.6 / ws.length);
          ws.forEach((w, j) => tl.fromTo(w, { yPercent: 110 }, { yPercent: 0, duration: part ? 0.9 : 0.75, ease: 'power4.out' }, at + j * g));
        } else tl.fromTo(el, { y: 34, opacity: 0, filter: 'blur(10px)' }, { y: 0, opacity: op, filter: 'blur(0px)', duration: 0.9, ease: 'power3.out' }, at);
        break;
      }
      case 'count': {
        tl.fromTo(el, { y: 24, opacity: 0 }, { y: 0, opacity: op, duration: 0.7, ease: 'power3.out' }, at);
        const c = u.counter;
        if (c) {
          const st = { v: 0 };
          tl.fromTo(st, { v: 0 }, { v: c.target, duration: 1.3, ease: 'power3.out', onUpdate: () => {
            const v = Math.round(st.v);
            c.span.textContent = c.comma ? v.toLocaleString('en-US') : c.pad ? String(v).padStart(c.pad, '0') : String(v);
          } }, at);
        }
        break;
      }
      case 'eyebrow':
        tl.fromTo(el, { opacity: 0, letterSpacing: '+=0.35em' }, { opacity: op, letterSpacing: getComputedStyle(el).letterSpacing, duration: 1.0, ease: 'power3.out' }, at); break;
      case 'giant':
        tl.fromTo(el, { yPercent: 28, opacity: 0, filter: 'blur(24px)' }, { yPercent: 0, opacity: op, filter: 'blur(0px)', duration: 1.5, ease: 'expo.out' }, 0.1); break;
      case 'img':
        tl.fromTo(el, { y: 30, scale: 0.96, opacity: 0 }, { y: 0, scale: 1, opacity: op, duration: 0.9, ease: 'power3.out' }, at); break;
      case 'card':
        tl.fromTo(el, { rotationX: -32, y: 46, opacity: 0, transformPerspective: 1400, transformOrigin: '50% 0%' }, { rotationX: 0, y: 0, opacity: op, duration: 0.95, ease: 'power3.out' }, at); break;
      case 'line':
        tl.fromTo(el, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.9, ease: 'power3.inOut' }, at); break;
      case 'bar':
        tl.fromTo(el, { scaleY: 0, transformOrigin: '50% 100%' }, { scaleY: 1, duration: 1.0, ease: 'power3.out' }, at + 0.15); break;
      case 'pop':
        tl.fromTo(el, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: op, duration: 0.55, ease: 'back.out(1.8)' }, at); break;
      default:
        tl.fromTo(el, { y: 26, opacity: 0, filter: 'blur(6px)' }, { y: 0, opacity: op, filter: 'blur(0px)', duration: 0.8, ease: 'power3.out' }, at);
    }
  });
  const blurred = p.units.filter(u => ['title', 'giant', 'up'].includes(u.kind) && !(u.words && u.words.length)).map(u => u.el);
  if (blurred.length) tl.set(blurred, { clearProps: 'filter' }, tl.duration() + 0.01);
  return tl;
}

/* ---------- player ---------- */
const two = n => String(n).padStart(2, '0');

export function createHero(root) {
  const $ = sel => root.querySelector(sel);
  const host = $('[data-host]');
  const screen = $('[data-screen]');
  const msg = $('[data-msg]');
  const playBtn = $('[data-toggle]');
  const count = $('[data-count]');
  const chapter = $('[data-chapter]');
  const bar = $('[data-bar]');
  const capLabel = $('[data-cap-label]');
  const capNotes = $('[data-cap-notes]');
  const capLink = $('[data-cap-link]');
  const caption = $('[data-caption]');
  const tabs = [...root.querySelectorAll('[role="tab"][data-deck]')];
  const panel = $('[role="tabpanel"]');
  const shadow = host.attachShadow({ mode: 'open' });
  watchLoops(shadow);

  let deck = null;      // { name, meta, slides, plans, built }
  let i = 0;
  let busy = null;
  let playing = false;  // user intent
  let visible = false;
  let hold = false;     // pointer over / focus inside the player
  let timer = null;
  let loadSeq = 0;
  const gsap = window.gsap;
  const staticMode = () => !gsap || reduced.matches;

  function fit() {
    const world = shadow.querySelector('.world');
    if (world) world.style.transform = `scale(${host.clientWidth / W})`;
  }
  new ResizeObserver(fit).observe(host);

  function chrome() {
    const N = deck.meta.length;
    const m = deck.meta[i];
    count.textContent = `${two(i + 1)} / ${N}`;
    bar.style.width = `${((i + 1) / N) * 100}%`;
    chapter.value = String(i);
    capLabel.textContent = m.label;
    capNotes.textContent = m.notes || '';
    const href = (LINKS[deck.name] || {})[m.label];
    capLink.hidden = !href;
    if (href) capLink.href = href;
  }

  function setLoops(k, on) { const p = deck.plans[k]; if (p) p.loops.forEach(l => (on ? l.play() : l.pause())); }
  function build(k) {
    if (deck.built[k]) return deck.built[k];
    const part = deck.meta[k].kind === 'part' || /^PART\s*\d/.test(deck.meta[k].label);
    deck.built[k] = entrance(gsap, deck.plans[k], part);
    return deck.built[k];
  }
  function prep() {
    deck.plans = deck.slides.map(s => {
      const p = plan(s);
      p.units.forEach(u => {
        if (u.kind === 'title') u.words = splitWords(u.el);
        if (u.kind === 'count') u.counter = prepCounter(u.el);
      });
      p.loops = p.ambient.map((a, j) => gsap.to(a, { scale: 1.12, x: j % 2 ? -40 : 40, y: j % 2 ? 24 : -24, duration: 7 + j * 1.5, ease: 'sine.inOut', repeat: -1, yoyo: true, paused: true, transformOrigin: '50% 50%' }));
      return p;
    });
  }

  function kindFor(from, to) {
    const meta = deck.meta;
    const prefix = l => (l.includes(' · ') ? l.split(' · ')[0] : '');
    if (Math.abs(to - from) > 1) return 'fade';
    if (to < from) return 'back';
    if (meta[to].transition) return meta[to].transition;
    if (meta[to].kind === 'part' || /^PART\s*\d/.test(meta[to].label)) return 'curtain';
    if (from === 0 || to === meta.length - 1 || meta[to].dark) return 'zoom';
    if ((meta[to].group && meta[to].group === meta[from].group) || (prefix(meta[to].label) && prefix(meta[to].label) === prefix(meta[from].label))) return 'push';
    return 'depth';
  }

  function go(n, { user = false } = {}) {
    if (!deck) return;
    const N = deck.meta.length;
    n = ((n % N) + N) % N;
    if (n === i) return;
    if (busy) busy.progress(1);
    const from = i;
    const oldEl = deck.slides[from], newEl = deck.slides[n];
    i = n;
    caption.setAttribute('aria-live', user ? 'polite' : 'off');
    chrome();
    schedule();
    if (staticMode()) { oldEl.classList.remove('on'); newEl.classList.add('on'); return; }
    const ent = build(n);
    const kind = kindFor(from, n);
    const replay = kind !== 'back';
    if (replay) ent.pause(0); else ent.progress(1).pause();
    oldEl.classList.remove('on'); oldEl.classList.add('leaving'); newEl.classList.add('on');
    setLoops(n, moving());
    const edge = shadow.querySelector('.edge');
    const T = gsap.timeline({ onComplete: () => {
      oldEl.classList.remove('leaving'); setLoops(from, false);
      gsap.set([oldEl, newEl], { clearProps: 'transform,opacity,filter,clipPath,zIndex' });
      gsap.set(edge, { visibility: 'hidden' });
      busy = null;
    } });
    const start = at => { if (replay) T.call(() => ent.play(0), null, at); };
    if (kind === 'curtain') {
      gsap.set(newEl, { zIndex: 5 });
      T.fromTo(newEl, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.0, ease: 'expo.inOut' }, 0);
      T.set(edge, { visibility: 'visible' }, 0);
      T.fromTo(edge, { x: 0 }, { x: W, duration: 1.0, ease: 'expo.inOut' }, 0);
      T.to(oldEl, { x: -160, opacity: 0.25, filter: 'blur(4px)', duration: 1.0, ease: 'expo.inOut' }, 0);
      start(0.45);
    } else if (kind === 'zoom' || kind === 'zoomin') {
      const out = kind === 'zoom' ? 1.5 : 1.35, inn = kind === 'zoom' ? 0.7 : 0.82;
      T.to(oldEl, { scale: out, opacity: 0, filter: 'blur(10px)', duration: 0.6, ease: 'power3.in' }, 0);
      T.fromTo(newEl, { scale: inn, opacity: 0, filter: 'blur(10px)' }, { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.8, ease: 'expo.out' }, 0.3);
      start(0.4);
    } else if (kind === 'push') {
      T.to(oldEl, { x: -W, filter: 'blur(8px)', opacity: 0.5, duration: 0.7, ease: 'expo.inOut' }, 0);
      T.fromTo(newEl, { x: W, filter: 'blur(8px)' }, { x: 0, filter: 'blur(0px)', duration: 0.7, ease: 'expo.inOut' }, 0);
      start(0.42);
    } else if (kind === 'depth') {
      T.to(oldEl, { scale: 0.94, opacity: 0, filter: 'blur(6px)', duration: 0.55, ease: 'power3.in' }, 0);
      T.fromTo(newEl, { scale: 1.06, opacity: 0, filter: 'blur(8px)' }, { scale: 1, opacity: 1, filter: 'blur(0px)', duration: 0.75, ease: 'power3.out' }, 0.2);
      start(0.3);
    } else if (kind === 'back') {
      T.to(oldEl, { x: W * 0.4, opacity: 0, filter: 'blur(6px)', duration: 0.45, ease: 'power3.in' }, 0);
      T.fromTo(newEl, { x: -W * 0.25, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: 'power3.out' }, 0.12);
    } else {
      T.to(oldEl, { opacity: 0, duration: 0.3 }, 0);
      T.fromTo(newEl, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.1);
      start(0.15);
    }
    busy = T;
  }

  /* autoplay: runs only while the player is on screen, the tab is visible and nobody is reading/using it */
  function dwell() {
    const notes = (deck.meta[i].notes || '').length;
    return Math.max(7, Math.min(16, 2 + notes * 0.06)) * 1000;
  }
  function running() { return playing && visible && !hold && !document.hidden && deck; }
  function moving() { return !!(playing && visible && !document.hidden && deck); }
  function syncMotion() {
    const on = moving();
    shadow.querySelector('.world')?.classList.toggle('held', !on);
    if (deck && deck.plans.length) setLoops(i, on);
  }
  function schedule() {
    syncMotion();
    clearTimeout(timer);
    if (running()) timer = setTimeout(() => go(i + 1), dwell());
  }
  function setPlaying(on) {
    playing = on;
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.querySelector('[data-label]').textContent = on ? '일시정지' : '자동 재생';
    root.classList.toggle('is-playing', on);
    schedule();
  }

  async function load(name, start = 0) {
    const seq = ++loadSeq;
    tabs.forEach(t => {
      const on = t.dataset.deck === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) panel.setAttribute('aria-labelledby', t.id);
    });
    root.classList.add('is-loading');
    msg.hidden = false;
    msg.textContent = '모션 슬라이드를 불러오는 중…';
    let data;
    try {
      data = (await DECKS[name]()).default;
    } catch (e) {
      if (seq === loadSeq) msg.textContent = '모션 슬라이드를 불러오지 못했습니다. 새로고침해 주세요.';
      throw e;
    }
    if (seq !== loadSeq) return;
    if (busy) { busy.kill(); busy = null; }
    if (deck && deck.plans) deck.plans.forEach(p => p.loops.forEach(l => l.kill()));
    if (deck && deck.built) deck.built.forEach(t => t && t.kill());
    shadow.innerHTML = `<link rel="stylesheet" href="/uiux/decks/deck.css"><link rel="stylesheet" href="/uiux/decks/${name}.css">`
      + `<div class="world${staticMode() ? ' static' : ''}">${data.slides.map(s => s.html).join('')}<div class="edge"></div></div>`;
    await Promise.all([...shadow.querySelectorAll('link')].map(l => (l.sheet ? null : new Promise(r => { l.onload = r; l.onerror = r; }))));
    try { await document.fonts.ready; } catch (e) { /* fonts are optional */ }
    if (seq !== loadSeq) return;
    deck = { name, meta: data.slides, slides: [...shadow.querySelectorAll('.world > .slide')], plans: [], built: [] };
    deck.meta = data.slides.map(({ html, ...m }, k) => ({ ...m, transition: deck.slides[k].dataset.transition || '' }));
    chapter.replaceChildren();
    let og = null, last = null;
    deck.meta.forEach((m, k) => {
      if (m.group !== last) { og = document.createElement('optgroup'); og.label = GROUPS[m.group] || m.group; chapter.appendChild(og); last = m.group; }
      const o = document.createElement('option'); o.value = String(k); o.textContent = `${two(k + 1)} ${m.label}`; og.appendChild(o);
    });
    fit();
    i = Math.max(0, Math.min(deck.meta.length - 1, start));
    deck.slides[i].classList.add('on');
    if (!staticMode()) {
      prep();
      setLoops(i, moving());
      gsap.fromTo(deck.slides[i], { opacity: 0 }, { opacity: 1, duration: 0.6, clearProps: 'opacity' });
      build(i).play(0);
    }
    caption.setAttribute('aria-live', 'off');
    chrome();
    msg.hidden = true;
    root.classList.remove('is-loading');
    schedule();
  }

  /* controls */
  $('[data-prev]').addEventListener('click', () => go(i - 1, { user: true }));
  $('[data-next]').addEventListener('click', () => go(i + 1, { user: true }));
  playBtn.addEventListener('click', () => setPlaying(!playing));
  chapter.addEventListener('change', () => go(Number(chapter.value), { user: true }));
  tabs.forEach((t, k) => {
    t.addEventListener('click', () => { if (!deck || deck.name !== t.dataset.deck) load(t.dataset.deck); });
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const next = tabs[(k + d + tabs.length) % tabs.length];
      next.focus(); next.click();
    });
  });
  root.addEventListener('keydown', e => {
    if (e.target.closest('select, [role="tab"]')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1, { user: true }); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(i - 1, { user: true }); }
  });
  // tap/click on the screen: left quarter = previous, rest = next; horizontal swipe = next/previous
  let down = null;
  screen.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  screen.addEventListener('pointerup', e => {
    if (!down || e.target.closest('button')) { down = null; return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(i + (dx < 0 ? 1 : -1), { user: true }); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const r = screen.getBoundingClientRect();
      go(e.clientX < r.left + r.width * 0.25 ? i - 1 : i + 1, { user: true });
    }
  });
  // enlarged view: native fullscreen where the browser allows it, otherwise a fixed overlay (iPhone Safari)
  const expandBtn = $('[data-expand]');
  function setExpanded(on) {
    root.classList.toggle('is-expanded', on);
    document.documentElement.classList.toggle('player-open', on);
    expandBtn.setAttribute('aria-pressed', String(on));
    expandBtn.querySelector('[data-label]').textContent = on ? '작게 보기' : '크게 보기';
    requestAnimationFrame(fit);
  }
  expandBtn.addEventListener('click', () => {
    const on = !root.classList.contains('is-expanded');
    if (on && panel.requestFullscreen && document.fullscreenEnabled) {
      panel.requestFullscreen().then(() => setExpanded(true), () => setExpanded(true));
    } else if (!on && document.fullscreenElement) {
      document.exitFullscreen();
    } else setExpanded(on);
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && root.classList.contains('is-expanded')) setExpanded(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('is-expanded') && !document.fullscreenElement) setExpanded(false); });

  root.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hold = true; schedule(); } });
  root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hold = false; schedule(); } });
  root.addEventListener('focusin', () => { hold = true; schedule(); });
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) { hold = false; schedule(); } });
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; schedule(); }, { threshold: 0.35 }).observe(screen);
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', () => { if (deck) load(deck.name, i); });

  setPlaying(!reduced.matches);
  load(tabs.find(t => t.getAttribute('aria-selected') === 'true').dataset.deck);

  return {
    async show(name, index) {
      if (!deck || deck.name !== name) await load(name, index);
      else go(index, { user: true });
      setPlaying(false);
    },
  };
}
