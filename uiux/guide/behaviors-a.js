// Ported from Giting UI 메뉴판 component demos (MIT, (c) 2026 Giting (hanmariyang)) — github.com/hanmariyang/giting-skills plugins/ui-menu/components. See /uiux/guide/LICENSE-giting-ui-menu.txt.

// Opens a dialog that is modal in the original inside the stage: non-modal show() plus the
// stage dimming class, Escape to close, and optional backdrop (stage dim layer) click to close.
function wireModal(stage, dlg, signal, { backdropClose = false, anyClickClose = false } = {}) {
  dlg.addEventListener('close', () => dlg.classList.remove('uim-modal'), { signal });
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); dlg.close(); }
  }, { signal });
  if (anyClickClose) {
    dlg.addEventListener('click', () => dlg.close(), { signal });
  } else if (backdropClose) {
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }, { signal });
  }
  if (backdropClose || anyClickClose) {
    // The stage's dim layer is a pseudo-element of the stage, so its clicks target the stage itself.
    stage.addEventListener('click', e => { if (e.target === stage && dlg.open) dlg.close(); }, { signal });
  }
  return () => {
    if (dlg.open) return;
    dlg.classList.add('uim-modal');
    dlg.show();
    const root = stage.getRootNode();
    if (!dlg.contains(root.activeElement)) {
      if (!dlg.hasAttribute('tabindex')) dlg.tabIndex = -1;
      dlg.focus();
    }
  };
}

