import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { COMMON_RULES, loadGuardrails } from '../skills/task-first-frontend/scripts/guardrails.mjs';
import { TRACE, boardText, check, edit, fixture, picture, refs, review, reviewDoc, run, skill, stateDoc, verdictReview } from './helpers.mjs';

test('S1 requires the state design ledger entry and an explicit review decision', t => {
  check(fixture(t, { omitDoc: stateDoc }), 1, /required reading for S1.*state-design\.md/);
  check(fixture(t, { review: '' }), 1, /set client_review in 00-contract/);
  check(fixture(t, { review: 'none', reason: '' }), 1, /set client_review_reason/);
  check(fixture(t, { scope: 'design-only', common: true }), 1, /design-only cannot verify implementation/);
  check(fixture(t, { scope: 'design-only', review: 'existing', common: true }), 1);
});

test('copy-only changes pass S6 without runtime reading or UI rows', t => {
  check(fixture(t, { review: 'none', reason: 'Button wording only', omitDoc: reviewDoc }), 6);
});

test('S5 requires the review document, eight decisions and expectations for changed behavior', t => {
  check(fixture(t, { omitDoc: reviewDoc }), 5, /required reading for S5.*client-runtime-review/);
  check(fixture(t, { omitUi: 'UI-08' }), 5, /missing client review rows: UI-08/);
  check(fixture(t, { expected: '' }), 5, /expected behavior/);
  check(fixture(t, { applies: 'optional' }), 5, /use required for applicable UI rules/);
});

test('existing code is judged at S5', t => {
  check(fixture(t, { review: 'existing' }), 5, /completion blocked.*UI-02/);
  check(fixture(t, { review: 'existing', verdict: 'PASS', expected: '', evidence: 'Source trace confirms the request ID guard' }), 5);
});

test('a plan passes S5 only; S6 requires a final verdict with evidence', t => {
  const pending = fixture(t);
  check(pending, 5);
  check(pending, 6, /\[S6\] FAIL.*post-change evidence for: UI-02/);
  const table = path.join(pending, '04-verdicts.md');
  const plan = fs.readFileSync(table, 'utf8');
  fs.writeFileSync(table, plan.replace('Reverse the two responses | UNVERIFIED', ' | PASS'));
  check(pending, 6, /PASS needs evidence/);
  fs.writeFileSync(table, plan.replace('Reverse the two responses | UNVERIFIED', 'Observed B after late A | PASS'));
  check(pending, 6);
});

test('S1 accounts for all 190 rules, checks declared topics and reads selected rulebooks', t => {
  const options = { payment: true, review: 'none' };
  const w = fixture(t, options);
  check(w, 1);
  check(fixture(t, { ...options, omitDoc: 'guardrails/references/rules-technologies.md' }), 1, /required reading for S1.*rules-technologies/);
  edit(w, '00-contract.md', '| T-17 | runtime', '| T-17 | no');
  check(w, 1, /T-17: declared topic applies/);
  edit(w, '00-contract.md', '| T-17 | no', '| T-17 | exception');
  check(w, 1);
  edit(w, '00-contract.md', /\| T-17 \| exception[^\n]+\n/, '');
  check(w, 1, /missing guardrail decisions: T-17/);
});

test('common rules cannot be excluded because a topic sounds like an Apple feature', t => {
  assert.equal(new Set(COMMON_RULES).size, 43);
  const w = fixture(t, { common: true, review: 'none' });
  edit(w, '00-contract.md', 'scope: small-fix', 'scope: implement');
  check(w, 1);
  edit(w, '00-contract.md', /\| (F-02[^|]*) \| runtime/, '| $1 | design');
  check(w, 1, /F-02: this rule is proved by running it/);
  edit(w, '00-contract.md', /\| (F-02[^|]*) \| design/, '| $1 | runtime');
  edit(w, '00-contract.md', ', I-10, I-11', '');
  fs.appendFileSync(path.join(w, '00-contract.md'), '\n| I-10, I-11 | no | There is no VoiceOver feature |');
  check(w, 1, /I-10: common rule for every screen/);
  edit(w, '00-contract.md', '| I-10, I-11 | no | There is no VoiceOver feature |', '| I-10 | runtime | Names are needed |\n| I-11 | exception | Wall display without any input |');
  check(w, 1);
});

