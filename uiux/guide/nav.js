// UI/UX 팁 — in-page navigation shared by the search box, the helper chat and the catalog links.
// Reveals content hidden by a filter or a tab, scrolls it under the sticky bar, moves focus to its heading and
// adds a history entry so the browser's back button returns to where the reader was.

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const revealers = [];
export const onReveal = fn => revealers.push(fn);

// parts of the page that a jump may change (the catalog filter) save and restore their view with the history entry
const keepers = [];
export const keepView = (key, save, restore) => keepers.push({ key, save, restore });
function snapshot() {
  const v = { y: Math.round(scrollY) };
  keepers.forEach(k => { v[k.key] = k.save(); });
  return v;
}

function reveal(el) { revealers.forEach(fn => fn(el)); }
function headingOf(el) { return el.matches('h1, h2, h3, h4') ? el : el.querySelector('h2, h3, h4') || el; }

export function goTo(href, { push = true } = {}) {
  const id = decodeURIComponent(href.replace(/^.*#/, ''));
  const el = id && document.getElementById(id);
  if (!el) return false;
  // remember the view as the reader leaves it, before revealing changes the filter
  if (push && location.hash !== `#${id}`) history.replaceState({ ...(history.state || {}), view: snapshot() }, '', location.href);
  reveal(el);
  if (push && location.hash !== `#${id}`) history.pushState({ uiux: id }, '', `#${id}`);
  // focus first: while focus is in the sticky bar the page drops its scroll padding (uiux.css)
  const h = headingOf(el);
  if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
  h.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  return true;
}

// links to page anchors that may sit behind a filter or a closed tab
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.closest('.stage')) return;
  const id = decodeURIComponent(a.hash.slice(1));
  const el = id && document.getElementById(id);
  if (!el || el.matches('section.section')) return; // plain section links keep the browser's own jump
  e.preventDefault();
  goTo(a.hash);
});

// opening the page at #id, or going back/forward between entries
function fromLocation() {
  const id = decodeURIComponent(location.hash.slice(1));
  const el = id && document.getElementById(id);
  if (el) { reveal(el); el.scrollIntoView({ block: 'start' }); }
}
// back/forward: put back the filter and scroll position saved when the reader left that entry
addEventListener('popstate', e => {
  const v = e.state && e.state.view;
  if (!v) { const id = location.hash.slice(1); const el = id && document.getElementById(decodeURIComponent(id)); if (el) reveal(el); return; }
  keepers.forEach(k => { if (k.key in v) k.restore(v[k.key]); });
  scrollTo(0, v.y);
  requestAnimationFrame(() => scrollTo(0, v.y)); // after the browser's own restoration, which ignores the filter
});
addEventListener('hashchange', () => { if (!(history.state && history.state.view)) fromLocation(); });
export const openFromLocation = fromLocation;