export default {
  'banner'(stage, ctx) {
    const btn = stage.querySelector('.bn2 button');
    if (btn) btn.addEventListener('click', () => btn.parentNode.remove(), { signal: ctx.signal });
  },

  'button-group'(stage, ctx) {
    const btns = [...stage.querySelectorAll('.bg button')];
    const sync = sel => btns.forEach(x => {
      x.classList.toggle('on', x === sel);
      x.setAttribute('aria-pressed', String(x === sel));
    });
    sync(btns.find(b => b.classList.contains('on')) || null);
    btns.forEach(b => b.addEventListener('click', () => sync(b), { signal: ctx.signal }));
  },

  'carousel'(stage, ctx) {
    const tr = stage.querySelector('#tr');
    const dt = stage.querySelectorAll('#dt i');
    if (!tr) return;
    const idx = () => (tr.clientWidth ? Math.round(tr.scrollLeft / tr.clientWidth) : 0);
    const go = d => tr.scrollTo({
      left: Math.min(2, Math.max(0, idx() + d)) * tr.clientWidth,
      behavior: ctx.reduced ? 'auto' : 'smooth',
    });
    const prev = stage.querySelector('.nv [aria-label="이전"]');
    const next = stage.querySelector('.nv [aria-label="다음"]');
    if (prev) prev.addEventListener('click', () => go(-1), { signal: ctx.signal });
    if (next) next.addEventListener('click', () => go(1), { signal: ctx.signal });
    tr.addEventListener('scroll', () => {
      const i = idx();
      dt.forEach((el, j) => el.classList.toggle('on', j === i));
    }, { signal: ctx.signal });
  },

  'chip'(stage, ctx) {
    stage.querySelectorAll('.ch button').forEach(c => c.addEventListener('click', () =>
      c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true')), { signal: ctx.signal }));
  },

  'code-block'(stage, ctx) {
    const btn = stage.querySelector('.cb .bar2 button');
    const pre = stage.querySelector('.cb pre');
    if (!btn) return;
    btn.addEventListener('click', () => {
      try {
        const p = navigator.clipboard && navigator.clipboard.writeText(pre ? pre.textContent : '');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) {
        // Clipboard unavailable (permissions, insecure context): the copied feedback still shows.
      }
      btn.textContent = '복사됨';
    }, { signal: ctx.signal });
  },

  'color-picker'(stage, ctx) {
    const HEX = ['#17171B', '#E1785C', '#2E6B4F', '#8A7A1E', '#4A6B8A'];
    const btns = [...stage.querySelectorAll('.cp button')];
    const out = stage.querySelector('#hex');
    btns.forEach((b, i) => {
      if (!HEX[i]) return;
      b.setAttribute('aria-label', HEX[i]);
      b.setAttribute('aria-pressed', String(b.classList.contains('on')));
      b.addEventListener('click', () => {
        btns.forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('on');
        b.setAttribute('aria-pressed', 'true');
        if (out) out.textContent = HEX[i];
      }, { signal: ctx.signal });
    });
  },

  'confirmation'(stage, ctx) {
    const dlg = stage.querySelector('#c');
    const opener = stage.querySelector('.oc');
    if (!dlg) return;
    const open = wireModal(stage, dlg, ctx.signal);
    if (opener) opener.addEventListener('click', open, { signal: ctx.signal });
    dlg.querySelectorAll('.stay, .go2').forEach(b =>
      b.addEventListener('click', () => b.closest('dialog').close(), { signal: ctx.signal }));
  },

  'cookie-banner'(stage, ctx) {
    stage.querySelectorAll('.cbn .no, .cbn .yes').forEach(b =>
      b.addEventListener('click', () => b.closest('.cbn').remove(), { signal: ctx.signal }));
  },

  'coverflow'(stage, ctx) {
    const CF = [['새벽 세 시', '#2F3A56'], ['여름 끝', '#C2643B'], ['느린 산책', '#5E7A55'], ['도시 소음', '#3B3B44'], ['물결', '#2F6E86'], ['오래된 사진', '#8A6A4A'], ['첫눈', '#7B86A3']];
    const cf = stage.querySelector('#cf');
    const cfT = stage.querySelector('#cfT');
    if (!cf) return;
    const signal = ctx.signal;
    let cfI = 3;
    let cfX = null;
    let cfMoved = false;
    const cvs = CF.map(([t, c], i) => {
      const b = document.createElement('button');
      b.className = 'cv';
      b.textContent = t;
      b.dataset.i = i;
      b.tabIndex = -1;
      b.style.background = c;
      b.setAttribute('aria-label', (i + 1) + ' / ' + CF.length + ' ' + t);
      b.addEventListener('click', () => { if (!cfMoved) cfGo(i); }, { signal });
      cf.appendChild(b);
      return b;
    });
    function cfGo(n) {
      cfI = Math.max(0, Math.min(CF.length - 1, n));
      cvs.forEach((b, i) => {
        const o = i - cfI, a = Math.abs(o), s = Math.sign(o);
        const x = o === 0 ? 0 : s * (58 + (a - 1) * 24);
        b.style.transform = 'translateX(' + x + 'px) translateZ(' + (o === 0 ? 30 : -70) + 'px) rotateY(' + (-s * 50) + 'deg)';
        b.style.zIndex = String(20 - a);
        b.style.opacity = a > 3 ? '0' : '1';
        b.style.filter = o === 0 ? 'none' : 'brightness(' + (1 - a * 0.12) + ')';
        b.setAttribute('aria-current', o === 0 ? 'true' : 'false');
      });
      if (cfT) cfT.textContent = (cfI + 1) + ' / ' + CF.length + ' · ' + CF[cfI][0];
    }
    const prev = stage.querySelector('.cfnav [aria-label="이전"]');
    const next = stage.querySelector('.cfnav [aria-label="다음"]');
    if (prev) prev.addEventListener('click', () => cfGo(cfI - 1), { signal });
    if (next) next.addEventListener('click', () => cfGo(cfI + 1), { signal });
    cf.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { cfGo(cfI - 1); e.preventDefault(); }
      if (e.key === 'ArrowRight') { cfGo(cfI + 1); e.preventDefault(); }
    }, { signal });
    cf.addEventListener('pointerdown', e => { cfX = e.clientX; cfMoved = false; }, { signal });
    window.addEventListener('pointermove', e => {
      if (cfX === null) return;
      const d = e.clientX - cfX;
      if (Math.abs(d) > 40) { cfGo(cfI - Math.sign(d)); cfX = e.clientX; cfMoved = true; }
    }, { signal });
    const release = () => {
      cfX = null;
      setTimeout(() => { if (!signal.aborted) cfMoved = false; });
    };
    window.addEventListener('pointerup', release, { signal });
    window.addEventListener('pointercancel', release, { signal });
    cfGo(cfI);
  },

  'drag-drop'(stage, ctx) {
    const it = stage.querySelector('#it');
    const sl = stage.querySelector('#sl');
    if (!it || !sl) return;
    const signal = ctx.signal;
    let done = false;
    sl.setAttribute('aria-live', 'polite');
    it.tabIndex = 0;
    it.setAttribute('role', 'button');
    it.setAttribute('aria-label', '옮길 항목 · Enter나 Space로 놓기 칸에 놓기');

    function drop() {
      if (done) return;
      done = true;
      sl.textContent = '놓았어요 ✓';
      sl.classList.remove('over');
      it.remove();
    }

    // Original HTML5 drag and drop (native mouse drag and the engine's synthetic DragEvents).
    it.addEventListener('dragstart', e => {
      cancelPointer();
      if (e.dataTransfer) e.dataTransfer.setData('text', 'x');
    }, { signal });
    sl.addEventListener('dragenter', e => { e.preventDefault(); sl.classList.add('over'); }, { signal });
    sl.addEventListener('dragover', e => { e.preventDefault(); sl.classList.add('over'); }, { signal });
    sl.addEventListener('dragleave', () => sl.classList.remove('over'), { signal });
    sl.addEventListener('drop', e => { e.preventDefault(); drop(); }, { signal });

    // Pointer drag (touch, pen, and mouse where native drag does not start).
    let start = null;
    let moving = false;
    it.style.touchAction = 'none';
    const overSlot = (x, y) => {
      const r = sl.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    function cancelPointer() {
      start = null;
      moving = false;
      it.style.transform = '';
      it.style.position = '';
      it.style.zIndex = '';
      if (!done) sl.classList.remove('over');
    }
    it.addEventListener('pointerdown', e => {
      if (done || (e.pointerType === 'mouse' && e.button !== 0)) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY };
      moving = false;
    }, { signal });
    window.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!moving && Math.hypot(dx, dy) < 4) return;
      moving = true;
      it.style.position = 'relative';
      it.style.zIndex = '2';
      it.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
      sl.classList.toggle('over', overSlot(e.clientX, e.clientY));
    }, { signal });
    window.addEventListener('pointerup', e => {
      if (!start || e.pointerId !== start.id) return;
      const hit = moving && overSlot(e.clientX, e.clientY);
      cancelPointer();
      if (hit) drop();
    }, { signal });
    window.addEventListener('pointercancel', e => {
      if (start && e.pointerId === start.id) cancelPointer();
    }, { signal });

    // Keyboard: Enter/Space moves the item into the drop zone.
    it.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        drop();
        sl.tabIndex = -1;
        sl.focus();
      }
    }, { signal });
  },

  'drawer'(stage, ctx) {
    const dlg = stage.querySelector('#d');
    const opener = stage.querySelector('.op');
    if (!dlg) return;
    const open = wireModal(stage, dlg, ctx.signal, { backdropClose: true });
    if (opener) opener.addEventListener('click', open, { signal: ctx.signal });
  },

  'dropdown'(stage, ctx) {
    const dd = stage.querySelector('.dd');
    const btn = stage.querySelector('.dd [aria-haspopup="menu"]');
    const mn = stage.querySelector('.mn');
    if (!dd || !btn || !mn) return;
    const signal = ctx.signal;
    const close = () => { mn.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', () => {
      mn.hidden = !mn.hidden;
      btn.setAttribute('aria-expanded', String(!mn.hidden));
    }, { signal });
    // Outside click closes; composedPath sees through the shadow root retargeting.
    document.addEventListener('click', e => {
      if (!e.composedPath().includes(dd)) close();
    }, { signal });
    dd.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !mn.hidden) { close(); btn.focus(); }
    }, { signal });
  },

  'form'(stage, ctx) {
    const fm = stage.querySelector('form.fm');
    if (!fm) return;
    fm.addEventListener('submit', e => {
      e.preventDefault();
      const b = fm.querySelector('button');
      if (b) b.textContent = '보냈어요 ✓';
    }, { signal: ctx.signal });
  },

  'lightbox'(stage, ctx) {
    const dlg = stage.querySelector('#lb');
    const opener = stage.querySelector('.th2');
    if (!dlg) return;
    const open = wireModal(stage, dlg, ctx.signal, { anyClickClose: true });
    if (opener) opener.addEventListener('click', open, { signal: ctx.signal });
  },

  'load-more'(stage, ctx) {
    const btn = stage.querySelector('#lm button');
    if (!btn) return;
    btn.addEventListener('click', () => {
      for (let i = 0; i < 2; i++) {
        const b = document.createElement('div');
        b.className = 'bar';
        b.style.width = (60 + Math.random() * 30) + '%';
        btn.parentNode.insertBefore(b, btn);
      }
    }, { signal: ctx.signal });
  },

  'modal'(stage, ctx) {
    const dlg = stage.querySelector('#m');
    const opener = stage.querySelector('.om');
    if (!dlg) return;
    const open = wireModal(stage, dlg, ctx.signal, { backdropClose: true });
    if (opener) opener.addEventListener('click', open, { signal: ctx.signal });
    dlg.querySelectorAll('.ac2 button').forEach(b =>
      b.addEventListener('click', () => b.closest('dialog').close(), { signal: ctx.signal }));
  },

  'number-stepper'(stage, ctx) {
    const ns = stage.querySelector('.ns');
    if (!ns) return;
    const o = ns.querySelector('output');
    const btns = ns.querySelectorAll('button');
    if (!o || btns.length < 2) return;
    o.setAttribute('aria-live', 'polite');
    btns[0].setAttribute('aria-label', '빼기');
    btns[btns.length - 1].setAttribute('aria-label', '더하기');
    btns[0].addEventListener('click', () => { o.value = String(Math.max(0, +o.value - 1)); }, { signal: ctx.signal });
    btns[btns.length - 1].addEventListener('click', () => { o.value = String(+o.value + 1); }, { signal: ctx.signal });
  },

  'otp-input'(stage, ctx) {
    const all = [...stage.querySelectorAll('.otp input')];
    all.forEach((el, i) => {
      el.addEventListener('input', () => { if (el.value && all[i + 1]) all[i + 1].focus(); }, { signal: ctx.signal });
      el.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && !el.value && all[i - 1]) all[i - 1].focus();
      }, { signal: ctx.signal });
    });
  },

  'popover'(stage, ctx) {
    const btn = stage.querySelector('.pv > button');
    const pop = stage.querySelector('.pv .pop');
    if (!btn || !pop) return;
    btn.setAttribute('aria-expanded', String(!pop.hidden));
    btn.addEventListener('click', () => {
      pop.hidden = !pop.hidden;
      btn.setAttribute('aria-expanded', String(!pop.hidden));
    }, { signal: ctx.signal });
  },

  'progress-bar'(stage, ctx) {
    const fl = stage.querySelector('#fl');
    const pv = stage.querySelector('#pv2');
    const bar = stage.querySelector('[role="progressbar"]');
    const label = stage.querySelector('.top2 span');
    const note = stage.querySelector('.pr2 small');
    if (!fl || !pv) return;
    if (bar) { bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); }
    // the note follows the value: 68% = about 12 s left (the original's starting pair), 100% = done
    const set = v => {
      fl.style.width = v + '%';
      pv.textContent = v + '%';
      if (bar) bar.setAttribute('aria-valuenow', String(v));
      if (label) label.textContent = v >= 100 ? '업로드 완료' : '업로드 중';
      if (note) note.textContent = v >= 100 ? '모두 올렸어요' : `약 ${Math.max(1, Math.round((100 - v) * 0.375))}초 남았어요`;
    };
    let v = 68;
    set(v);
    // advance only while the demo plays: paused, reduced motion (until 시연 보기) or taken over = no motion
    const host = stage.getRootNode().host;
    const t = setInterval(() => {
      if (ctx.signal.aborted) { clearInterval(t); return; }
      if (!host || host.dataset.auto !== '1') return;
      v = v >= 100 ? 20 : v + 4;
      set(v);
    }, 700);
    ctx.signal.addEventListener('abort', () => clearInterval(t), { once: true });
  },

  'rating'(stage, ctx) {
    const st = stage.querySelector('#st');
    if (!st) return;
    const all = st.querySelectorAll('span');
    all.forEach((s, i) => s.addEventListener('click', () => {
      all.forEach((x, j) => { x.className = j <= i ? 'on' : 'off'; });
      const b = s.closest('.rt').querySelector('b');
      if (b) b.textContent = (i + 1) + '.0';
      st.setAttribute('aria-label', '별점 ' + (i + 1) + '점');
    }, { signal: ctx.signal }));
  },

  'slider'(stage, ctx) {
    const r = stage.querySelector('.sd input[type="range"]');
    const v = stage.querySelector('#v');
    if (!r || !v) return;
    r.addEventListener('input', () => { v.textContent = r.value + '만원'; }, { signal: ctx.signal });
  },

  'state-selected'(stage, ctx) {
    const btns = [...stage.querySelectorAll('.s6 button')];
    btns.forEach(b => b.addEventListener('click', () => {
      btns.forEach(x => {
        const on = x === b;
        x.classList.toggle('on3', on);
        x.setAttribute('aria-selected', String(on));
        x.textContent = x.textContent.replace(' ✓', '') + (on ? ' ✓' : '');
      });
    }, { signal: ctx.signal }));
  },

  'submit'(stage, ctx) {
    const btn = stage.querySelector('.sm button');
    if (!btn) return;
    const done = btn.nextElementSibling;
    if (done) done.setAttribute('role', 'status');
    btn.addEventListener('click', () => { if (done) done.style.display = 'block'; }, { signal: ctx.signal });
  },

  'tabs'(stage, ctx) {
    const tabs = [...stage.querySelectorAll('[role="tab"]')];
    const select = t => tabs.forEach(x => {
      const on = x === t;
      x.setAttribute('aria-selected', String(on));
      x.tabIndex = on ? 0 : -1;
      const p = stage.querySelector('#' + x.getAttribute('aria-controls'));
      if (p) p.hidden = !on;
    });
    tabs.forEach((t, i) => {
      t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1;
      t.addEventListener('click', () => select(t), { signal: ctx.signal });
      t.addEventListener('keydown', e => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const n = tabs[(i + d + tabs.length) % tabs.length];
        select(n);
        n.focus();
      }, { signal: ctx.signal });
    });
  },

  'tag-input'(stage, ctx) {
    const box = stage.querySelector('#tgb');
    const input = box && box.querySelector('input');
    if (!box || !input) return;
    box.addEventListener('click', e => {
      const b = e.target.closest('button[aria-label="삭제"]');
      if (b && box.contains(b)) b.parentNode.remove();
    }, { signal: ctx.signal });
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !input.value.trim()) return;
      const s = document.createElement('span');
      s.className = 'chip';
      s.append(input.value);
      const b = document.createElement('button');
      b.setAttribute('aria-label', '삭제');
      b.textContent = '×';
      s.append(b);
      input.before(s);
      input.value = '';
    }, { signal: ctx.signal });
  },

  'toast'(stage, ctx) {
    const btn = stage.querySelector('.tb');
    const ts = stage.querySelector('#ts');
    if (!btn || !ts) return;
    const signal = ctx.signal;
    function toast(msg) {
      const el = document.createElement('div');
      el.className = 't1';
      el.textContent = msg;
      ts.append(el);
      setTimeout(() => {
        if (signal.aborted) return;
        if (ctx.reduced) { el.remove(); return; }
        el.classList.add('bye');
        el.addEventListener('animationend', () => el.remove(), { once: true });
        // Fallback when animations are disabled and animationend never fires.
        setTimeout(() => { if (!signal.aborted) el.remove(); }, 400);
      }, 2600);
    }
    btn.addEventListener('click', () => toast('✓ 저장됐어요'), { signal });
  },
};
