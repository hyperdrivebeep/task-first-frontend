import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { COMMON_RULES, loadGuardrails } from '../skills/task-first-frontend/scripts/guardrails.mjs';

export const skill = fileURLToPath(new URL('../skills/task-first-frontend/', import.meta.url));
export const gate = path.join(skill, 'scripts/gate.mjs');
export const stateDoc = 'verification/references/state-design.md';
export const reviewDoc = 'verification/references/client-runtime-review.md';
export const docs = [
  'work-folder.md', 'reading-and-delegation.md', 'discovery-and-tasks.md',
  'guardrails/SKILL.source.md', 'guardrails/references/method.md', stateDoc,
  'audit-and-research.md', 'guides/01-good-ui-ux-reference-guide.md',
  'guides/02-no-ai-slop-mobile-web-ui-ux.md', 'design-and-ideation.md', 'anti-slop.md', 'review-criteria.md',
  'guardrails/references/rules-foundations.md', 'guardrails/references/rules-patterns.md',
  'guardrails/references/standards-and-scope.md', 'verification/SKILL.source.md',
  reviewDoc, 'implementation-and-validation.md', 'verification/references/browser-evidence.md',
  'guardrails/references/rules-components.md', 'guardrails/references/rules-inputs.md',
  'guardrails/references/rules-technologies.md', 'verification/references/usability-review.md',
];
export const uiIds = Array.from({ length: 8 }, (_, i) => 'UI-0' + (i + 1));

