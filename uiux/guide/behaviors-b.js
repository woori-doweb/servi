// Ported from Giting UI 메뉴판 component demos (MIT, (c) 2026 Giting (hanmariyang)) — github.com/hanmariyang/giting-skills plugins/ui-menu/components. See /uiux/guide/LICENSE-giting-ui-menu.txt.

// setTimeout that never fires after the render is discarded; pending ids are cleared on abort.
function timeouts(ctx) {
  const pending = new Set();
  ctx.signal.addEventListener('abort', () => { pending.forEach(clearTimeout); pending.clear(); }, { once: true });
  return (fn, ms) => {
    if (ctx.signal.aborted) return 0;
    const id = setTimeout(() => { pending.delete(id); if (!ctx.signal.aborted) fn(); }, ms);
    pending.add(id);
    return id;
  };
}

// requestAnimationFrame loop bound to the render's lifetime.
function rafLoop(ctx, fn) {
  let id = 0;
  const frame = (now) => {
    if (ctx.signal.aborted) return;
    fn(now);
    id = requestAnimationFrame(frame);
  };
  id = requestAnimationFrame(frame);
  ctx.signal.addEventListener('abort', () => cancelAnimationFrame(id), { once: true });
}

// IntersectionObserver bound to the render's lifetime.
function observe(ctx, cb, opts) {
  const io = new IntersectionObserver(cb, opts);
  ctx.signal.addEventListener('abort', () => io.disconnect(), { once: true });
  return io;
}

const scroller = (stage) => stage.querySelector('#sc') || stage;

