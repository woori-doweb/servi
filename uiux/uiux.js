// UI/UX 팁 (/uiux/) — page interactions. Everything here enhances content that is already readable without JS.
import { createHero } from './hero.js';
import { track } from '/assets/analytics.js'; // only uiux_copy (a copy-button press, covered by the privacy policy)

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(r => setTimeout(r, ms));
// keep an item of a horizontal strip in view without scrolling the page
function scrollStrip(strip, item) {
  if (strip.scrollWidth <= strip.clientWidth) return;
  const l = item.offsetLeft - strip.offsetLeft, r = l + item.offsetWidth;
  if (l < strip.scrollLeft) strip.scrollLeft = l - 8;
  else if (r > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = r - strip.clientWidth + 8;
}

/* ---------- hero ---------- */
let hero = null;
const playerEl = $('[data-player]');
if (playerEl) {
  try { hero = createHero(playerEl); } catch (e) { $('[data-msg]').textContent = '이 브라우저에서는 모션 슬라이드를 재생할 수 없습니다. 아래 설명은 그대로 읽을 수 있습니다.'; }
}
for (const b of $$('[data-goto]')) {
  b.addEventListener('click', async () => {
    if (!hero) return;
    const [deck, n] = b.dataset.goto.split(':');
    playerEl.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
    await hero.show(deck, Number(n));
  });
}

/* ---------- copy buttons ---------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.className = 'sr';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  return ok;
}
function flashButton(btn, ok) {
  const label = btn.dataset.label || btn.textContent;
  btn.dataset.label = label;
  btn.textContent = ok ? '복사됨 ✓' : '복사 실패';
  btn.classList.toggle('copied', ok);
  setTimeout(() => { btn.textContent = label; btn.classList.remove('copied'); }, 1600);
}
for (const btn of $$('[data-copy]')) {
  btn.addEventListener('click', async () => {
    const src = btn.dataset.copyFrom ? $(btn.dataset.copyFrom) : $('[data-copy-src]', btn.parentElement);
    const ok = await copyText(src.textContent.trim());
    flashButton(btn, ok);
    if (ok) track('uiux_copy', { term: btn.closest('[data-term]')?.dataset.term || '' });
  });
}

/* ---------- UI state demos ---------- */
{
  const btn = $('[data-press]'), out = $('[data-press-count]');
  let n = 0;
  btn?.addEventListener('click', () => { n += 1; out.textContent = `${n}번 눌렀어요`; });
}
{
  const off = $('[data-focus-off]'), form = $('[data-focus-form]');
  off?.addEventListener('change', () => form.classList.toggle('no-ring', off.checked));
}
{
  const input = $('[data-req]'), btn = $('[data-req-btn]'), hint = $('[data-req-hint]');
  const sync = () => {
    const ok = input.value.trim().length > 0;
    btn.disabled = !ok;
    hint.textContent = ok ? '이제 제출할 수 있어요' : '이름을 입력하면 제출할 수 있어요';
  };
  input?.addEventListener('input', sync);
  btn?.addEventListener('click', () => { hint.textContent = `‘${input.value.trim()}’ 님, 제출했어요`; });
}
{
  const btn = $('[data-load-btn]'), text = $('[data-load-text]'), unlock = $('[data-load-unlock]'), out = $('[data-load-count]');
  let n = 0;
  btn?.addEventListener('click', async () => {
    if (btn.getAttribute('aria-busy') === 'true' && !unlock.checked) return;
    n += 1;
    out.textContent = `제출 ${n}번${n > 1 ? ' · 같은 내용이 여러 번 들어갔어요' : ''}`;
    if (unlock.checked) return;
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true; text.textContent = '보내는 중';
    await wait(1600);
    btn.removeAttribute('aria-busy'); btn.disabled = false; text.textContent = '제출';
  });
  unlock?.addEventListener('change', () => { n = 0; out.textContent = '제출 0번'; });
}
for (const list of $$('[data-listbox]')) {
  const opts = $$('[role="option"]', list);
  const pick = o => {
    opts.forEach(x => { const on = x === o; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
    o.focus();
  };
  opts.forEach((o, k) => {
    o.addEventListener('click', () => pick(o));
    o.addEventListener('keydown', e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); pick(opts[(k + d + opts.length) % opts.length]); }
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(o); }
    });
  });
}
{
  const form = $('[data-email-form]'), input = $('[data-email]'), msg = $('[data-email-msg]');
  const valid = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  form?.addEventListener('submit', e => {
    e.preventDefault();
    const ok = valid(input.value.trim());
    input.setAttribute('aria-invalid', String(!ok));
    msg.hidden = false;
    msg.textContent = ok ? '✓ 올바른 이메일이에요' : '⚠ 이메일 형식이 아니에요. 예) jiwoo@gmail.com';
    msg.classList.toggle('ok', ok);
    if (!ok) input.focus();
  });
  input?.addEventListener('input', () => { if (input.getAttribute('aria-invalid') === 'true' && valid(input.value.trim())) { input.setAttribute('aria-invalid', 'false'); msg.textContent = '✓ 올바른 이메일이에요'; } });
}

