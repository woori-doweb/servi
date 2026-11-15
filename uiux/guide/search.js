// UI/UX 팁 — one search for the whole page (catalog items, screen recipes and the terms of the sections below).
// Pure functions, no DOM: the TOC search box, the helper chat and scripts/test_search.mjs all use this module.
// Matching: names (ko/en), abbreviations, the original aliases, everyday phrases and problem situations written for
// each item, Korean initial consonants, then character-bigram similarity so word endings and spacing do not matter.

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export const chosung = s => [...s].map(c => { const k = c.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c; }).join('');

// words that carry no meaning for finding a UI part ("…하는 거 이름이 뭐야?")
const STOP = new Set(['거', '것', '건', '게', '때', '좀', '그', '이', '저', '뭐', '뭐야', '뭐예요', '뭔가요', '뭐지', '무엇', '이름', '이름이', '이름은', '용어',
  '말', '부르는', '불러', '하는', '되는', '있는', '나오는', '어떻게', '알려줘', '알려', '주세요', '줘', '해줘', '싶어', '싶어요', '같은', '처럼', '그거', '저거',
  '이거', '어떤', '무슨', '라고', '해요', '인가요', '인데', '요', '좀', '혹시', '화면에서', 'ui', '컴포넌트']);
// trailing particles / endings removed from each word before stem matching
const ENDINGS = ['이라고', '라고', '에서는', '에서', '으로는', '으로', '에게', '한테', '까지', '부터', '처럼', '같이', '마다', '이랑', '하고', '이나',
  '은', '는', '이', '가', '을', '를', '에', '의', '도', '만', '과', '와', '로', '랑', '나', '요'];
// everyday words -> words used in the item phrases (both directions are added to the query)
const SYN = [
  ['갖다대', '올리', '올려', '얹', '마우스', '커서', '호버', 'hover'],
  ['누르고있', '꾹', '누른순간', '누르는순간', '눌린', '누를때', '눌렀', '눌러', '눌렸', '들어가는', '액티브', 'active'],
  ['탭키', 'tab키', '키보드', '테두리', '포커스'],
  ['회색', '흐릿', '못누름', '안눌', '비활성', '잠김'],
  ['빙글', '뱅글', '빙빙', '돌아가', '도는', '회전', '로딩', '기다리'],
  ['펼쳐', '펼치', '접었다', '접기', '열리', '아코디언'],
  ['위에뜨는', '팝업', '띄우', '창', '모달', '다이얼로그'],
  ['잠깐', '떴다사라', '알림', '토스트', '스낵바'],
  ['폰', '모바일', '휴대폰', '앱'],
  ['맨위', '상단', '꼭대기', '위로'],
  ['맨아래', '하단', '바닥'],
  ['옆으로넘기', '좌우로', '슬라이드', '넘기는'],
  ['빈화면', '아무것도없', '데이터없', '비어'],
  ['틀렸', '잘못', '오류', '에러', '빨간'],
  ['체크', '선택'],
];

