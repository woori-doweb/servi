// UI/UX 팁 — the search box in the sticky bar (combobox). Same index and ranking as the helper chat.
import INDEX from './index.js';
import { prepare, search, fallback } from './search.js';
import { goTo } from './nav.js';

export const prepared = prepare(INDEX);
const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
export function whyText(h) { return h.why ? `${h.why.label}: ${h.why.text}` : ''; }

export function initFinder(box) {
  const input = $('#q', box), list = $('#q-results', box), status = $('[data-q-status]', box);
  let hits = [], active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const go = h => { close(); goTo(h.entry.href); };
  // scroll only the result list; scrollIntoView would also move the page under the sticky bar
  const keepInList = o => {
    const l = list.getBoundingClientRect(), r = o.getBoundingClientRect();
    if (r.top < l.top) list.scrollTop -= l.top - r.top;
    else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
  };
  const setActive = k => {
    active = k;
    list.querySelectorAll('[role="option"]').forEach((a, j) => a.setAttribute('aria-selected', String(j === k)));
    if (k >= 0) { input.setAttribute('aria-activedescendant', `q-opt-${k}`); keepInList($(`#q-opt-${k}`)); }
    else input.removeAttribute('aria-activedescendant');
  };
  const run = () => {
    const raw = input.value.trim();
    if (!raw) { close(); status.textContent = ''; return; }
    hits = search(prepared, raw, { limit: 8 });
    list.replaceChildren();
    if (!hits.length) {
      const fb = fallback(prepared, raw);
      const p = el('div', 'empty');
      p.append(el('p', null, `‘${raw}’에 맞는 항목을 찾지 못했습니다. 생김새나 하고 싶은 일을 다르게 적어 보세요(예: ‘누르면 아래로 펼쳐지는 메뉴’).`));
      const row = el('p', 'alt');
      row.append(el('span', null, '이런 것부터 보세요: '));
      fb.starts.forEach(e => { const a = el('a', null, e.title); a.href = e.href; a.addEventListener('click', ev => { ev.preventDefault(); close(); goTo(e.href); }); row.append(a); });
      p.append(row);
      list.append(p);
      status.textContent = `‘${raw}’ 검색 결과 없음`;
    } else status.textContent = `검색 결과 ${hits.length}개. 위아래 화살표로 고르고 Enter로 이동합니다.`;
    hits.forEach((h, k) => {
      const a = el('a', 'opt');
      a.href = h.entry.href; a.id = `q-opt-${k}`; a.setAttribute('role', 'option'); a.setAttribute('aria-selected', 'false');
      const top = el('span', 'o-top');
      top.append(el('b', null, h.entry.title), el('span', 'o-en', h.entry.en), el('span', 'o-cat', h.entry.catLabel));
      a.append(top, el('span', 'o-desc', h.entry.desc), el('span', 'o-why', whyText(h)));
      a.addEventListener('click', e => { e.preventDefault(); go(h); });
      list.append(a);
    });
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); setActive(hits.length ? 0 : -1);
  };
  input.addEventListener('input', run);
  input.addEventListener('focus', () => { if (input.value.trim()) run(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setActive((active + 1) % hits.length); }
    else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setActive((active - 1 + hits.length) % hits.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (hits[active]) go(hits[active]); }
    else if (e.key === 'Escape') { if (!list.hidden) { e.stopPropagation(); close(); } else input.blur(); }
  });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('[data-search]')) close(); });
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault(); input.focus({ preventScroll: true });
  });
}
