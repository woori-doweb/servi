// UI/UX 팁 — UI 부품 사전: category filter, counts, and the live demo of every card.
// Without JavaScript every card is listed (text only); with it, cards are filtered and each demo mounts when it
// comes near the screen and plays only while visible.
import { onReveal, keepView } from './nav.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function initCatalog(root) {
  const chips = $$('[data-filter]', root);
  const cards = $$('.ui-card', root);
  const groups = $$('.ui-group', root);
  const count = $('[data-ui-count]', root);
  const empty = $('[data-ui-empty]', root);
  const allBtn = $('[data-demo-all]', root);
  const total = cards.length;
  const top = cards.filter(c => c.dataset.rank === '1');
  $('[data-filter="top"] [data-n]', root).textContent = String(top.length);
  root.classList.add('is-enhanced');

  let filter = 'top';
  function apply(f, announce = true) {
    filter = f;
    chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.filter === f)));
    let shown = 0;
    cards.forEach(c => {
      const on = f === 'all' || (f === 'top' ? c.dataset.rank === '1' : c.dataset.cat === f);
      c.hidden = !on;
      if (on) shown += 1;
    });
    groups.forEach(g => { g.hidden = !$$('.ui-card', g).some(c => !c.hidden); });
    const label = f === 'all' ? '전체' : f === 'top' ? '먼저 볼 것' : chips.find(c => c.dataset.filter === f).firstChild.textContent.trim();
    if (announce) count.textContent = `${label} ${shown}개 표시 · 전체 ${total}개`;
    empty.hidden = shown > 0;
    if (!shown) empty.textContent = '이 분류에 해당하는 항목이 없습니다. ‘전체’를 눌러 모두 보세요.';
  }
  chips.forEach(c => c.addEventListener('click', () => apply(c.dataset.filter)));
  apply('top', false);
  count.textContent = `먼저 볼 것 ${top.length}개 표시 · 전체 ${total}개 (분류 12개) — 위 분류를 누르면 바뀝니다`;
  // a link or search result pointing at a filtered-out card switches to that card's category
  onReveal(el => {
    const card = el.closest('.ui-card');
    if (card) { if (card.hidden) apply(card.dataset.cat); return; }
    const grp = el.closest('.ui-group');
    if (grp && grp.hidden) apply(grp.dataset.group);
  });
  keepView('catalog', () => filter, f => { if (f !== filter) apply(f); });

  /* ---------- demos ---------- */
  let mods = null;
  const load = () => (mods ||= Promise.all([import('./stage.js'), import('./demos.js'), import('./behaviors-a.js'), import('./behaviors-b.js'), import('./behaviors-c.js')])
    .then(([stage, demos, a, b, c]) => ({ Stage: stage.Stage, demos: demos.default, behaviors: { ...a.default, ...b.default, ...c.default } })));
  const stages = new Set();
  let allOn = !reduced.matches;

  function sync(st) {
    const btn = st.btn;
    const on = st.running;
    btn.hidden = false;
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('[data-label]').textContent = on ? '시연 멈춤' : st.taken ? '자동 시연 다시' : '시연 보기';
  }
  async function mount(host) {
    const { Stage, demos, behaviors } = await load();
    const id = host.dataset.c;
    const card = host.closest('.ui-card');
    const btn = $('[data-demo-toggle]', card);
    const st = new Stage(host, demos[id], behaviors[id], { onState: s => s.btn && sync(s) });
    st.btn = btn;
    if (!allOn) st.setPlaying(false);
    sync(st);
    btn.addEventListener('click', () => st.setPlaying(!st.running));
    stages.add(st);
  }
  const near = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    near.unobserve(e.target);
    mount(e.target).catch(() => { e.target.closest('.ui-demo').classList.add('failed'); });
  }), { rootMargin: '600px 0px' });
  $$('.demo-host', root).forEach(h => near.observe(h));

  if (allBtn) {
    const syncAll = () => {
      allBtn.setAttribute('aria-pressed', String(!allOn));
      allBtn.querySelector('[data-label]').textContent = allOn ? '모든 시연 멈춤' : '모든 시연 다시 재생';
    };
    allBtn.hidden = false;
    syncAll();
    allBtn.addEventListener('click', () => {
      allOn = !allOn;
      stages.forEach(st => st.setPlaying(allOn));
      syncAll();
    });
  }
  return { apply };
}
