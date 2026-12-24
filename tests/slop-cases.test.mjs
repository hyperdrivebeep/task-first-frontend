// Every case here once passed the gate. Each spoils one thing in a work folder that otherwise passes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { COMMON_RULES } from '../skills/task-first-frontend/scripts/guardrails.mjs';
import { findChrome } from '../skills/task-first-frontend/scripts/browser.mjs';
import { decodePng } from '../skills/task-first-frontend/scripts/pixels.mjs';
import { DOCS, TRACE, boardText, check, edit, encodePng, fixture, picture, refs, review, run, verdictReview } from './helpers.mjs';

const ready = findChrome() && spawnSync('ffmpeg', ['-version']).status === 0;
const read = (w, f) => fs.readFileSync(path.join(w, f), 'utf8');
const write = (w, f, v) => { fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true }); fs.writeFileSync(path.join(w, f), v); };
const blank = (w, h) => encodePng(w, h, Buffer.alloc(w * h * 3, 238));
const css = (w, rule) => edit(w, '03-alts/alt-a.html', '</style>', rule + '</style>');
const body = (w, html) => edit(w, '03-alts/alt-a.html', '</main>', html + '</main>');

const STYLE = '*{box-sizing:border-box}body{margin:0;font:16px/1.5 sans-serif;color:#222;background:#fff}main{padding:24px}h1{font-size:28px;margin:0 0 16px}ul{margin:0;padding:0;list-style:none}li{padding:12px 0;border-bottom:1px solid #ddd}button{padding:12px 20px;font:inherit;background:#1d4f91;color:#fff;border:0}';
const page = (extra, sections) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${STYLE}${extra}</style><main>${sections.join('')}</main>`;
const LIST = '<ul>' + ['머그컵 주문 확인', '원목 의자 배송 지연', '스탠드 조명 교환 요청', '화분 재입고 문의'].map((s) => `<li>${s}</li>`).join('') + '</ul>';
const ALTS = {
  a: ['', ['<h1>처리할 주문 4건</h1>', LIST, '<p><button>첫 주문 열기</button></p>']],
  b: ['main{display:grid;grid-template-columns:1fr 2fr;gap:32px}section{padding:24px;background:#eef2f6;min-height:480px}@media(max-width:600px){main{display:block}}', ['<nav>오늘 주문<br>고객<br>배송</nav>', '<section><h1>원목 의자 배송 지연</h1><p>창고에서 다리 부품이 하루 늦게 도착해 출고가 내일로 밀렸습니다.</p></section>', '<p><button>새 도착일 알리기</button></p>']],
};
let base;
function buildBase(t) {
  const w = fixture(t, { review: 'none', reason: 'Design only', common: true, keys: ['style_source: library'] });
  edit(w, '00-contract.md', 'widths: 320', 'widths: 1440, 390');
  edit(w, '00-contract.md', 'scope: small-fix', 'scope: design-only\nalternatives: 2\nalternatives_reason: 두 안만 비교\ntypical_scale: 주문 4건');
  edit(w, '00-contract.md', 'ref_tags: screens', 'ref_tags: paywall');
  fs.rmSync(path.join(w, '01-before/before-form-320.png'));
  for (const [i, [x, h]] of [[1440, 900], [390, 844]].entries()) write(w, `01-before/before-form-${x}.png`, picture(x, h, 30 + i));
  refs(w, 1440, 900);
  const candidates = { a: [0, 1, 2], b: [1, 2, 3] };
  for (const [i, id] of ['a', 'b'].entries()) write(w, `02-refs/pdf-${id}.png`, picture(1440, 900, 40 + i));
  fs.appendFileSync(path.join(w, '02-refs/INDEX.md'), ['', '', '| alt | 파일명 | PDF 쪽 | 채택 | 이유 |', '| --- | --- | --- | --- | --- |', ...Object.entries(candidates).flatMap(([id, n]) => n.map((d, k) => `| ${id} | ${DOCS[d]} | ${d + 2} | ${k ? '아니요' : '예'} | ${k ? '사진 위주라 업무 화면과 멀다' : '큰 숫자와 짧은 말의 대비가 맞는다'} |`)),
    '', '| 파일명 | PDF 쪽 | 캡처 파일 | 관찰 | 적용할 시안 요소 |', '| --- | --- | --- | --- | --- |', ...Object.entries(candidates).map(([id, [d]]) => `| ${DOCS[d]} | ${d + 2} | pdf-${id}.png | 큰 숫자 옆에 짧은 설명 | 제목과 건수 |`)].join('\n'));
  for (const [id, [extra, parts]] of Object.entries(ALTS)) for (let n = 1; n <= parts.length; n++) { write(w, `03-alts/alt-${id}.html`, page(extra, parts.slice(0, n))); run('render.mjs', w, 'step', id, n); }
  // the fixture draws its sections in one go, so give the log the pace of real work
  write(w, '03-alts/steps/log.json', JSON.stringify(JSON.parse(read(w, '03-alts/steps/log.json')).map((e, i) => ({ ...e, at: new Date(Date.UTC(2026, 10, 25, 1, i * 5)).toISOString() }))));
  write(w, '03-alts/boards/board.md', boardText(['a', 'b'], [`| ${COMMON_RULES.join(', ')} | all | 첫 화면 맨 위에 처리할 주문을 둔다 |`], [`| alt | warn | 이유 |\n| --- | --- | --- |\n| all | W-FONT | 시험용 페이지라 글꼴 파일을 싣지 않는다 |`, '', '| alt | style | ref_file | ref_crop | alt_crop | 가져온 것 | 바꾼 것 |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...['a', 'b'].flatMap((id) => ['색', '글꼴', '숫자'].map((k, n) => `| ${id} | ${k} | pdf-${id}.png | ${n * 40},0,200,120 | 0,${n * 40},200,120 | ${k}의 대비를 가져옴 | 채도를 낮춤 |`)), '', '| 후보 | 비교 이미지 | 고른 이유 |', '| --- | --- | --- |', '| Gothic A | font-1.png | 작은 글자가 또렷하다 |', '| Gothic B | font-2.png | 숫자 폭이 들쭉날쭉해 뺐다 |'].join('\n')));
  for (const n of [1, 2]) write(w, `03-alts/font-${n}.png`, picture(900, 300, 50 + n));
  run('render.mjs', w, 'final'); run('compose.mjs', w, 'all'); review(w);
  return w;
}
const S4 = {
  'left color bar': [(w) => css(w, 'li{border-left:4px solid #6d4aff}'), /border-left: 4px/],
  'left color bar set by a longer selector chain is seen in the opened page': [(w) => css(w, 'li{border-color:#6d4aff!important;border-width:0 0 0 0}main ul li{border-style:solid;border-left-width:calc(1px + 3px)}'), /left bar visible at 1440px/],
  'left color bar as a utility class': [(w) => body(w, '<div class="border-l-4 border-purple-500 pl-4">안내</div>'), /utility class border-l-4/],
  'nested cards': [(w) => { css(w, '.o,.i{border:1px solid #ccc;border-radius:12px;padding:16px}'); body(w, '<div class="o"><div class="i">카드</div></div>'); }, /FAIL W-NESTED/],
  'badge on every item': [(w) => { css(w, '.p{border-radius:999px;background:#6d4aff;color:#fff}'); body(w, '<span class="p">대기</span>'.repeat(8)); }, /FAIL W-PILL/],
  'purple to blue gradient': [(w) => { css(w, '.g{height:80px;background:linear-gradient(90deg,#7c3aed,#2563eb)}'); body(w, '<div class="g"></div>'); }, /FAIL W-GRADIENT/],
  'cream page': [(w) => css(w, 'body{background:#f4f1ea}'), /FAIL W-CREAM/],
  'facts joined with middle dots': [(w) => body(w, '<p>머그컵 · 2개 · 서울 창고 · 6:12</p>'.repeat(40)), /FAIL W-DOT/],
  'four equal number cards': [(w) => { css(w, '.s{border-radius:16px;box-shadow:0 4px 12px rgba(0,0,0,.1);padding:16px}'); body(w, '<div class="s"><small>주문 수</small><b>93</b></div>'.repeat(4)); }, /FAIL W-STAT/],
  'uneven spacing': [(w) => css(w, 'button{padding:7px 13px 5px 11px}li{margin:3px 0 9px}'), /FAIL W-SPACING/],
  'emoji as icons': [(w) => body(w, '<p>📦 주문 ✨ 추천 🚀 시작</p>'), /FAIL W-EMOJI/],
  'unreadable gray text': [(w) => body(w, '<p style="color:#d0d0d0;font-size:9px">읽기 어려운 글</p>'), /below contrast[\s\S]*FAIL W-SMALL/],
  'text below the F-11 floor': [(w) => body(w, '<p style="font-size:13px">보조 설명 글자</p>'), /FAIL W-SMALL .*under 14px/],
  'touch target below the F-05 floor': [(w) => body(w, '<button style="padding:4px 8px">닫기</button>'), /FAIL W-TARGET .*44x44px/],
  'focus outline removed': [(w) => css(w, 'button{outline:none}'), /FAIL W-FOCUS/],
  'installed font only': [(w) => edit(w, '03-alts/boards/board.md', /^\| all \| W-FONT.*$/m, ''), /FAIL W-FONT/],
  'warning answered with one word': [(w) => edit(w, '03-alts/boards/board.md', '시험용 페이지라 글꼴 파일을 싣지 않는다', '괜찮음'), /needs a W- code and a concrete sentence/],
  'capture that is not the source': [(w) => write(w, '03-alts/alt-a-1440.png', picture(1440, 900, 77)), /alt-a-1440\.png: .*differs from 03-alts\/alt-a\.html/],
  'blank alternative': [(w) => write(w, '03-alts/alt-a-1440.png', blank(1440, 900)), /alt-a-1440\.png: blank capture/],
  'wrong capture width': [(w) => write(w, '03-alts/alt-a-390.png', picture(800, 844, 78)), /pixel width 800 is not the declared 390px/],
  'one alternative handed in twice': [(w) => { for (const x of [1440, 390]) fs.copyFileSync(path.join(w, `03-alts/alt-a-${x}.png`), path.join(w, `03-alts/alt-b-${x}.png`)); }, /a and b have the same layout/],
  'one alternative in other colors': [(w) => { const p = decodePng(fs.readFileSync(path.join(w, '03-alts/alt-a-1440.png'))); write(w, '03-alts/alt-b-1440.png', encodePng(p.w, p.h, Buffer.from(p.rgb.map((v, i) => (i % 3 ? 255 - v : v >> 1))))); }, /a and b have the same layout/],
  'sections cut out of the finished picture': [(w) => write(w, '03-alts/steps/alt-a-step2-1440.png', picture(1440, 900, 79)), /alt-a-step2-1440\.png: not taken with/],
  'sections rendered at the same moment': [(w) => write(w, '03-alts/steps/log.json', read(w, '03-alts/steps/log.json').replace(/"at":"[^"]+"/g, '"at":"2026-11-25T01:00:00.000Z"')), /was first taken 0s after/],
  'self-check that only says good': [(w) => edit(w, '03-alts/boards/board.md', /(\| a \| AS-3 \| PASS \|)[^|]+/, '$1 좋음 '), /AS-3 note must say/],
  'self-check that repeats itself': [(w) => edit(w, '03-alts/boards/board.md', '항목 4번', '항목 3번'), /AS-4 repeats the note of AS-3/],
  'same reference picture under other urls': [(w) => fs.copyFileSync(path.join(w, '02-refs/ref-1.png'), path.join(w, '02-refs/ref-2.png')), /ref-1\.png and ref-2\.png are the same picture/],
  'blank reference': [(w) => write(w, '02-refs/ref-1.png', blank(1440, 900)), /ref-1\.png: blank capture/],
  'reference visited in the future': [(w) => edit(w, '02-refs/INDEX.md', '2026-11-25', '2099-01-01'), /2099-01-01 is not a past date/],
  'reference without a lesson': [(w) => edit(w, '02-refs/INDEX.md', 'hierarchy of totals', 'x'), /placeholder text in principle/],
  'free site skipped as paid': [(w) => { edit(w, '00-contract.md', 'ref_tags: paywall', 'ref_tags: paywall, principles'); edit(w, '02-refs/INDEX.md', '| ScreensDesign | visited | fixture |', '| ScreensDesign | visited | fixture |\n| NN/g | skipped | 유료 |'); }, /"NN\/g" is free to browse/],
  'button without a name': [(w) => body(w, '<button style="width:48px;height:48px"></button>'), /control\(s\) without a name/],
  'row that only a mouse can open': [(w) => body(w, '<div style="cursor:pointer;padding:12px">주문 열기</div>'), /FAIL W-KEY/],
  'focus that cannot be seen': [(w) => css(w, 'button:focus{outline:0}button:focus-visible{outline:0 solid red}'), /FAIL W-FOCUS .*look the same/],
  'text cut without a way to read it': [(w) => body(w, '<p style="width:120px;overflow:hidden;white-space:nowrap">아주 긴 상품 이름이 여기에서 잘려 보이지 않는다</p>'), /FAIL W-CLIP/],
  'box that cuts enlarged text': [(w) => body(w, '<div style="height:28px;overflow:hidden"><span>배송 준비 중인 주문</span></div>'), /FAIL W-ENLARGE/],
  'page wider than a small phone': [(w) => body(w, '<div style="width:340px;height:20px;background:#eee"></div>'), /FAIL W-REFLOW .*320px/],
  'three main buttons': [(w) => body(w, '<p><button>저장</button> <button>보내기</button> <button>삭제</button></p>'), /FAIL W-PRIMARY/],
  'uneven buttons side by side': [(w) => body(w, '<p><button>저장</button> <button style="padding:20px">보내기</button></p>'), /FAIL W-BUTTONS/],
  'motion that ignores reduced motion': [(w) => css(w, 'button{transition:background 200ms}'), /FAIL W-MOTION/],
  'cream page never compared with white': [(w) => { css(w, 'body{background:#f4f1ea}'); edit(w, '03-alts/boards/board.md', '| all | W-FONT |', '| all | W-CREAM | 종이 상품을 파는 브랜드의 기존 바탕색이다 |\n| all | W-FONT |'); }, /needs 03-alts\/white-a\.png/],
  'no company document compared': [(w) => edit(w, '02-refs/INDEX.md', '| alt | 파일명 |', '| alt | 이름 |'), /style candidate table/],
  'too few company documents': [(w) => edit(w, '02-refs/INDEX.md', new RegExp('^\\| a \\| ' + DOCS[2] + '.*\\n', 'm'), ''), /alternative a compared 2 document/],
  'company document that does not exist': [(w) => edit(w, '02-refs/INDEX.md', '| a | ' + DOCS[2], '| a | 999 – Imagined Deck.pdf'), /not in the document library/],
  'look without a number style': [(w) => edit(w, '03-alts/boards/board.md', /^\| a \| 숫자 \|.*\n/m, ''), /alternative a has no style row for 숫자/],
  'style board not remade': [(w) => edit(w, '03-alts/boards/board.md', '| a | 색 | pdf-a.png | 0,0,200,120', '| a | 색 | pdf-a.png | 0,0,220,120'), /style-a\.png: made from other rows/],
  'one font, no comparison': [(w) => edit(w, '03-alts/boards/board.md', /^\| Gothic B.*\n?/m, ''), /at least 2 candidates/],
  'alternative without its tradeoff': [(w) => edit(w, '03-alts/boards/board.md', /(\| a \| 급한 주문을 놓침 \| 먼저 할 일이 보임 \|)[^|]+/, '$1 x '), /a needs a real 비용과 위험/],
  'concept used as the quality bar': [(w) => edit(w, '02-refs/INDEX.md', 'brand | shipped', 'brand | concept'), /not marked shipped/],
  'signed-in site skipped without asking': [(w) => { edit(w, '00-contract.md', 'ref_tags: paywall', 'ref_tags: paywall, screens'); edit(w, '02-refs/INDEX.md', '| ScreensDesign | visited | fixture |', ['| ScreensDesign | visited | fixture |', ...['Mobbin', 'Refero', 'Pttrns', 'Nicelydone'].map((s) => `| ${s} | skipped | 로그인 필요 |`)].join('\n')); }, /"Mobbin" was skipped for its login; ask/],
  'task without a finish line': [(w) => edit(w, '00-contract.md', '먼저 처리할 주문을 말한다', 'x'), /T1 needs a real 완료 조건/],
  'error state left out': [(w) => edit(w, '00-contract.md', 'states: loading, empty, error, long', 'states: loading, empty, long'), /states omits error/],
  'state without a next step': [(w) => edit(w, '00-contract.md', '| 다시 불러오기 |', '| x |'), /error needs a real 다음 행동/],
  'before screens without observations': [(w) => fs.rmSync(path.join(w, '01-before/notes.md')), /notes\.md: table 화면/],
  'no outside review': [(w) => fs.rmSync(path.join(w, '03-alts/reviews'), { recursive: true }), /0 review\(s\); need 2 fresh reviewers/],
  'review of an older picture': [(w) => edit(w, '03-alts/reviews/review-first.md', /(alt-a-1440\.png \| )\w+/, '$1' + '0'.repeat(64)), /did not review the current alt-a-1440\.png/],
  'second review copied from the first': [(w) => write(w, '03-alts/reviews/review-second.md', read(w, '03-alts/reviews/review-first.md').replace('reviewer: first', 'reviewer: second')), /same evidence text as/],
  'reviewer who made the alternatives': [(w) => edit(w, '03-alts/reviews/review-first.md', 'context: fresh', 'context: maker'), /needs context: fresh/],
  'low scores': [(w) => review(w, 1), /averages 1\.0 \(need 3\.0\)/],
  'serious finding left open': [(w) => edit(w, '03-alts/reviews/review-first.md', '| a | P3 |', '| a | P1 |'), /open P1/],
};
test('S4 cases that used to pass', { skip: ready ? false : 'needs Chrome and ffmpeg' }, async (t) => {
  base = buildBase(t);
  await t.test('the untouched folder passes', () => check(base, 4));
  for (const [name, [spoil, failure]] of Object.entries(S4)) await t.test(name, (t2) => {
    const w = fs.mkdtempSync(path.join(os.tmpdir(), 'task-first-slop-test-')); t2.after(() => fs.rmSync(w, { recursive: true, force: true }));
    fs.cpSync(base, w, { recursive: true }); spoil(w); check(w, 4, failure);
  });
});

test('a chosen design passes S7 with its states, parts and a second reader, and fails without them', { skip: ready ? false : 'needs Chrome and ffmpeg' }, async (t) => {
  const w = buildBase(t);
  edit(w, '00-contract.md', 'scope: design-only', 'scope: design-only\nselected_alt: a');
  check(w, 5, /states\/alt-a-loading\.html missing/);
  const states = { loading: '<h1>주문을 불러오는 중입니다</h1><p>잠시만 기다려 주세요.</p>', empty: '<h1>처리할 주문이 없습니다</h1><p><button>지난 주문 보기</button></p>', error: '<h1>주문을 불러오지 못했습니다</h1><p>인터넷 연결이 끊겼습니다.</p><p><button>다시 불러오기</button></p>', long: '<h1>주문 1건</h1><p>손으로 깎은 호두나무 다리 네 개가 달린 아주 긴 이름의 거실용 원목 의자</p>', parts: '<h1>버튼과 줄</h1><p><button>평소</button></p><p><button disabled style="background:#555">잠김</button></p>' + LIST };
  for (const [k, html] of Object.entries(states)) write(w, `03-alts/states/alt-a-${k}.html`, page('', [html]));
  run('render.mjs', w, 'states', 'a');
  check(w, 5, /04-verdict-review\.md missing/);
  verdictReview(w);
  check(w, 5);
  edit(w, '04-verdict-review.md', '| F-03 | 동의 |', '| F-03 | 반대 |');
  check(w, 5, /disagrees on F-03/);
  edit(w, '04-verdict-review.md', '| F-03 | 반대 |', '| F-03 | 동의 |');
  write(w, '03-alts/states/alt-a-empty-390.png', fs.readFileSync(path.join(w, '03-alts/states/alt-a-error-390.png')));
  check(w, 5, /alt-a-empty-390: the picture is not its source|same picture as/);
  run('render.mjs', w, 'states', 'a');
  const shots = [...['a', 'b'].flatMap((id) => [`03-alts/boards/board-${id}.png`, `03-alts/boards/style-${id}.png`, ...[1440, 390].map((x) => `03-alts/compare/compare-${id}-${x}.png`)]), ...[1440, 390].map((x) => `01-before/before-form-${x}.png`)];
  write(w, '06-report.md', ['[a](00-contract.md) [b](04-verdicts.md) [c](03-alts/boards/board.md) [d](04-verdict-review.md) https://github.com/example/example/pull/1', 'UI는 미검증이다.', ...shots.map((s) => `![x](${s})`), ...TRACE, '', 'RESULT: PASS (S0..S6)'].join('\n'));
  check(w, 7);
  edit(w, '06-report.md', /^\| C-01.*\n/m, '');
  check(w, 7, /change table/);
});

const small = (t) => fixture(t, { review: 'none', reason: 'Button color only' });
const runtime = (t) => { const w = fixture(t, { payment: true, review: 'none' }); edit(w, '04-verdicts.md', 'Simulate a decline | UNVERIFIED | browser-evidence.md | |', 'Order stayed unpaid after a decline | PASS | browser-evidence.md | 05-after/run.log |'); write(w, '05-after/run.log', 'T-17: declined the card, the order stayed unpaid, retry worked'); return w; };
const report = (t, line) => { const w = small(t); write(w, '06-report.md', `[a](00-contract.md) [b](04-verdicts.md) https://github.com/example/example/pull/1\n![x](01-before/before-form-320.png) ![y](05-after/after-form-320.png)\n${line}`); return w; };
test('other stages: cases that used to pass', async (t) => {
  const cases = {
    'S0 reading method is a letter': [small, (w) => edit(w, 'reading-ledger.md', 'Synthetic fixture', 'x'), 0, /method "x" does not say/],
    'S1 sections are a letter': [small, (w) => edit(w, '00-contract.md', /Save form fixture/g, 'x'), 1, /section "사람" is empty or a placeholder/],
    'S1 exclusion reason is a letter': [small, (w) => edit(w, '00-contract.md', 'Outside this synthetic scope', 'x'), 1, /a concrete reason/],
    'S2 before capture is blank': [small, (w) => write(w, '01-before/before-form-320.png', blank(320, 200)), 2, /before-form-320\.png: blank/],
    'S5 evidence is a letter': [small, (w) => edit(w, '04-verdicts.md', 'Save button visible at entry', 'x'), 5, /"x" is a placeholder/],
    'S5 proof is about something else': [runtime, (w) => write(w, '05-after/run.log', 'groceries: milk, bread, apples and rice for the weekend'), 5, /does not mention T-17/],
    'S5 runtime rule proved by a picture': [runtime, (w) => edit(w, '04-verdicts.md', '05-after/run.log', '05-after/after-form-320.png'), 5, /T-17 needs a record of running it/],
    'S6 after is a copy of before': [small, (w) => fs.copyFileSync(path.join(w, '01-before/before-form-320.png'), path.join(w, '05-after/after-form-320.png')), 6, /shows the same picture/],
    'S6 after capture is blank': [small, (w) => write(w, '05-after/after-form-320.png', blank(320, 200)), 6, /after-form-320\.png: blank/],
    'S7 report quotes a failed gate': [(t2) => report(t2, 'RESULT: FAIL (S0..S6)'), () => {}, 7, /last quoted gate line is RESULT: FAIL/],
  };
  for (const [name, [make, spoil, stage, failure]] of Object.entries(cases)) await t.test(name, (t2) => { const w = make(t2); check(w, stage === 7 ? 6 : stage); spoil(w); check(w, stage, failure); });
  await t.test('an unchanged screen passes when the contract says why', (t2) => {
    const w = small(t2); fs.copyFileSync(path.join(w, '01-before/before-form-320.png'), path.join(w, '05-after/after-form-320.png'));
    edit(w, '00-contract.md', 'existing_ui: yes', 'existing_ui: yes\nunchanged: form-320\nunchanged_reason: 저장 순서만 바뀌고 화면은 같다'); check(w, 6);
  });
  await t.test('a finished report passes', (t2) => check(report(t2, 'RESULT: PASS (S0..S6)'), 7));
});