export function norm(s) {
  return (s || '').toLowerCase().normalize('NFC').replace(/[\s·\-–—_/()[\]{}'’‘"“”.,!?~:;…「」『』<>+=*#@&|]/g, '');
}
// contracted past forms back to the plain stem (올렸다 -> 올리다) so 올리고 / 올렸다 / 올릴 meet at 올리
const CONTRACT = [['렸', '리'], ['켰', '키'], ['였', '이'], ['졌', '지'], ['쳤', '치'], ['혔', '히'], ['했', '하'], ['됐', '되']];
const VERB_END = ['었다', '았다', '는데', '니까', '다가', '면서', '고', '는', '다', '면', '며', '서', '지', '릴'];
function stem(w) {
  let t = w;
  for (const [a, b] of CONTRACT) if (t.length >= 2 && t.slice(1).includes(a)) t = t.slice(0, 1) + t.slice(1).replace(a, b);
  for (const e of VERB_END) if (t.length > e.length + 1 && t.endsWith(e)) { t = t.slice(0, -e.length); return t; }
  for (const e of ENDINGS) if (t.length > e.length + 1 && t.endsWith(e)) { t = t.slice(0, -e.length); break; }
  return t;
}
export function words(s) {
  return (s || '').toLowerCase().normalize('NFC').split(/[\s·\-–—_/()[\]{}'’‘"“”.,!?~:;…「」『』<>+=*#@&|]+/)
    .filter(Boolean).map(stem).filter(w => !STOP.has(w));
}
function bigrams(s) {
  const out = new Map();
  for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); out.set(g, (out.get(g) || 0) + 1); }
  return out;
}
function dice(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a), B = bigrams(b);
  let hit = 0;
  for (const [g, n] of A) hit += Math.min(n, B.get(g) || 0);
  return (2 * hit) / (a.length - 1 + b.length - 1);
}
function expand(qs) {
  const extra = new Set();
  for (const group of SYN) if (group.some(w => qs.includes(w))) group.forEach(w => extra.add(w));
  return [...extra];
}

const FIELDS = [
  // [field, weight, reason label]
  ['title', 10, '이름'],
  ['en', 8, '영문 이름'],
  ['abbr', 6, '영문·약어'],
  ['alias', 6, '이렇게도 불러요'],
  ['queries', 6, '비슷한 말'],
  ['kw', 3, '관련 낱말'],
  ['desc', 2.5, '설명'],
  ['catLabel', 1.5, '분류'],
];

// prepare entries once: normalized phrases per field
export function prepare(entries) {
  const out = entries.map(e => {
    const f = {};
    for (const [k] of FIELDS) {
      const v = e[k];
      const list = Array.isArray(v) ? v : v ? [v] : [];
      f[k] = list.map(p => ({ raw: p, n: norm(p), w: words(p) }));
    }
    const bag = new Set();
    for (const k of ['title', 'en', 'abbr', 'alias', 'queries', 'kw']) f[k].forEach(p => p.w.forEach(w => bag.add(w)));
    return { e, f, bag: [...bag], text: ['title', 'en', 'abbr', 'alias', 'queries', 'kw'].flatMap(k => f[k].map(p => p.n)).join('|'), cho: chosung(norm(e.title)) };
  });
  // inverse document frequency: rare words (로그인, 아코디언) count more than common ones (화면, 버튼, 만들)
  const df = new Map();
  out.forEach(it => new Set(it.bag.flatMap(w => [w, w.slice(0, 2)])).forEach(w => df.set(w, (df.get(w) || 0) + 1)));
  out.idf = w => { const n = df.get(w) ?? df.get(w.slice(0, 2)) ?? 0; return Math.log(1 + out.length / (1 + n)); };
  return out;
}

// one-syllable words (표, 탭, 칸) match only the same word; longer ones may match a prefix (올리/올리면)
const has = (p, w) => (w.length < 2 ? p.w.some(x => x === w) : p.n.includes(w) || p.w.some(x => x.length >= 2 && (x.startsWith(w) || w.startsWith(x))));
function phraseScore(qn, qw, extra, p, idf) {
  if (!p.n) return 0;
  if (p.n === qn) return 1;
  if (qn.length >= 2 && p.n.startsWith(qn)) return 0.93;
  if (qn.length >= 2 && p.n.includes(qn)) return 0.86;
  // the phrase is part of a longer query: worth as much as the share of the query it explains
  if (p.n.length >= 2 && qn.includes(p.n)) return 0.2 + 0.6 * (p.n.length / qn.length);
  // word overlap (stems may be prefixes of each other: 올릴/올리면)
  let hit = 0, all = 0;
  for (const w of qw) {
    const g = idf(w);
    all += g;
    if (has(p, w)) hit += g;
    else if (w.length >= 3 && p.n.includes(w.slice(0, 2))) hit += g / 2;
  }
  const overlap = all ? hit / all : 0;
  const syn = extra.length ? Math.min(1, extra.filter(w => p.n.includes(w)).length * 0.5) : 0;
  return Math.max(overlap * 0.9, dice(qn, p.n) * 0.85, syn * 0.55 + overlap * 0.3);
}

export function search(prepared, query, { limit = 8 } = {}) {
  const qn = norm(query);
  if (!qn) return [];
  const qw = words(query);
  const extra = expand(qn);
  const isCho = /^[ㄱ-ㅎ]+$/.test(qn);
  const hits = [];
  for (const it of prepared) {
    let best = 0, why = null;
    if (isCho) {
      if (it.cho.startsWith(qn)) { best = 8 + qn.length / it.cho.length; why = { label: '초성', text: it.e.title }; }
      else if (it.cho.includes(qn)) { best = 6; why = { label: '초성', text: it.e.title }; }
      for (const a of it.f.alias) if (chosung(a.n).startsWith(qn) && best < 5) { best = 5; why = { label: '초성', text: a.raw }; }
    } else {
      for (const [k, w, label] of FIELDS) {
        for (const p of it.f[k]) {
          // the whole query equals a name or a known phrase: the strongest signal, whatever the field
          const s = p.n === qn ? (k === 'title' ? 11 : k === 'en' ? 10.5 : k === 'kw' || k === 'desc' || k === 'catLabel' ? w : 10) : phraseScore(qn, qw, extra, p, prepared.idf) * w;
          if (s > best) { best = s; why = { label, text: p.raw }; }
        }
      }
    }
    // how much of the query the entry explains as a whole (name + phrases), weighted by word rarity
    if (!isCho && qw.length > 1 && best > 0) {
      let hit = 0, all = 0;
      for (const w of qw) {
        const g = prepared.idf(w);
        all += g;
        if (w.length < 2 ? it.bag.some(x => x === w) : it.text.includes(w) || it.bag.some(x => x.length >= 2 && (x.startsWith(w) || w.startsWith(x)))) hit += g;
      }
      if (all) best += 2 * (hit / all) * (hit / all);
    }
    if (best >= 2.6) {
      // editorial priority breaks near-ties only; it never lifts a weak match over a strong one
      best += (4 - (it.e.rank || 3)) * 0.05 + (it.e.kind === 'term' ? 0 : 0.02);
      hits.push({ entry: it.e, score: Math.round(best * 100) / 100, why });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

// what to offer when nothing matched: the closest category names and a few starting points
export function fallback(prepared, query) {
  const qn = norm(query);
  const cats = new Map();
  for (const it of prepared) if (it.e.kind !== 'term') cats.set(it.e.cat, it.e.catLabel);
  const near = [...cats].map(([cat, label]) => ({ cat, label, s: dice(qn, norm(label)) })).sort((a, b) => b.s - a.s);
  const starts = prepared.filter(it => it.e.rank === 1 && it.e.kind === 'ui').slice(0, 6).map(it => it.e);
  return { cats: near.slice(0, 3), starts };
}

export const EXAMPLES = ['버튼에 마우스 올릴 때', '질문 누르면 답이 펼쳐짐', '화면 위에 뜨는 창', '잠깐 떴다 사라지는 알림', '빙글 도는 중', '탭 키 테두리'];