test('the draft includes every source ID once and leaves applicability for the agent', () => {
  const draft = spawnSync(process.execPath, [path.join(skill, 'scripts/guardrails.mjs')], { encoding: 'utf8' });
  assert.equal(draft.status, 0, draft.stderr);
  const ids = draft.stdout.match(/\b[FPCIT]-\d{2}\b/g);
  assert.equal(ids.length, 190);
  assert.deepEqual(new Set(ids), new Set(loadGuardrails(skill).keys()));
  assert.ok(draft.stdout.split('\n').slice(2).filter(Boolean).every(line => line.includes('| unknown |')));
});

test('unresolved scope can be recorded at S1 but cannot silently become N/A or pass implementation', t => {
  const w = fixture(t, { payment: true, review: 'none' });
  edit(w, '00-contract.md', '| T-17 | runtime', '| T-17 | unknown');
  check(w, 1);
  check(w, 6, /completion blocked: required row\(s\) UNVERIFIED: T-17/);
  edit(w, '04-verdicts.md', '| T-17 | required', '| T-17 | no');
  check(w, 5, /unresolved scope requires required\/UNVERIFIED/);
});

test('S5 checks scope against verdicts, method files and evidence', t => {
  const options = { payment: true, review: 'none' };
  check(fixture(t, { ...options, omitDoc: 'verification/references/usability-review.md' }), 5, /required reading for S5.*usability-review/);
  const w = fixture(t, options);
  check(w, 5);
  edit(w, '04-verdicts.md', '| T-17 | required', '| T-17 | no');
  check(w, 5, /verdict disagrees with S1 applicability for T-17/);
  edit(w, '04-verdicts.md', /\| T-17 \| no[^\n]+/, '');
  check(w, 5, /missing scoped rules: T-17/);
  edit(w, '04-verdicts.md', 'usability-review.md', 'invented-review.md');
  check(w, 5, /select a verification method/);
});

test('S6 rejects planned payment checks and design-only evidence; S7 preserves the links', t => {
  const w = fixture(t, { payment: true, review: 'none' });
  check(w, 6, /\[S6\] FAIL T-17: S6 needs PASS/);
  const line = 'Simulate a decline | UNVERIFIED | browser-evidence.md | |';
  const proof = 'Decline and retry observed | PASS | browser-evidence.md | ';
  edit(w, '04-verdicts.md', line, proof + '01-before/before-form-320.png |');
  check(w, 6, /\[S6\] FAIL T-17: S6 needs PASS/);
  edit(w, '04-verdicts.md', proof + '01-before/before-form-320.png', proof + '05-after/payment.log');
  check(w, 6, /PASS requires a proof file/);
  fs.writeFileSync(path.join(w, '05-after/payment.log'), 'T-17: synthetic declined order stayed unpaid, then the retry succeeded');
  check(w, 6);
  fs.writeFileSync(path.join(w, '06-report.md'), [
    '[case](00-contract.md)', '[branch](https://github.com/example/example/tree/test)',
    '![before](01-before/before-form-320.png)', '![after](05-after/after-form-320.png)',
  ].join('\n'));
  check(w, 7, /link to 04-verdicts.md/);
  fs.appendFileSync(path.join(w, '06-report.md'), '\n[results](04-verdicts.md)');
  check(w, 7);
});