/* ---------- request formula ---------- */
{
  const root = $('[data-builder]'), out = $('[data-out]');
  const render = () => {
    const [where, name, count, detail] = $$('[data-slot]', root).map(i => i.value.trim());
    const head = [where && `${where}에`, name && `${name}${count ? ' ' + count : ''}`].filter(Boolean).join(' ');
    const parts = [head, detail, ...$$('[data-add]:checked', root).map(c => c.value)].filter(Boolean);
    out.textContent = parts.length ? parts.map(p => p.replace(/[.。]$/, '')).join('. ') + '.' : '칸을 채우면 문장이 만들어집니다.';
  };
  root?.addEventListener('input', render);
  root?.addEventListener('change', render);
}

/* ---------- heuristic demos ---------- */
{
  const silent = $('[data-silent]'), so = $('[data-silent-out]');
  let n = 0;
  silent?.addEventListener('click', () => {
    n += 1;
    so.textContent = n > 1 ? `(조용히 ${n}번 저장됨 — 화면은 아무 말도 하지 않았습니다)` : '\u00a0';
    so.className = 'mres bad';
  });
  const fb = $('[data-fb]'), fo = $('[data-fb-out]');
  fb?.addEventListener('click', async () => {
    fb.disabled = true; fo.className = 'mres'; fo.textContent = '저장 중…';
    await wait(1200);
    fo.className = 'mres ok'; fo.textContent = '✓ 저장되었어요 · 방금 전';
    fb.disabled = false;
  });
}
{
  for (const b of $$('[data-hard-del]')) b.addEventListener('click', () => {
    const li = b.closest('li'); const name = li.firstChild.textContent.trim(); li.remove();
    const out = $('[data-hard-out]'); out.className = 'mres bad'; out.textContent = `${name} 고객이 영구 삭제됐어요. 되돌릴 수 없습니다.`;
  });
  const toast = $('[data-toast]'), tt = $('[data-toast-text]'), undo = $('[data-undo]');
  let last = null, timer = null;
  for (const b of $$('[data-soft-del]')) b.addEventListener('click', () => {
    const li = b.closest('li');
    last = { li, next: li.nextElementSibling, parent: li.parentElement };
    li.remove();
    tt.textContent = `${li.firstChild.textContent.trim()} 삭제했어요`;
    toast.hidden = false;
    clearTimeout(timer); timer = setTimeout(() => { toast.hidden = true; last = null; }, 6000);
  });
  undo?.addEventListener('click', () => {
    if (!last) return;
    last.parent.insertBefore(last.li, last.next);
    $('button', last.li).focus();
    last = null; toast.hidden = true; clearTimeout(timer);
  });
}
{
  const form = $('[data-prevent-form]');
  if (form) {
    const date = $('[data-p-date]'), phone = $('[data-p-phone]'), msg = $('[data-p-msg]'), btn = $('[data-p-btn]'), done = $('[data-p-done]');
    const TAKEN = '01012345678';
    const sync = () => {
      const digits = phone.value.replace(/\D/g, '').slice(0, 11);
      const f = digits.length > 7 ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}` : digits.length > 3 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
      if (phone.value !== f) phone.value = f;
      let ok = false;
      if (!digits) { msg.className = 'mhint'; msg.textContent = '숫자만 입력하면 하이픈은 저절로 들어갑니다'; }
      else if (digits === TAKEN) { msg.className = 'mhint bad'; msg.textContent = '이미 가입된 번호예요 · 로그인하기'; }
      else if (!/^01[016789]\d{7,8}$/.test(digits)) { msg.className = 'mhint'; msg.textContent = `${11 - digits.length > 0 ? `${11 - digits.length}자리 더` : '번호를 확인해 주세요'}`; }
      else { msg.className = 'mhint ok'; msg.textContent = '✓ 사용할 수 있는 번호예요'; ok = true; }
      btn.disabled = !(ok && date.value);
      done.textContent = btn.disabled ? '필수 항목을 채우면 눌러져요' : '준비됐어요';
    };
    form.addEventListener('input', sync);
    form.addEventListener('submit', e => { e.preventDefault(); done.textContent = '✓ 가입 신청을 보냈어요 (예시)'; });
    sync();
  }
}
{
  const bad = $('[data-r-bad]');
  bad?.addEventListener('submit', e => {
    e.preventDefault();
    $$('input', bad).forEach(i => { i.value = ''; });
    $('[data-r-bad-out]', bad).hidden = false;
  });
  const good = $('[data-r-good]');
  good?.addEventListener('submit', e => {
    e.preventDefault();
    const phone = $('[data-r-phone]', good), msg = $('[data-r-msg]', good);
    const ok = /^01[016789]-?\d{3,4}-?\d{4}$/.test(phone.value.trim());
    phone.setAttribute('aria-invalid', String(!ok));
    msg.className = ok ? 'mhint ok' : 'mhint bad';
    msg.textContent = ok ? '✓ 등록했어요 (예시)' : '전화번호가 한 자리 모자라요 · 예) 010-1234-5678 · 다른 입력값은 그대로 두었어요';
    if (!ok) phone.focus();
  });
}

/* ---------- Fitts ---------- */
{
  const arena = $('[data-arena]'), target = $('[data-target]'), msg = $('[data-arena-msg]'), start = $('[data-fitts-start]'), out = $('[data-fitts-out]');
  if (arena) {
    const avg = a => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
    let round = [], times = { small: [], big: [] }, t0 = 0;
    const place = kind => {
      const r = arena.getBoundingClientRect();
      const w = kind === 'big' ? 96 : 18, h = kind === 'big' ? 56 : 18;
      target.className = kind === 'big' ? 'target big' : 'target';
      target.textContent = kind === 'big' ? '여기' : '';
      target.setAttribute('aria-label', kind === 'big' ? '큰 과녁' : '작은 과녁');
      target.style.width = `${w}px`; target.style.height = `${h}px`;
      target.style.left = `${Math.round(8 + Math.random() * (r.width - w - 16))}px`;
      target.style.top = `${Math.round(8 + Math.random() * (r.height - h - 16))}px`;
      target.hidden = false; t0 = performance.now();
    };
    const next = () => {
      if (!round.length) {
        target.hidden = true; msg.hidden = false;
        const s = avg(times.small), b = avg(times.big);
        msg.textContent = `작은 과녁 평균 ${s}ms, 큰 과녁 평균 ${b}ms. 크고 가까운 버튼이 빠릅니다.`;
        out.textContent = `작은 과녁 ${s}ms · 큰 과녁 ${b}ms`;
        start.textContent = '다시 해 보기'; start.disabled = false;
        return;
      }
      place(round.shift());
    };
    start.addEventListener('click', () => {
      times = { small: [], big: [] };
      round = ['small', 'small', 'small', 'small', 'small', 'big', 'big', 'big', 'big', 'big'];
      msg.hidden = true; start.disabled = true; out.textContent = '측정 중…';
      next();
    });
    target.addEventListener('click', () => {
      times[target.classList.contains('big') ? 'big' : 'small'].push(performance.now() - t0);
      next();
    });
  }
}

/* ---------- Hick ---------- */
{
  const grid = $('[data-hick-grid]'), start = $('[data-hick-start]'), out = $('[data-hick-out]'), q = $('[data-hick-q]');
  if (grid) {
    const GOAL = '제육볶음';
    const ALL = ['김치찌개', '된장찌개', '순두부찌개', '부대찌개', '비빔밥', '돌솥비빔밥', '김치볶음밥', '새우볶음밥', '오므라이스', '돈가스', '치즈돈가스', '생선가스', '제육덮밥', '오징어덮밥', '불고기덮밥', '잔치국수', '비빔국수', '칼국수', '수제비', '냉면', '쫄면', '라면', '떡볶이', '순대', '김밥', '참치김밥', '닭갈비', '갈비탕', '육개장', GOAL];
    const GROUPS = [['오늘의 추천', [GOAL, '김치찌개', '돈가스']], ['밥', ['비빔밥', '제육덮밥', '김치볶음밥']], ['면', ['칼국수', '냉면']]];
    let stage = 0, t0 = 0, first = 0;
    const shuffle = a => { const b = a.slice(); for (let k = b.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [b[k], b[j]] = [b[j], b[k]]; } return b; };
    const btn = name => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; if (stage === 2 && name === GOAL) b.className = 'rec'; return b; };
    const render = () => {
      grid.replaceChildren();
      if (stage === 1) shuffle(ALL).forEach(n => grid.appendChild(btn(n)));
      if (stage === 2) GROUPS.forEach(([g, items]) => {
        const h = document.createElement('p'); h.className = 'grp'; h.textContent = g; grid.appendChild(h);
        items.forEach(n => grid.appendChild(btn(n)));
      });
      t0 = performance.now();
    };
    start.addEventListener('click', () => {
      stage = 1; start.disabled = true; q.textContent = '‘제육볶음’을 찾아 누르세요. (메뉴 30개)'; out.textContent = '30개 측정 중…'; render();
    });
    grid.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || !stage) return;
      if (b.textContent !== GOAL) { b.disabled = true; return; }
      const ms = Math.round(performance.now() - t0);
      if (stage === 1) {
        first = ms; stage = 2; q.textContent = '이번엔 추천과 묶음으로 정리한 메뉴입니다. 다시 ‘제육볶음’을 누르세요.';
        out.textContent = `30개 ${first}ms · 추천+묶음 측정 중…`; render();
      } else {
        stage = 0; grid.replaceChildren();
        q.textContent = `메뉴 30개에서 ${first}ms, 추천과 묶음으로는 ${ms}ms 걸렸습니다.`;
        out.textContent = `30개 ${first}ms · 추천+묶음 ${ms}ms`;
        start.textContent = '다시 해 보기'; start.disabled = false;
      }
    });
  }
}

/* ---------- Gestalt ---------- */
{
  const form = $('[data-g-form]'), a = $('[data-g-label]'), b = $('[data-g-group]'), va = $('[data-g-v1]'), vb = $('[data-g-v2]'), out = $('[data-g-out]');
  const sync = () => {
    const gl = Number(a.value), gf = Number(b.value);
    form.style.setProperty('--gl', `${gl}px`); form.style.setProperty('--gf', `${gf}px`);
    va.textContent = `${gl}px`; vb.textContent = `${gf}px`;
    out.textContent = gf >= gl * 2.5 ? '✓ 레이블이 자기 칸에 붙어 보입니다. 가까운 것끼리 한 묶음으로 읽힙니다.'
      : gf > gl ? '조금 나아졌습니다. 칸 사이를 레이블 간격의 2~3배로 벌려 보세요.'
        : '간격이 같거나 거꾸로면 ‘이메일’이 위 칸 설명인지 아래 칸 설명인지 헷갈립니다.';
  };
  a?.addEventListener('input', sync); b?.addEventListener('input', sync);
  if (form) sync();
}

/* ---------- button 4 states ---------- */
{
  const btn = $('[data-b4]'), text = $('[data-b4-text]'), msg = $('[data-b4-msg]'), fail = $('[data-b4-fail]');
  btn?.addEventListener('click', async () => {
    if (btn.getAttribute('aria-busy') === 'true') return;
    btn.classList.remove('is-ok', 'is-err');
    btn.setAttribute('aria-busy', 'true'); text.textContent = '저장 중'; msg.className = 'b4-msg'; msg.textContent = 'Loading · 중복 요청을 막았습니다';
    await wait(1300);
    btn.removeAttribute('aria-busy');
    if (fail.checked) {
      btn.classList.add('is-err'); text.textContent = '다시 시도';
      msg.className = 'b4-msg bad'; msg.textContent = 'Error · 네트워크 연결을 확인해 주세요. 입력한 내용은 그대로 있어요.';
    } else {
      btn.classList.add('is-ok'); text.textContent = '✓ 등록 완료';
      msg.className = 'b4-msg ok'; msg.textContent = 'Success · 다음: 이 고객 계약 등록하기';
      await wait(2200);
      if (!btn.classList.contains('is-ok')) return;
      btn.classList.remove('is-ok'); text.textContent = '고객 등록'; msg.className = 'b4-msg'; msg.textContent = 'Default · 다시 눌러 볼 수 있어요';
    }
  });
}

/* ---------- screen states: list -> tabs ---------- */
{
  const scr = $('[data-scr]');
  if (scr) {
    const tabsEl = $('[data-scr-tabs]', scr);
    const panels = $$('.scr-panel', scr);
    const tabs = panels.map((p, k) => {
      const h = $('h4', p);
      const t = document.createElement('button');
      t.type = 'button'; t.setAttribute('role', 'tab'); t.id = `scr-tab-${k}`;
      t.setAttribute('aria-controls', p.id);
      t.textContent = h.firstChild.textContent.trim();
      p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', t.id); p.tabIndex = 0;
      tabsEl.appendChild(t);
      return t;
    });
    const select = (k, focus) => {
      tabs.forEach((t, j) => { const on = j === k; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; panels[j].hidden = !on; });
      if (focus) tabs[k].focus();
      scrollStrip(tabsEl, tabs[k]);
    };
    tabs.forEach((t, k) => {
      t.addEventListener('click', () => select(k));
      t.addEventListener('keydown', e => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (d) { e.preventDefault(); select((k + d + tabs.length) % tabs.length, true); }
        if (e.key === 'Home') { e.preventDefault(); select(0, true); }
        if (e.key === 'End') { e.preventDefault(); select(tabs.length - 1, true); }
      });
    });
    tabsEl.hidden = false; scr.classList.add('is-enhanced');
    select(0);
    scr.revealPanel = id => { const k = panels.findIndex(p => p.id === id); if (k >= 0) select(k); };
  }
}

/* ---------- accessibility tools ---------- */
{
  const fg = $('[data-fg]'), bg = $('[data-bg]'), sample = $('[data-sample]'), ratioEl = $('[data-ratio]'), verdict = $('[data-verdict]');
  const lum = hex => {
    const v = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const sync = () => {
    const a = lum(fg.value), b = lum(bg.value);
    const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    sample.style.color = fg.value; sample.style.backgroundColor = bg.value;
    ratioEl.textContent = `${(Math.floor(r * 100) / 100).toFixed(2)}:1`;
    $$('li', verdict).forEach(li => li.classList.toggle('pass', r >= Number(li.dataset.v)));
  };
  fg?.addEventListener('input', sync); bg?.addEventListener('input', sync);
  if (fg) sync();
}
{
  const t = $('[data-gray-toggle]'), d = $('[data-gray]');
  t?.addEventListener('change', () => d.classList.toggle('gray', t.checked));
}
{
  const range = $('[data-t-size]'), links = $('[data-links]'), v = $('[data-t-v]'), out = $('[data-t-out]');
  const sync = () => {
    const s = Number(range.value);
    links.style.setProperty('--t', `${s}px`);
    v.textContent = `${s}px`;
    links.classList.toggle('ok', s >= 24);
    out.textContent = s < 24 ? `${s}px · 24×24 기준 미달 — ‘환불정책’을 누르려다 ‘개인정보’가 눌립니다`
      : s < 44 ? `${s}px · WCAG 2.2 AA 최소 기준(24px) 충족. 모바일 주요 버튼은 44~48px을 권장합니다`
        : `${s}px · 엄지로도 편하게 누를 수 있는 크기`;
  };
  range?.addEventListener('input', sync);
  if (range) sync();
}

/* ---------- checklist (localStorage only) ---------- */
{
  const qa = $('[data-qa]');
  if (qa) {
    const KEY = 'servi:uiux:qa';
    const boxes = $$('input[type="checkbox"]', qa);
    const n = $('[data-qa-n]'), meter = $('[data-qa-meter]');
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { saved = []; }
    boxes.forEach(b => { b.checked = saved.includes(b.value); });
    const sync = store => {
      const on = boxes.filter(b => b.checked);
      n.textContent = String(on.length);
      meter.style.width = `${(on.length / boxes.length) * 100}%`;
      if (store) { try { localStorage.setItem(KEY, JSON.stringify(on.map(b => b.value))); } catch (e) { /* private mode */ } }
    };
    qa.addEventListener('change', () => sync(true));
    $('[data-qa-reset]').addEventListener('click', () => { boxes.forEach(b => { b.checked = false; }); sync(true); });
    $('[data-qa-copy]').addEventListener('click', async e => {
      const lines = boxes.map((b, k) => { const s = b.nextElementSibling; return `${b.checked ? '[x]' : '[ ]'} ${k + 1}. ${$('b', s).textContent} — ${s.lastChild.textContent.trim()}`; });
      flashButton(e.currentTarget, await copyText(`UI/UX 최종 검수 (${boxes.filter(b => b.checked).length}/12)\n${lines.join('\n')}`));
    });
    sync(false);
  }
}

/* ---------- search (초성 · 영문 · 사람들이 하는 말) ---------- */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const chosung = s => [...s].map(c => { const k = c.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c; }).join('');
const norm = s => s.toLowerCase().replace(/[\s·\-–—/()'’‘“”]/g, '');
const terms = $$('[data-term]').map(el => {
  const name = el.dataset.term, en = el.dataset.en || '', alias = el.dataset.alias || '';
  const section = el.closest('section');
  const sectionName = section ? $('h2', section).textContent.trim() : '';
  const hay = norm(`${name} ${en} ${alias}`);
  return { el, name, en, sectionName, hay, cho: chosung(norm(`${name} ${alias}`)), nameN: norm(name), id: el.id || section?.id };
});
function reveal(el) {
  const panel = el.closest('.scr-panel');
  if (panel) $('[data-scr]').revealPanel?.(panel.id);
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
{
  const input = $('#q'), box = $('#q-results');
  let hits = [], active = -1;
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const go = t => {
    close(); input.blur();
    reveal(t.el);
    history.replaceState(null, '', `#${t.id}`);
    t.el.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
    const f = t.el.matches('h1,h2,h3,h4,[tabindex]') ? t.el : $('h3, h4', t.el);
    if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); }
  };
  const setActive = k => {
    active = k;
    $$('a', box).forEach((a, j) => a.setAttribute('aria-selected', String(j === k)));
    if (k >= 0) { input.setAttribute('aria-activedescendant', `q-opt-${k}`); $(`#q-opt-${k}`).scrollIntoView({ block: 'nearest' }); }
  };
  const run = () => {
    const raw = input.value.trim();
    const q = norm(raw);
    if (!q) { close(); return; }
    const isCho = /^[ㄱ-ㅎ]+$/.test(q);
    hits = terms.map(t => {
      let score = 0;
      if (t.nameN === q) score = 100;
      else if (t.nameN.startsWith(q)) score = 80;
      else if (t.hay.includes(q)) score = 50;
      else if (isCho && t.cho.includes(q)) score = chosung(t.nameN).startsWith(q) ? 70 : 40;
      return { t, score };
    }).filter(h => h.score).sort((a, b) => b.score - a.score).slice(0, 12).map(h => h.t);
    box.replaceChildren();
    if (!hits.length) {
      const p = document.createElement('p'); p.className = 'empty'; p.textContent = `‘${raw}’에 맞는 용어가 없습니다. 다른 말이나 초성(예: ㅎㅂ)으로 찾아보세요.`; box.appendChild(p);
    }
    hits.forEach((t, k) => {
      const a = document.createElement('a');
      a.href = `#${t.id}`; a.id = `q-opt-${k}`; a.setAttribute('role', 'option'); a.setAttribute('aria-selected', 'false');
      const b = document.createElement('b'); b.textContent = t.name;
      const s = document.createElement('span'); s.textContent = [t.en, t.sectionName].filter(Boolean).join(' · ');
      a.append(b, s);
      a.addEventListener('click', e => { e.preventDefault(); go(t); });
      box.appendChild(a);
    });
    box.hidden = false; input.setAttribute('aria-expanded', 'true'); setActive(hits.length ? 0 : -1);
  };
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim()) run(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setActive((active + 1) % hits.length); }
    else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setActive((active - 1 + hits.length) % hits.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (hits[active]) go(hits[active]); }
    else if (e.key === 'Escape') { if (!box.hidden) { e.stopPropagation(); close(); } else input.blur(); }
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('[data-search]')) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault(); input.focus();
  });
}

/* ---------- table of contents: current section ---------- */
{
  const links = $$('[data-toc] a');
  const map = new Map(links.map(a => [a.hash.slice(1), a]));
  const seen = new Map();
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => seen.set(e.target.id, e.isIntersecting));
    const current = [...map.keys()].find(id => seen.get(id));
    links.forEach(a => a.removeAttribute('aria-current'));
    const a = current && map.get(current);
    if (a) { a.setAttribute('aria-current', 'true'); scrollStrip(a.parentElement, a); }
  }, { rootMargin: '-40% 0px -55% 0px' });
  map.forEach((a, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}

/* ---------- deep links into hidden screen-state panels ---------- */
function openHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id && document.getElementById(id);
  if (!el) return;
  if (el.closest('.scr-panel')) { reveal(el); el.scrollIntoView({ block: 'start' }); }
}
addEventListener('hashchange', openHash);
openHash();