// Reveal-once on intersection (fx-fade-in / fx-highlighter pattern).
function revealOnce(stage, ctx, selector, threshold) {
  const els = stage.querySelectorAll(selector);
  if (ctx.reduced) { els.forEach((el) => el.classList.add('in')); return; }
  const io = observe(ctx, (es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { root: scroller(stage), threshold });
  els.forEach((el) => io.observe(el));
}

export default {
  'fx-before-after'(stage, ctx) {
    const ba = stage.querySelector('#ba'), rg = stage.querySelector('#rg');
    if (!ba || !rg) return;
    const sync = () => ba.style.setProperty('--p', rg.value + '%');
    rg.addEventListener('input', sync, { signal: ctx.signal });
    rg.addEventListener('change', sync, { signal: ctx.signal });
    sync();
  },

  'fx-cursor-follower'(stage, ctx) {
    const st = stage.querySelector('#st'), dot = stage.querySelector('#dot');
    if (!st || !dot) return;
    // The dot is absolutely positioned inside #st, so coordinates are relative to #st.
    const local = (cx, cy) => {
      const b = st.getBoundingClientRect();
      return [cx - b.left - st.clientLeft + st.scrollLeft, cy - b.top - st.clientTop + st.scrollTop];
    };
    const center = () => [st.clientWidth / 2, st.clientHeight / 2];
    let [tx, ty] = center(), x = tx, y = ty, lastMove = -1e9;
    const t0 = performance.now();
    const place = () => { dot.style.transform = 'translate(' + x + 'px,' + y + 'px)'; };
    stage.addEventListener('pointermove', (e) => {
      [tx, ty] = local(e.clientX, e.clientY);
      lastMove = performance.now();
      if (ctx.reduced) { x = tx; y = ty; place(); }
    }, { signal: ctx.signal });
    if (ctx.reduced) {
      // No idle orbit and no easing: the dot sits where the pointer is (or centered).
      stage.addEventListener('pointerleave', () => { [x, y] = center(); place(); }, { signal: ctx.signal });
      place();
      return;
    }
    rafLoop(ctx, (now) => {
      // the idle orbit belongs to the auto demo; paused, off screen or taken over, the dot only follows real input
      if (now - lastMove > 1500 && ctx.auto()) {
        const a = (now - t0) / 1100, w = st.clientWidth, h = st.clientHeight;
        tx = w / 2 + Math.sin(a) * w * 0.3;
        ty = h / 2 + Math.sin(a * 2) * h * 0.22;
      }
      if (Math.abs(tx - x) + Math.abs(ty - y) < 0.2) return;
      x += (tx - x) * 0.12; y += (ty - y) * 0.12;
      place();
    });
    place();
  },

  'fx-exit-intent'(stage, ctx) {
    const pop = stage.querySelector('#pop'), top = stage.querySelector('#top');
    const ok = stage.querySelector('#ok'), no = stage.querySelector('#no');
    if (!pop) return;
    let shown = false;
    const setOpen = (open) => {
      pop.classList.toggle('on', open);
      pop.setAttribute('aria-hidden', open ? 'false' : 'true');
      pop.inert = !open;
    };
    setOpen(false);
    const show = () => {
      if (shown) return;
      shown = true;
      setOpen(true);
      if (ok) ok.focus({ preventScroll: true });
    };
    const hide = () => { if (pop.classList.contains('on')) setOpen(false); };
    // Pointer leaving the stage through its top edge.
    stage.addEventListener('pointerout', (e) => {
      if (e.relatedTarget && stage.contains(e.relatedTarget)) return;
      if (e.clientY <= stage.getBoundingClientRect().top + 8) show();
    }, { signal: ctx.signal });
    // Entering the top strip (also what the auto demo hovers).
    if (top) {
      for (const type of ['pointerenter', 'mouseenter', 'mouseover']) top.addEventListener(type, show, { signal: ctx.signal });
    }
    if (no) no.addEventListener('click', hide, { signal: ctx.signal });
    if (ok) ok.addEventListener('click', hide, { signal: ctx.signal });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); }, { signal: ctx.signal });
  },

  'fx-fade-in'(stage, ctx) {
    revealOnce(stage, ctx, '.cd', 0.25);
  },

  'fx-highlighter'(stage, ctx) {
    revealOnce(stage, ctx, '.mk', 1);
  },

  'fx-horizontal-scroll'(stage, ctx) {
    const sc = scroller(stage), tall = stage.querySelector('#tall'), row = stage.querySelector('#row');
    if (!tall || !row) return;
    // The original used the iframe width; here the visible width is the sticky viewport around the row.
    const view = row.parentElement || sc;
    const update = () => {
      const p = Math.min(1, Math.max(0, sc.scrollTop / ((tall.offsetHeight - sc.clientHeight) || 1)));
      row.style.transform = 'translateX(' + (-p * Math.max(0, row.scrollWidth - view.clientWidth)) + 'px)';
    };
    sc.addEventListener('scroll', update, { passive: true, signal: ctx.signal });
    update();
  },

  'fx-lazy-load'(stage, ctx) {
    const C = ['#c9d3f3', '#fbd3bf', '#2b2f4a', '#8ea1e6', '#e0733f', '#cfe8dc', '#3f56c4', '#f3c8a8', '#2f9a6a', '#d8d8e0', '#8e5bd6', '#fde2d2', '#17171b', '#aac0f0', '#f0a77f'];
    const gr = stage.querySelector('#gr');
    if (!gr) return;
    const later = timeouts(ctx);
    gr.replaceChildren();
    C.forEach((c) => {
      const d = document.createElement('div');
      d.className = 'im';
      const i = document.createElement('i');
      i.dataset.c = c;
      d.appendChild(i);
      gr.appendChild(d);
    });
    const io = observe(ctx, (es) => {
      es.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        later(() => {
          const i = e.target.firstChild;
          i.style.background = i.dataset.c;
          e.target.classList.add('ok');
        }, 500 + Math.random() * 500);
      });
    }, { root: scroller(stage), rootMargin: '0px 0px -20px 0px' });
    gr.querySelectorAll('.im').forEach((el) => io.observe(el));
  },

  'fx-magnetic'(stage, ctx) {
    const mg = stage.querySelector('#mg'), gh = stage.querySelector('#gh');
    if (!mg) return;
    const R = 110, S = 0.35;
    let dx = 0, dy = 0, lastMove = -1e9;
    const t0 = performance.now();
    const pull = (px, py) => {
      const b = mg.getBoundingClientRect(), cx = b.left + b.width / 2 - dx, cy = b.top + b.height / 2 - dy;
      const ddx = px - cx, ddy = py - cy, on = Math.hypot(ddx, ddy) < R && !ctx.reduced;
      dx = on ? ddx * S : 0; dy = on ? ddy * S : 0;
      mg.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    };
    stage.addEventListener('pointermove', (e) => {
      lastMove = performance.now();
      if (gh) gh.style.display = 'none';
      pull(e.clientX, e.clientY);
    }, { signal: ctx.signal });
    stage.addEventListener('pointerleave', () => { dx = dy = 0; mg.style.transform = ''; }, { signal: ctx.signal });
    if (!gh) return;
    if (ctx.reduced) { gh.style.display = 'none'; return; }
    // Ghost cursor orbit while the real pointer is idle. The ghost is absolutely positioned in the stage.
    rafLoop(ctx, (now) => {
      if (now - lastMove <= 1500) return;
      // the ghost orbit belongs to the auto demo; otherwise the button rests until a real pointer comes near
      if (!ctx.auto()) {
        if (gh.style.display !== 'none') { gh.style.display = 'none'; dx = dy = 0; mg.style.transform = ''; }
        return;
      }
      const a = (now - t0) / 900;
      const lx = stage.scrollLeft + stage.clientWidth / 2 + Math.cos(a) * 130;
      const ly = stage.scrollTop + stage.clientHeight / 2 - 12 + Math.sin(a) * 40;
      gh.style.display = '';
      gh.style.transform = 'translate(' + lx + 'px,' + ly + 'px)';
      const sb = stage.getBoundingClientRect();
      pull(sb.left + stage.clientLeft + lx - stage.scrollLeft, sb.top + stage.clientTop + ly - stage.scrollTop);
    });
  },

  'fx-page-transition'(stage, ctx) {
    const wp = stage.querySelector('#wp'), p1 = stage.querySelector('#p1'), p2 = stage.querySelector('#p2');
    const go = stage.querySelector('.go'), back = stage.querySelector('#back');
    if (!wp || !p1 || !p2) return;
    const later = timeouts(ctx);
    const swap = (from, to) => { from.hidden = true; to.hidden = false; };
    const run = (from, to) => {
      if (ctx.reduced) { swap(from, to); return; }
      wp.className = 'wipe in';
      later(() => { swap(from, to); wp.className = 'wipe in out'; }, 380);
      later(() => { wp.className = 'wipe'; }, 780);
    };
    if (go) go.addEventListener('click', (e) => { e.preventDefault(); run(p1, p2); }, { signal: ctx.signal });
    if (back) back.addEventListener('click', () => run(p2, p1), { signal: ctx.signal });
  },

  'fx-parallax'(stage, ctx) {
    if (ctx.reduced) return;
    const sc = scroller(stage), els = sc.querySelectorAll('[data-k]');
    sc.addEventListener('scroll', () => {
      const y = sc.scrollTop;
      els.forEach((el) => { el.style.transform = 'translateY(' + (y * el.dataset.k) + 'px)'; });
    }, { passive: true, signal: ctx.signal });
  },

  'fx-pin'(stage, ctx) {
    const sc = scroller(stage), tr = stage.querySelector('#tr');
    const no = stage.querySelector('#no'), tx = stage.querySelector('#tx'), pic = stage.querySelector('#pic');
    if (!tr) return;
    const S = [['01', '사진 한 장을 고른다', '#3f56c4'], ['02', '글 한 줄을 붙인다', '#e0733f'], ['03', '하루가 한 판이 된다', '#2f9a6a']];
    const dots = stage.querySelectorAll('.dots i');
    let last = -1;
    const update = () => {
      const p = sc.scrollTop / ((tr.offsetHeight - sc.clientHeight) || 1);
      const i = Math.min(2, Math.max(0, Math.floor(p * 3)));
      if (i === last) return;
      last = i;
      if (no) no.textContent = S[i][0];
      if (tx) tx.textContent = S[i][1];
      if (pic) pic.style.background = S[i][2];
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
    };
    sc.addEventListener('scroll', update, { passive: true, signal: ctx.signal });
    update();
  },

  'fx-preloader'(stage, ctx) {
    const ld = stage.querySelector('#ld'), n = stage.querySelector('#n'), lb = stage.querySelector('#lb');
    const again = stage.querySelector('#again');
    if (!ld || !n || !lb) return;
    const later = timeouts(ctx);
    let tm = 0, outTimer = 0;
    ctx.signal.addEventListener('abort', () => clearInterval(tm), { once: true });
    const set = (p) => { n.textContent = Math.floor(p) + '%'; lb.style.width = p + '%'; };
    const finish = () => { outTimer = later(() => ld.classList.add('out'), 250); };
    const run = () => {
      if (ctx.signal.aborted) return;
      clearInterval(tm);
      clearTimeout(outTimer);
      ld.classList.remove('out');
      // not live (paused, off screen, reduced motion): the finished page, without replaying the loader
      if (ctx.reduced || !ctx.live()) { set(100); finish(); return; }
      let p = 0;
      set(0);
      tm = setInterval(() => {
        if (ctx.signal.aborted) { clearInterval(tm); return; }
        p = Math.min(100, p + 3 + Math.random() * 9);
        set(p);
        if (p >= 100) { clearInterval(tm); finish(); }
      }, 90);
    };
    if (again) again.addEventListener('click', run, { signal: ctx.signal });
    run();
  },

  'fx-ripple'(stage, ctx) {
    const rp = stage.querySelector('#rp');
    if (!rp) return;
    const later = timeouts(ctx);
    rp.addEventListener('click', (e) => {
      if (ctx.reduced) return;
      const b = rp.getBoundingClientRect(), s = Math.max(b.width, b.height) * 2.2;
      const x = e.detail ? e.clientX - b.left : b.width / 2, y = e.detail ? e.clientY - b.top : b.height / 2;
      const w = document.createElement('span');
      w.className = 'w';
      w.style.width = s + 'px';
      w.style.height = s + 'px';
      w.style.left = (x - s / 2) + 'px';
      w.style.top = (y - s / 2) + 'px';
      rp.appendChild(w);
      later(() => w.remove(), 650);
    }, { signal: ctx.signal });
  },

  'fx-scroll-progress'(stage, ctx) {
    const sc = scroller(stage), pr = stage.querySelector('#pr');
    if (!pr) return;
    const update = () => {
      const p = sc.scrollTop / ((sc.scrollHeight - sc.clientHeight) || 1);
      pr.style.transform = 'scaleX(' + p + ')';
      pr.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    };
    sc.addEventListener('scroll', update, { passive: true, signal: ctx.signal });
    update();
  },

  'fx-smooth-scroll'(stage, ctx) {
    const sc = scroller(stage), up = stage.querySelector('#up');
    // 'instant' overrides the component's CSS scroll-behavior: smooth when motion is reduced.
    const behavior = ctx.reduced ? 'instant' : 'smooth';
    stage.querySelectorAll('.nv a').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const href = a.getAttribute('href') || '';
        const t = href.length > 1 ? stage.querySelector('#' + CSS.escape(href.slice(1))) : null;
        if (!t) return;
        const top = t.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientTop + sc.scrollTop - 38;
        sc.scrollTo({ top, behavior });
      }, { signal: ctx.signal });
    });
    if (up) up.addEventListener('click', () => sc.scrollTo({ top: 0, behavior }), { signal: ctx.signal });
  },

  'fx-sticky-header'(stage, ctx) {
    const sc = scroller(stage), hd = stage.querySelector('#hd');
    if (!hd) return;
    const update = () => hd.classList.toggle('on', sc.scrollTop > 4);
    sc.addEventListener('scroll', update, { passive: true, signal: ctx.signal });
    update();
  },

  'fx-typewriter'(stage, ctx) {
    const W = ['걷기', '읽기', '쓰기'], el = stage.querySelector('#w');
    if (!el) return;
    if (ctx.reduced) { el.textContent = W[0]; return; }
    const later = timeouts(ctx);
    let wi = 0, ci = 0, del = false;
    const tick = () => {
      // paused or off screen: hold the current text; an empty slot shows the whole first word
      if (!ctx.live()) {
        if (ci === 0 && !del) { ci = W[wi].length; del = true; el.textContent = W[wi]; }
        later(tick, 300);
        return;
      }
      const w = W[wi];
      ci += del ? -1 : 1;
      el.textContent = w.slice(0, ci);
      let d = del ? 70 : 150;
      if (!del && ci === w.length) { del = true; d = 1300; }
      else if (del && ci === 0) { del = false; wi = (wi + 1) % W.length; d = 350; }
      later(tick, d);
    };
    tick();
  },

  'infinite-scroll'(stage, ctx) {
    const sc = scroller(stage);
    sc.addEventListener('scroll', () => {
      if (sc.scrollTop + sc.clientHeight > sc.scrollHeight - 30) {
        const b = document.createElement('div');
        b.className = 'bar';
        b.style.width = (60 + Math.random() * 30) + '%';
        sc.insertBefore(b, sc.querySelector('.ld'));
      }
    }, { passive: true, signal: ctx.signal });
  },
};