test('normal redesign traces a payment rule through alternatives, selection, verification and report', t => {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('comparison board rendering needs FFmpeg');
  const w = fixture(t, { payment: true, common: true, review: 'changes', verdict: 'PASS', evidence: 'Request guard verified' });
  const width = 320, height = 200;
  const save = (name, data) => fs.writeFileSync(path.join(w, name), data);
  edit(w, '00-contract.md', 'scope: small-fix', 'scope: implement\nalternatives: 2\nalternatives_reason: compare two variants\nalt_source: imagegen\ntypical_scale: 주문 3건');
  edit(w, '00-contract.md', 'ref_tags: screens', 'ref_tags: paywall');
  fs.mkdirSync(path.join(w, '03-alts/boards'), { recursive: true });
  refs(w, width, height);
  const boardFile = '03-alts/boards/board.md';
  for (const [i, alt] of ['a', 'b'].entries()) save('03-alts/alt-' + alt + '-' + width + '.png', picture(width, height, 20 + i));
  save(boardFile, boardText(['a', 'b'], [`| ${COMMON_RULES.filter(id => id !== 'F-01').join(', ')} | all | Shared screen decisions |`, '| F-01, T-16 | all | Show order total before approval |', '| T-17 | a | Reserve space for decline and retry |']));
  run('compose.mjs', w, 'all');
  check(w, 4, /need 2 fresh reviewers/);
  review(w);
  check(w, 4, /alternative b missing design decisions for T-17/);
  edit(w, boardFile, '| T-17 | a |', '| T-17 | all |');
  check(w, 4);
  check(w, 5, /selected alternative id/);
  edit(w, '00-contract.md', 'scope: implement', 'scope: implement\nselected_alt: b');
  check(w, 5);
  const report = ['[contract](00-contract.md)', '[designs](03-alts/boards/board.md)', '[checks](04-verdicts.md)',
    '[branch](https://github.com/example/example/tree/test)', `![before](01-before/before-form-${width}.png)`];
  for (const alt of ['a', 'b']) report.push(`![board](03-alts/boards/board-${alt}.png)`, `![comparison](03-alts/compare/compare-${alt}-${width}.png)`);
  save('06-report.md', report.join('\n'));
  edit(w, '00-contract.md', 'scope: implement', 'scope: design-only');
  edit(w, '00-contract.md', 'client_review: changes', 'client_review: existing');
  check(w, 5, /04-verdict-review\.md missing/);
  verdictReview(w);
  check(w, 5);
  check(w, 7, /must say that the UI is 미검증/);
  fs.appendFileSync(path.join(w, '06-report.md'), '\n설계만 했고 UI는 미검증이다.\n[검토](04-verdict-review.md)\n' + TRACE.join('\n'));
  check(w, 7);
  edit(w, '00-contract.md', 'scope: design-only', 'scope: implement');
  edit(w, '00-contract.md', 'client_review: existing', 'client_review: changes');
  check(w, 6, /T-17: S6 needs PASS/);
  save('05-after/payment.log', 'T-17 fixture: decline shown, order unpaid, retry available');
  edit(w, '04-verdicts.md', 'Simulate a decline | UNVERIFIED | browser-evidence.md | |',
    'Order remained unpaid after decline | PASS | browser-evidence.md | 05-after/payment.log |');
  check(w, 6, /00-contract\.md changed after this review/);
  verdictReview(w);
  check(w, 6, /built-320\.png missing/);
  run('compose.mjs', w, 'built');
  check(w, 6, /05-after\/built\.md/);
  save('05-after/built.md', ['| 항목 | 시안 | 구현 | 판단 |', '| --- | --- | --- | --- |', ...['색', '글꼴', '간격', '정보 순서'].map((k) => `| ${k} | 시안의 ${k} | 구현의 ${k} | 같음 |`)].join('\n'));
  check(w, 6);
  fs.appendFileSync(path.join(w, '06-report.md'), `\n![after](05-after/after-form-${width}.png)\n![built](05-after/built-${width}.png)`);
  check(w, 7, /table 과업 \| 이전 \| 이후 \| 확인 방법 missing/);
  fs.appendFileSync(path.join(w, '06-report.md'), '\n\n| 과업 | 이전 | 이후 | 확인 방법 |\n| --- | --- | --- | --- |\n| T1 | 두 번 스크롤 | 첫 화면에서 찾음 | 같은 주문으로 직접 해 봄 |');
  check(w, 7);
  edit(w, '06-report.md', '02-refs/ref-0.png', '참고 화면');
  check(w, 7, /C-01 must name an existing reference/);
});
