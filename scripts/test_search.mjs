// Search regression test for /uiux/ (uiux/guide/search.js + the generated uiux/guide/index.js).
//   node scripts/test_search.mjs        (Node 18+; REA uses F:/Aside/REA/.tools/node-v24.22.1-win-x64/node.exe)
// Each case: query -> id that must appear within the top `top` results. `none` = must return no result.
import INDEX from '../uiux/guide/index.js';
import { prepare, search } from '../uiux/guide/search.js';

const P = prepare(INDEX);
const CASES = [
  // everyday phrasing from the request (must be first)
  ['버튼에 마우스 올릴 때', 'ui-state-hover', 1],
  ['갖다 대면 변하는 거', 'ui-state-hover', 1],
  ['누르고 있는 순간', 'ui-state-active', 1],
  ['탭 키 테두리', 'ui-state-focus', 1],
  ['회색이라 못 누름', 'ui-state-disabled', 1],
  ['빙글 도는 중', 'ui-state-loading', 1],
  ['빙글 도는 거', 'ui-spinner', 3],
  ['질문 누르면 답이 펼쳐짐', 'ui-accordion', 1],
  ['화면 위에 뜨는 창', 'ui-modal', 1],
  // names, English, initials, spacing
  ['호버', 'ui-state-hover', 1],
  ['hover', 'ui-state-hover', 1],
  ['ㅎㅂ', 'ui-state-hover', 1],
  ['모달', 'ui-modal', 1],
  ['아코디언', 'ui-accordion', 1],
  ['드롭다운메뉴', 'ui-dropdown', 1],
  ['드롭 다운', 'ui-dropdown', 1],
  ['토스트', 'ui-toast', 1],
  ['스낵바', 'ui-toast', 3],
  ['GNB', 'ui-navbar', 1],
  ['fab', 'ui-fab', 1],
  ['CTA', 'ui-cta', 1],
  ['skeleton', 'ui-skeleton-ui', 1],
  ['breadcrumb', 'ui-breadcrumb', 1],
  ['캐러셀', 'ui-carousel', 1],
  ['페이지네이션', 'ui-pagination', 1],
  ['otp', 'ui-otp-input', 1],
  // descriptions people use
  ['줄 세 개 아이콘', 'ui-hamburger', 1],
  ['옆에서 미끄러져 나오는 메뉴', 'ui-drawer', 1],
  ['내리면 계속 나오는 거', 'ui-infinite-scroll', 1],
  ['입력칸 아래 빨간 글씨', 'ui-field-error', 3],
  ['저장하면 잠깐 뜨는 알림', 'ui-toast', 1],
  ['아무것도 없을 때 화면', 'ui-empty-state', 3],
  ['로그인 화면 만들기', 'ui-rcp-login', 1],
  ['결제 화면', 'ui-rcp-checkout', 1],
  ['검색 필터 화면', 'ui-rcp-search', 1],
  ['홈 > 제품 경로 표시', 'ui-breadcrumb', 1],
  ['숫자 올리고 내리는 버튼', 'ui-number-stepper', 3],
  ['별 다섯 개 평점', 'ui-rating', 1],
  ['켜고 끄는 스위치', 'ui-switch', 1],
  ['마우스 올리면 설명 뜨는 작은 상자', 'ui-tooltip', 1],
  // held-out phrasings (not written into the index), checked 2026-11-16
  ['마우스 갖다대면 색깔 바뀌는 버튼', 'ui-state-hover', 1],
  ['키보드로 이동할 때 파란 테두리', 'ui-state-focus', 2],
  ['버튼이 흐리게 돼서 안 눌려요', 'ui-state-disabled', 1],
  ['저장 누르면 돌아가는 동그라미', 'ui-spinner', 2],
  ['자주 묻는 질문 접기', 'ui-accordion', 1],
  ['오른쪽 아래 동그란 버튼', 'ui-fab', 1],
  ['맨 위로 가기 버튼', 'ui-fx-smooth-scroll', 1],
  ['알림 빨간 숫자', 'ui-badge', 1],
  ['프로필 사진 동그라미', 'ui-avatar', 1],
  ['사진 크게 보기', 'ui-lightbox', 1],
  ['날짜 고르는 달력', 'ui-date-picker', 1],
  ['삭제 전에 정말 삭제할까요', 'ui-confirmation', 2],
  ['로딩 중 회색 박스', 'ui-skeleton-ui', 1],
  ['하나만 고르는 동그라미', 'ui-radio', 1],
  ['탭 메뉴', 'ui-tabs', 1],
  ['표 만들기', 'ui-table', 1],
  ['팝업창', 'ui-modal', 2],
  ['snackbar', 'ui-toast', 1],
  ['combobox', 'ui-autocomplete', 1],
  // existing sections of the page
  ['명암 대비', 'a11y-contrast', 3],
  ['피츠의 법칙', 'law-fitts', 1],
  ['오류 예방', 'h5', 1],
  ['휴리스틱', 'term-heuristic', 3],
  // nothing to find
  ['김치찌개 끓이는 법', null, 0],
  ['zzqxw', null, 0],
];

const ids = new Set(INDEX.map(e => e.id));
let fail = 0;
for (const [q, want, top] of CASES) {
  const hits = search(P, q, { limit: 8 });
  const got = hits.map(h => h.entry.id);
  let ok;
  if (want === null) ok = hits.length === 0;
  else if (!ids.has(want)) { ok = false; got.unshift(`(no entry ${want})`); }
  else ok = got.slice(0, top).includes(want);
  if (!ok) fail += 1;
  const why = hits[0] ? `${hits[0].why.label}: ${hits[0].why.text}` : '';
  console.log(`${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(q)} -> ${want ?? '(no result)'} (top ${top || 0}) | got ${got.slice(0, 3).join(', ') || '-'} | ${why}`);
}
console.log(`\n${CASES.length} cases, ${fail} failure(s), index ${INDEX.length} entries`);
process.exit(fail ? 1 : 0);
