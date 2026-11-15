// servi's own demo behaviors for /uiux/ (not from Giting): live checks that make the input-error cards respond to
// what the reader types, so the auto demo and direct use show the error appearing and clearing.
// Same contract as behaviors-a/b: (stage, { signal, reduced }).

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

function errEl(wrap, text) {
  let e = wrap.querySelector('.err, .uim-err');
  if (!e) { e = document.createElement('div'); e.className = 'uim-err'; e.id = `uim-err-${Math.random().toString(36).slice(2, 8)}`; wrap.append(e); }
  if (text != null) e.textContent = text;
  return e;
}

function live(stage, sel, check, { on = 'input', okText = '' } = {}) {
  const wrap = stage.querySelector(sel);
  const input = wrap.querySelector('input');
  const err = errEl(wrap);
  const bad = err.textContent;
  if (!err.id) err.id = `uim-err-${Math.random().toString(36).slice(2, 8)}`;
  input.setAttribute('aria-describedby', err.id);
  err.setAttribute('aria-live', 'polite');
  const run = () => {
    const msg = check(input.value);
    const ok = msg === true;
    input.setAttribute('aria-invalid', String(!ok));
    wrap.classList.toggle('uim-ok', ok);
    wrap.classList.toggle('uim-bad', !ok);
    err.textContent = ok ? okText : (typeof msg === 'string' ? msg : bad);
    err.classList.toggle('uim-okmsg', ok && !!okText);
  };
  input.addEventListener(on, run);
  return run;
}

export default {
  'validation'(stage) {
    live(stage, '.vd', v => EMAIL.test(v) || '이메일 형식이 아니에요 (예: name@example.com)', { okText: '✓ 형식이 맞아요' });
  },
  'field-error'(stage) {
    live(stage, '.fe', v => v.replace(/\D/g, '').length >= 11 || '전화번호를 끝까지 입력해주세요', { okText: '✓ 확인됐어요' });
  },
  'state-error'(stage) {
    // the error state is decided when the reader leaves the field, not on every key
    const wrap = stage.querySelector('.s7');
    const run = live(stage, '.s7', v => EMAIL.test(v) || '이메일 형식이 아니에요', { on: 'blur' });
    wrap.querySelector('input').addEventListener('input', () => { if (wrap.classList.contains('uim-bad') && EMAIL.test(wrap.querySelector('input').value)) run(); });
  },
  'required'(stage) {
    const wrap = stage.querySelector('.rq');
    const input = wrap.querySelector('input');
    const err = errEl(wrap, '');
    input.setAttribute('aria-describedby', err.id);
    err.setAttribute('aria-live', 'polite');
    const run = () => {
      const empty = !input.value.trim();
      input.setAttribute('aria-invalid', String(empty));
      wrap.classList.toggle('uim-bad', empty);
      wrap.classList.toggle('uim-ok', !empty);
      err.textContent = empty ? '이름은 꼭 입력해야 해요' : '';
    };
    input.addEventListener('blur', run);
    input.addEventListener('input', () => { if (wrap.classList.contains('uim-bad')) run(); });
  },
  'helper-text'(stage) {
    const wrap = stage.querySelector('.ht');
    const input = wrap.querySelector('input');
    const help = wrap.querySelector('small');
    if (!help.id) help.id = 'uim-help-pw';
    input.setAttribute('aria-describedby', help.id);
    const base = help.textContent;
    input.addEventListener('input', () => {
      const v = input.value;
      const ok = v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v);
      help.textContent = ok ? `${base} ✓ 조건을 채웠어요` : `${base} · 지금 ${v.length}자`;
      wrap.classList.toggle('uim-ok', ok);
    });
  },
};
