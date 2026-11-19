// servi.im — today's visitor count in the footer.
// The web server counts distinct visitors of servi.im from its access log every 5 minutes
// (scripts/visitor_count.py) and serves the total at /visitors.json. No cookie, no storage, nothing sent.
// The count stays hidden when the file is missing (local preview) or is not for today in Korea.

const el = document.querySelector('[data-visitors]');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()); // YYYY-MM-DD

if (el) {
  fetch('/visitors.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d || d.date !== today || !Number.isInteger(d.today)) return;
      el.textContent = ` · 오늘 방문자 ${d.today.toLocaleString('ko-KR')}명`;
      el.hidden = false;
    })
    .catch(() => {});
}
