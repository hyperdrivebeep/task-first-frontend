#!/usr/bin/env node
// Writes a blank review sheet for one outside reviewer and prints the hand-off text.
// Usage: node review-sheet.mjs <work> <name>   -> 03-alts/reviews/review-<name>.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, isFile, parseGateBlock, kvList, parseTables, findTable } from './lib.mjs';
import { REVIEW_CRITERIA, reviewImages } from './evidence.mjs';

const [workArg, name, mode] = process.argv.slice(2);
if (!workArg || !/^[a-z0-9-]{2,}$/.test(name || '') || (mode && mode !== 'verdicts')) { console.error('usage: node review-sheet.mjs <work> <name> [verdicts]'); process.exit(2); }
const work = path.resolve(workArg), dir = path.join(work, '03-alts');
const read = (p) => (isFile(p) ? fs.readFileSync(p, 'utf8') : '');
const kv = parseGateBlock(read(path.join(work, '00-contract.md')));
if (!kv) { console.error('review-sheet: 00-contract.md with a gate block is required'); process.exit(1); }
const F = String.fromCharCode(96).repeat(3), docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'references');
if (mode === 'verdicts') {
  const rules = (file, cols, take) => { const t = findTable(parseTables(read(path.join(work, file))), cols); return (t?.rows ?? []).filter((r) => take((c) => t.get(r, c))).map((r) => t.get(r, 'rule_id')); };
  const passed = rules('04-verdicts.md', ['rule_id', 'verdict'], (g) => g('verdict').toUpperCase() === 'PASS').flatMap((v) => v.split(/[,\s]+/).filter(Boolean));
  const out = path.join(work, '04-verdict-review.md');
  fs.writeFileSync(out, [F + 'gate', 'reviewer: ' + name, 'kind: agent', 'context: fresh', 'contract_sha256: ' + sha256(path.join(work, '00-contract.md')), 'verdicts_sha256: ' + sha256(path.join(work, '04-verdicts.md')), F, '',
    '## 합격으로 적힌 규칙', '| rule_id | 의견 | 본 것 |', '| --- | --- | --- |', ...passed.map((i) => `| ${i} | | |`), '',
    '## 해당 없음으로 뺀 규칙', '| rule_id | 의견 | 본 것 |', '| --- | --- | --- |', ...rules('00-contract.md', ['rule_id', 'applicability', 'reason'], (g) => ['no', 'exception'].includes(g('applicability'))).map((v) => `| ${v} | | |`), ''].join('\n'));
  console.log(['검토자에게 그대로 전달:', '', '너는 이 작업을 만들지 않은 검토자다. ' + path.join(docs, 'review-criteria.md') + '의 "판정 검토"와 ' + path.join(docs, 'guardrails', 'rule-tests.md') + '를 끝까지 읽는다.',
    path.join(work, '00-contract.md') + '와 ' + path.join(work, '04-verdicts.md') + '를 읽고, 적힌 근거 파일을 직접 열어 본다.', '합격 규칙은 불합격 기준에 걸리지 않는지, 뺀 규칙은 정말 이 화면에 해당하지 않는지 판단한다.', '의견은 동의 또는 반대로 적고 본 것을 줄마다 다르게 적는다. 저장: ' + out].join('\n'));
  process.exit(0);
}
const ids = new Set(fs.readdirSync(dir).map((n) => n.match(/^alt-([a-z0-9]+)-\d+\.(png|webp)$/i)?.[1]?.toLowerCase()).filter(Boolean));
const images = reviewImages(dir, ids, kvList(kv, 'widths').map(Number));
const t = findTable(parseTables(read(path.join(dir, 'boards', 'board.md'))), ['alt', 'fidelity_ref']);
const bars = (t?.rows ?? []).map((r) => `- ${t.get(r, 'alt')}: ${path.join(work, '02-refs', t.get(r, 'fidelity_ref'))}`);
const style = [...ids].map((id) => path.join(dir, 'boards', `style-${id}.png`)).filter(isFile);
const sheet = [F + 'gate', 'reviewer: ' + name, 'kind: agent', 'context: fresh', F, '', '## 본 이미지', '| image | sha256 |', '| --- | --- |',
  ...images.map((p) => `| ${path.basename(p)} | ${sha256(p)} |`), '', '## 점수', '| alt | criterion | score | region | evidence |', '| --- | --- | --- | --- | --- |',
  ...[...ids].flatMap((id) => Object.entries(REVIEW_CRITERIA).map(([k, v]) => `| ${id} | ${k} ${v} | | | |`)), '', '## 찾은 문제', '| alt | severity | region | problem |', '| --- | --- | --- | --- |',
  ...[...ids].map((id) => `| ${id} | | | |`), ''].join('\n');
const out = path.join(dir, 'reviews', `review-${name}.md`);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, sheet);
const guide = path.join(docs, 'review-criteria.md');
console.log(['검토자에게 그대로 전달:', '', '너는 이 시안을 만들지 않은 검토자다. ' + guide + '를 끝까지 읽고 기준대로 점수를 매긴다.', '이미지를 원본 크기로 직접 열어 본다:', ...images.map((p) => '- ' + p), '완성도 기준 화면:', ...bars, ...(style.length ? ['분위기의 근거(왼쪽 기업 자료, 오른쪽 시안):', ...style.map((p) => '- ' + p)] : []),
  '사용자와 과업은 ' + path.join(work, '00-contract.md') + '에서 읽는다. board.md의 자가 점검과 다른 검토자의 파일은 읽지 않는다.', '빈칸을 모두 채워 저장한다: ' + out].join('\n'));