// PNG with a different arrangement of blocks per seed, so captures are neither blank nor alike.
function crc32(b) { let c = -1; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return (c ^ -1) >>> 0; }
export function encodePng(w, h, rgb) {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function picture(w, h, seed) {
  const rgb = Buffer.alloc(w * h * 3, 255); let s = seed * 7919 + 1; const next = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
  for (let i = 0; i < 24; i++) { const x = next(w), y = next(h), bw = 1 + next(w / 3), bh = 1 + next(h / 5), c = [next(200), next(200), next(200)]; for (let yy = y; yy < Math.min(h, y + bh); yy++) for (let xx = x; xx < Math.min(w, x + bw); xx++) c.forEach((v, k) => { rgb[(yy * w + xx) * 3 + k] = v; }); }
  return encodePng(w, h, rgb);
}
export function run(script, ...args) {
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts', script), ...args.map(String)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout;
}
// Fills the sheets the way two outside reviewers would.
export function review(work, score = 3) {
  for (const name of ['first', 'second']) {
    run('review-sheet.mjs', work, name); const file = path.join(work, '03-alts/reviews/review-' + name + '.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
      .replace(/^\| (\w+) \| (R-\d) ([^|]+)\| \| \| \|$/gm, (_, id, k, label) => '| ' + [id, k + ' ' + label.trim(), score, '0,0,100,100', name + ' 검토: ' + id + '안의 ' + k + ' 자리에 제목과 목록이 보인다'].join(' | ') + ' |')
      .replace(/^\| (\w+) \| \| \| \|$/gm, (_, id) => '| ' + id + ' | P3 | 0,0,100,100 | 제목 아래 여백이 조금 좁다 |'));
  }
}
// board.md with every table S4 reads. note(alt, n) lets a test spoil one cell.
export function boardText(ids, rules, extra = '') {
  const out = ['| alt | element | ref_file | ref_crop | alt_crop | 가져온 것 | 바꾼 것 |', '| --- | --- | --- | --- | --- | --- | --- |', ...ids.map((a) => '| ' + a + ' | total | ref-0.png | 0,0,32,32 | 0,0,32,32 | alignment | labels |'),
    '', '| alt | check | result | note |', '| --- | --- | --- | --- |', ...ids.flatMap((a) => Array.from({ length: 10 }, (_, i) => '| ' + a + ' | AS-' + (i + 1) + ' | PASS | ' + a + '안 화면에서 항목 ' + (i + 1) + '번을 확인한 결과 |')),
    '', '| alt | fidelity_ref | 맞춘 것 | 아직 다른 것 |', '| --- | --- | --- | --- |', ...ids.map((a) => '| ' + a + ' | ref-0.png | 제목 크기 | 줄 간격 |'), '', extra, '', '| rule_id | alt | decision |', '| --- | --- | --- |', ...rules];
  return out.join('\n');
}
export function refs(work, w, h) {
  fs.mkdirSync(path.join(work, '02-refs'), { recursive: true });
  const index = ['| file | url | captured_at | platform | product | task | part | principle | not_borrowed |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const [i, host] of ['screensdesign.com', 'example.org', 'example.org'].entries()) { fs.writeFileSync(path.join(work, '02-refs/ref-' + i + '.png'), picture(w, h, 10 + i)); index.push('| ref-' + i + '.png | https://' + host + '/' + i + ' | 2026-11-25 | web | fixture | T1 | total | hierarchy of totals | brand |'); }
  index.push('', '| site | status | reason |', '| --- | --- | --- |', '| ScreensDesign | visited | fixture |');
  fs.writeFileSync(path.join(work, '02-refs/INDEX.md'), index.join('\n'));
}

export function fixture(t, { review = 'changes', reason = 'Save request handling', scope = 'small-fix',
                      omitDoc, omitUi, verdict = 'UNVERIFIED', expected = 'Only B remains selected',
                      evidence = 'Reverse the two responses', applies = 'required', payment = false, common = false } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'task-first-review-test-'));
  t.after(() => {
    assert.equal(path.dirname(work), path.resolve(os.tmpdir()));
    fs.rmSync(work, { recursive: true, force: true });
  });
  const write = (name, value) => fs.writeFileSync(path.join(work, name), value);
  const files = ['SKILL.md', ...docs.filter(doc => doc !== omitDoc).map(doc => 'references/' + doc)];
  const ledger = files.map(file => {
    const fullPath = path.join(skill, file);
    const count = fs.readFileSync(fullPath, 'utf8').replace(/\n$/, '').split('\n').length;
    return `| ${fullPath} | ${count} | ${count} | Synthetic fixture |`;
  });
  write('reading-ledger.md', ['| path | total_lines | last_line_read | method |', '| --- | --- | --- | --- |', ...ledger].join('\n'));
  const catalog = [...loadGuardrails(skill).keys()];
  const shared = common ? COMMON_RULES.filter(id => id !== 'F-01') : [];
  const excluded = catalog.filter(id => id !== 'F-01' && !shared.includes(id) && !(payment && ['T-16', 'T-17'].includes(id)));
  write('00-contract.md', [
    '```gate', 'widths: 320', 'widths_reason: test fixture', 'screens: form', 'tasks: T1',
    'existing_ui: yes', 'ref_tags: screens', 'scope: ' + scope, 'client_review: ' + review,
    'client_review_reason: ' + reason, 'guardrail_topics: design-principles' + (payment ? ', payment' : ''), '```',
    ...['people', 'journey', 'ideal', 'fixed case', 'states'].map(s => '## ' + s + '\nSave form fixture'),
    '| rule_id | applicability | reason |', '| --- | --- | --- |',
    '| F-01 | design | The person must find the first action |',
    ...(payment ? ['| T-16 | design | Order total before payment |', '| T-17 | runtime | Confirm settlement |'] : []),
    ...(common ? [`| ${shared.join(', ')} | design | Holds for every screen |`] : []),
    `| ${excluded.join(', ')} | no | Outside this synthetic scope |`,
  ].join('\n'));
  for (const [dir, prefix, seed] of [['01-before', 'before', 1], ['05-after', 'after', 2]]) {
    fs.mkdirSync(path.join(work, dir));
    write(dir + '/' + prefix + '-form-320.png', picture(320, 200, seed));
  }
  const ruleDir = path.join(skill, 'references/guardrails/references');
  const requiredIds = fs.readdirSync(ruleDir).filter(name => name.startsWith('rules-')).flatMap(name =>
    [...fs.readFileSync(path.join(ruleDir, name), 'utf8').matchAll(/^- \[([FP]-\d{2})\]/gm)].map(match => match[1]));
  const rows = ['| rule_id | applies | expected | evidence | verdict | method | proof |', '| --- | --- | --- | --- | --- | --- | --- |',
    `| ${requiredIds.filter(id => id !== 'F-01' && !shared.includes(id)).join(', ')} | no | | Outside this fixture | N/A | | |`,
    '| F-01 | required | Save action visible | Save button visible at entry | PASS | usability-review.md | 05-after/after-form-320.png |'];
  if (common) rows.push(`| ${shared.join(', ')} | required | Holds on this screen | Checked on the fixture screen | PASS | usability-review.md | 05-after/after-form-320.png |`);
  if (payment) rows.push(
    '| T-16 | required | Total visible | Total shown above pay button | PASS | usability-review.md | 05-after/after-form-320.png |',
    '| T-17 | required | Decline offers retry | Simulate a decline | UNVERIFIED | browser-evidence.md | |');
  if (review !== 'none') {
    rows.push(`| UI-02 | ${applies} | ${expected} | ${evidence} | ${verdict} |`);
    const otherIds = uiIds.filter(id => id !== 'UI-02' && id !== omitUi);
    rows.push(`| ${otherIds.join(', ')} | no | | Outside this fixture | N/A |`);
  }
  write('04-verdicts.md', rows.join('\n'));
  return work;
}

export function check(work, stage, failure) {
  const run = spawnSync(process.execPath, [gate, work, '--stage', String(stage)], { encoding: 'utf8', env: { ...process.env, TFF_OFFLINE: '1' } });
  assert.equal(run.status, failure ? 1 : 0, run.stdout + run.stderr);
  if (failure) assert.match(run.stdout, failure);
}

export function edit(work, name, from, to) {
  const file = path.join(work, name);
  const original = fs.readFileSync(file, 'utf8');
  const changed = original.replace(from, to);
  assert.notEqual(changed, original);
  fs.writeFileSync(file, changed);
}
