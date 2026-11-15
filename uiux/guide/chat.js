// UI/UX 팁 — the helper in the corner: a chat-style front end for the same search the sticky bar uses.
// It is not an AI and sends nothing anywhere: questions are matched against this page's index in the browser and
// are not stored. Answers link to the matching card or section.
import { search, fallback, EXAMPLES } from './search.js';
import { prepared, whyText } from './finder.js';
import { goTo } from './nav.js';

const $ = (sel, root = document) => root.querySelector(sel);
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

export function initChat(root) {
  const fab = $('[data-chat-open]', root), panel = $('[data-chat-panel]', root), log = $('[data-chat-log]', root);
  const form = $('[data-chat-form]', root), input = $('[data-chat-input]', root), closeBtn = $('[data-chat-close]', root);
  const total = prepared.length;
  $('[data-chat-total]', root).textContent = String(total);
  fab.hidden = false;

  function say(who, nodes) {
    const m = el('div', `msg ${who}`);
    m.append(...nodes);
    log.append(m);
    // keep the start of a long answer in view (small screens, 200% zoom); short ones just scroll to the end
    const over = m.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
    log.scrollTop = m.offsetHeight > log.clientHeight - 16 ? log.scrollTop + over : log.scrollHeight;
    return m;
  }
  function link(entry, label, cls = 'go') {
    const a = el('a', cls, label);
    a.href = entry.href;
    a.addEventListener('click', e => { e.preventDefault(); close(false); goTo(entry.href); });
    return a;
  }
  function examples(list = EXAMPLES) {
    const row = el('div', 'ex');
    list.forEach(q => { const b = el('button', 'ex-q', q); b.type = 'button'; b.addEventListener('click', () => ask(q)); row.append(b); });
    return row;
  }
  function ask(q) {
    q = q.trim();
    if (!q) return;
    say('me', [el('p', null, q)]);
    const hits = search(prepared, q, { limit: 5 });
    if (!hits.length) {
      const fb = fallback(prepared, q);
      const p = el('p', null, `이 페이지에서 ‘${q}’에 맞는 항목을 찾지 못했습니다. 화면에서 본 생김새나 하려는 일을 적어 주시면 더 잘 찾습니다.`);
      const alt = el('p', 'alt', '먼저 볼 만한 것: ');
      fb.starts.slice(0, 4).forEach(e => alt.append(link(e, e.title, 'chip-link')));
      say('bot', [p, alt, el('p', 'hint', '이렇게 물어보세요:'), examples(['누르면 아래로 펼쳐지는 메뉴', '저장하면 잠깐 뜨는 알림', '입력칸 아래 빨간 글씨'])]);
      return;
    }
    const [best, ...rest] = hits;
    const e = best.entry;
    const head = el('p', 'ans');
    head.append('가장 가까운 항목은 ', el('b', null, `${e.title}${e.en ? ` (${e.en})` : ''}`), '입니다.');
    const nodes = [head, el('p', 'desc', e.desc), el('p', 'why', `찾은 근거 · ${whyText(best)} · 분류: ${e.catLabel}`), link(e, `${e.title} 보러 가기`)];
    if (e.more) nodes.push(link({ href: e.more }, '상태 설명 자세히', 'go sub'));
    const close2 = rest.filter(h => h.score >= best.score * 0.7).slice(0, 3);
    if (close2.length) {
      const alt = el('p', 'alt', '혹시 이것인가요? ');
      close2.forEach(h => alt.append(link(h.entry, h.entry.title, 'chip-link')));
      nodes.push(alt);
    }
    say('bot', nodes);
  }

  let lastFocus = null;
  function open() {
    lastFocus = document.activeElement;
    panel.hidden = false;
    fab.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('chat-open');
    if (!log.childElementCount) {
      say('bot', [el('p', null, '찾는 화면 요소를 평소 말로 적어 보세요. 이름을 몰라도 생김새나 상황으로 찾습니다.'), examples()]);
    }
    input.focus();
  }
  function close(restore = true) {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('chat-open');
    if (restore) fab.focus();
  }
  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  closeBtn.addEventListener('click', () => close());
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  form.addEventListener('submit', e => { e.preventDefault(); const q = input.value; input.value = ''; ask(q); });

  // keep the button above the cookie banner while it is shown
  const watchBanner = () => {
    const banner = document.querySelector('.consent');
    if (!banner) return;
    new ResizeObserver(() => document.documentElement.style.setProperty('--consent-h', `${banner.hidden ? 0 : banner.offsetHeight}px`)).observe(banner);
    new MutationObserver(() => document.documentElement.style.setProperty('--consent-h', `${banner.hidden ? 0 : banner.offsetHeight}px`)).observe(banner, { attributes: true, attributeFilter: ['hidden'] });
  };
  setTimeout(watchBanner, 0);
  return { open, close, ask };
}
