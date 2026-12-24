// Follows the intent of a job through its files: task -> state -> reference -> style source -> alternative -> build -> report.
// gate.mjs calls these with its reporter { pass, fail, warn, na, info }.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isFile, sha256, parseTables, findTable, kvList, parseCrop, cropFits, imageDims, isEmpty } from './lib.mjs';
import { isThin } from './evidence.mjs';

const read = (p) => (isFile(p) ? fs.readFileSync(p, 'utf8') : '');
export function rowsOf(md, cols) {
  const t = findTable(parseTables(md || ''), cols);
  return t ? t.rows.map((r) => ({ line: r.line, ...Object.fromEntries(cols.map((c) => [c, t.get(r, c)])) })) : null;
}
const altOf = (v) => v.toLowerCase().replace(/^alt-/, '');
// Every id needs its own row and every other column a real sentence.
function cover(rep, md, where, cols, ids, { min = 4, key = (v) => v } = {}) {
  const rows = rowsOf(md, cols);
  if (!rows) { rep.fail(`${where}: table ${cols.join(' | ')} missing`); return null; }
  let ok = true;
  for (const id of ids) {
    const row = rows.find((r) => key(r[cols[0]]) === id);
    if (!row) { rep.fail(`${where}: no ${cols[0]} row for ${id} (${cols.join(' | ')})`); ok = false; continue; }
    const thin = cols.slice(1).filter((c) => isThin(row[c], min) && row[c] !== '없음');
    if (thin.length) { rep.fail(`${where} line ${row.line}: ${id} needs a real ${thin.join(', ')}`); ok = false; }
  }
  if (ok) rep.pass(`${where}: ${cols[0]} table covers ${[...ids].join(', ')}`);
  return rows;
}

// ---------- S1 ----------
export const BASE_STATES = ['loading', 'empty', 'error', 'long'];
export function checkContract(md, c, rep) {
  c.states = kvList(c.kv, 'states').map((s) => s.toLowerCase());
  c.themes = kvList(c.kv, 'themes').map((s) => s.toLowerCase());
  if (c.scope === 'small-fix') return;
  const first = (v) => v.split(/[\s:.]/)[0];
  cover(rep, md, '00-contract.md', ['과업', '완료 조건', '실패 비용', '근거'], c.tasks, { key: first });
  const left = BASE_STATES.filter((s) => !c.states.includes(s));
  if (left.length && isThin(c.kv.states_reason, 10)) rep.fail(`00-contract.md: states omits ${left.join(', ')} without states_reason (states: loading, empty, error, long, ...)`);
  if (c.states.some((s) => !/^[a-z0-9]+$/.test(s))) rep.fail('00-contract.md: states must be ids of letters and digits');
  cover(rep, md, '00-contract.md', ['상태', '보일 내용', '다음 행동', '나타나면 안 되는 것'], c.states, { key: first });
  if (!c.themes.length || c.themes.some((t) => !['light', 'dark'].includes(t))) rep.fail('00-contract.md: themes must list light, dark or both, as the product supports');
  if (c.existing === 'yes' && isThin(c.kv.base_ref, 6)) rep.fail('00-contract.md: base_ref missing (commit and address the before captures show)');
  const src = c.kv.style_source;
  if (!['library', 'brand', 'unavailable'].includes(src)) rep.fail('00-contract.md: style_source must be library (company reports and pitch decks), brand (an existing brand decides) or unavailable');
  else if (src !== 'library' && isThin(c.kv.style_reason, 10)) rep.fail(`00-contract.md: style_source ${src} needs style_reason`);
}

// ---------- S2 ----------
export function checkBeforeNotes(work, c, rep) {
  if (c.scope === 'small-fix' || c.existing !== 'yes') return;
  cover(rep, read(path.join(work, '01-before', 'notes.md')), '01-before/notes.md', ['화면', '잘 되는 점', '문제', '사용자 영향'], c.screens);
}

// ---------- S3 ----------
export const PDF_COLUMNS = ['파일명', 'PDF 쪽', '캡처 파일', '관찰', '적용할 시안 요소'];
const ORIGIN = ['shipped', 'concept', 'doc', 'unknown'], SEEN = ['used', 'recorded', 'still', 'doc'];
export function checkOrigins(md, c, rep) {
  const rows = rowsOf(md, ['file', 'task', 'origin', 'seen']); const shipped = new Set();
  if (!rows) { rep.fail('02-refs/INDEX.md: borrow table needs origin (shipped|concept|doc|unknown) and seen (used|recorded|still|doc)'); return shipped; }
  let ok = true;
  for (const r of rows) {
    if (!ORIGIN.includes(r.origin) || !SEEN.includes(r.seen)) { rep.fail(`INDEX.md line ${r.line} ${r.file}: origin must be ${ORIGIN.join('|')} and seen ${SEEN.join('|')}`); ok = false; }
    if (r.origin === 'shipped') shipped.add(path.basename(r.file).toLowerCase());
  }
  for (const t of c.tasks) if (!rows.some((r) => r.origin === 'shipped' && r.task.split(/[,\s]+/).includes(t))) { rep.fail(`task ${t}: no screen of a shipped product among its references`); ok = false; }
  if (ok) rep.pass('references: origin and how each was seen are recorded; every task has a shipped screen');
  return shipped;
}
export function libraryDir() {
  const dir = process.env.TASK_FIRST_REPORTS_DIR || path.join(os.homedir(), 'Documents', '기업 공개 리포트 및 피치덱');
  return fs.existsSync(dir) ? dir : null;
}
const nfc = (s) => s.normalize('NFC').toLowerCase();

// ---------- S4 ----------
// The look of an alternative comes from real company documents: compared, one adopted, and tied to color, type and numbers.
export function checkStyle(work, md, c, ids, rep, manifest) {
  const src = c.kv.style_source;
  if (src === 'unavailable') { rep.warn(`style: no company documents used (${c.kv.style_reason})`); return; }
  if (src === 'brand') { rep.pass(`style: the existing brand decides (${c.kv.style_reason})`); return; }
  if (src !== 'library') return;
  const index = read(path.join(work, '02-refs', 'INDEX.md'));
  const docs = rowsOf(index, PDF_COLUMNS) || [], cand = rowsOf(index, ['alt', '파일명', 'PDF 쪽', '채택', '이유']);
  if (!cand) { rep.fail('INDEX.md: style candidate table (alt | 파일명 | PDF 쪽 | 채택 | 이유) missing; find pages with scripts/report-pages.py search'); return; }
  const lib = libraryDir(), names = lib ? new Set(fs.readdirSync(lib, { recursive: true }).map((f) => nfc(path.basename(String(f))))) : null;
  if (!lib) rep.warn('style: the document library is not on this computer; file names were not checked');
  const capture = (v) => path.basename(/^\[[^\]]*\]\((.+)\)$/.exec(v)?.[1] ?? v).toLowerCase();
  const main = new Map(); let ok = true; const bad = (m) => { rep.fail(m); ok = false; };
  for (const id of ids) {
    const mine = cand.filter((r) => altOf(r.alt) === id), files = new Set(mine.map((r) => nfc(r.파일명))), taken = mine.filter((r) => /^(예|yes|o|채택)$/i.test(r.채택));
    if (files.size < 3) bad(`style: alternative ${id} compared ${files.size} document(s); compare pages from at least 3`);
    for (const r of mine) { if (isThin(r.이유, 6)) bad(`INDEX.md line ${r.line}: say why this page fits or does not`); if (names && !names.has(nfc(r.파일명))) bad(`INDEX.md line ${r.line}: "${r.파일명}" is not in the document library`); }
    if (!taken.length) { bad(`style: alternative ${id} adopted no document page`); continue; }
    for (const r of taken) if (!docs.some((d) => nfc(d.파일명) === nfc(r.파일명) && d['PDF 쪽'] === r['PDF 쪽'])) bad(`INDEX.md line ${r.line}: adopted page has no row in the document evidence table (${PDF_COLUMNS.join(' | ')})`);
    main.set(id, new Set(taken.map((r) => nfc(r.파일명))));
  }
  const list = [...main]; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if ([...list[i][1]].every((f) => list[j][1].has(f)) && list[i][1].size === list[j][1].size) bad(`style: alternatives ${list[i][0]} and ${list[j][0]} take their look from the same document(s)`);
  const cols = ['alt', 'style', 'ref_file', 'ref_crop', 'alt_crop', '가져온 것', '바꾼 것'], rows = rowsOf(md, cols);
  if (!rows) { rep.fail(`board.md: style table (${cols.join(' | ')}) missing`); return; }
  for (const id of ids) {
    const mine = rows.filter((r) => altOf(r.alt) === id), own = docs.filter((d) => main.get(id)?.has(nfc(d.파일명))).map((d) => capture(d['캡처 파일']));
    for (const need of ['색', '글꼴', '숫자']) if (!mine.some((r) => r.style.includes(need))) bad(`board.md: alternative ${id} has no style row for ${need}`);
    const alt = ['png', 'webp'].map((e) => path.join(work, '03-alts', `alt-${id}-${Math.max(...c.widths)}.${e}`)).find(isFile);
    for (const r of mine) {
      const file = path.join(work, '02-refs', r.ref_file), rc = parseCrop(r.ref_crop), ac = parseCrop(r.alt_crop);
      if (!isFile(file) || !rc || !cropFits(rc, imageDims(file)) || !ac || !alt || !cropFits(ac, imageDims(alt))) bad(`board.md line ${r.line}: style row needs a 02-refs image and x,y,w,h inside both images`);
      if (isThin(r['가져온 것'], 4) || isThin(r['바꾼 것'], 2)) bad(`board.md line ${r.line}: say what was taken and what was changed`);
    }
    if (mine.filter((r) => own.includes(path.basename(r.ref_file).toLowerCase())).length < 2) bad(`style: alternative ${id} ties fewer than 2 decisions to its adopted document`);
    const img = path.join(work, '03-alts', 'boards', `style-${id}.png`);
    if (!isFile(img)) bad(`03-alts/boards/style-${id}.png missing (run scripts/compose.mjs <work> all)`);
    else { const m = manifest(img, 'style'); const want = mine.map((r) => [path.basename(r.ref_file), r.ref_crop, r.alt_crop].join('|').replace(/\s/g, '')).sort().join(); if (!m || (m.rows || []).map((r) => [r.ref_file, r.ref_crop, r.alt_crop].join('|')).sort().join() !== want) bad(`03-alts/boards/style-${id}.png: made from other rows; rerun scripts/compose.mjs`); }
  }
  if (ok) rep.pass(`style: ${[...main].map(([k, v]) => k + ':' + [...v][0]).join(', ')}`);
}
export function checkDirections(md, ids, rep) { cover(rep, md, 'board.md', ['alt', '푸는 문제', '장점', '비용과 위험', '확인할 과업'], [...ids], { key: altOf, min: 2 }); }
export function checkFonts(work, md, c, rep, ink) {
  if (c.kv.style_source === 'brand' || c.altSource !== 'html') return;
  const rows = rowsOf(md, ['후보', '비교 이미지', '고른 이유']);
  if (!rows || new Set(rows.map((r) => r.후보.toLowerCase())).size < 2) { rep.fail('board.md: font comparison (후보 | 비교 이미지 | 고른 이유) needs at least 2 candidates set in the same alternative (AS-7)'); return; }
  let ok = true; const seen = new Set();
  for (const r of rows) {
    const p = path.join(work, '03-alts', r['비교 이미지']);
    if (isEmpty(r['비교 이미지']) || !isFile(p) || imageDims(p).error) { rep.fail(`board.md line ${r.line}: comparison image "${r['비교 이미지']}" not found in 03-alts`); ok = false; continue; }
    if (!ink(p)) ok = false;
    if (seen.has(sha256(p))) { rep.fail(`board.md line ${r.line}: ${r.후보} shows the same picture as another candidate`); ok = false; } seen.add(sha256(p));
    if (isThin(r['고른 이유'], 6)) { rep.fail(`board.md line ${r.line}: say why ${r.후보} was chosen or not`); ok = false; }
  }
  if (ok) rep.pass(`fonts: ${rows.length} candidates compared`);
}
export function checkShippedBar(md, shipped, rep) {
  for (const r of rowsOf(md, ['alt', 'fidelity_ref']) || []) if (r.fidelity_ref && !shipped.has(path.basename(r.fidelity_ref).toLowerCase())) rep.fail(`board.md line ${r.line}: fidelity_ref ${r.fidelity_ref} is not marked shipped in INDEX.md`);
}

// ---------- S6 ----------
export function checkBuilt(work, c, rep, manifest) {
  if (c.scope !== 'implement') return;
  const screen = c.kv.compare_screen || c.screens[0], id = c.kv.selected_alt; let ok = true;
  for (const w of c.widths) {
    const img = path.join(work, '05-after', `built-${w}.png`);
    if (!isFile(img)) { rep.fail(`05-after/built-${w}.png missing (selected alternative beside the implementation; run scripts/compose.mjs <work> built)`); ok = false; continue; }
    const files = (manifest(img, 'built')?.inputs || []).map((i) => i.file.toLowerCase());
    if (!files.some((f) => f.startsWith(`03-alts/alt-${id}-${w}.`)) || !files.some((f) => f.startsWith(`05-after/after-${screen}-${w}.`.toLowerCase()))) { rep.fail(`05-after/built-${w}.png: not made from alternative ${id} and after-${screen}-${w}`); ok = false; }
  }
  if (ok) rep.pass('built: selected alternative and implementation shown side by side');
  cover(rep, read(path.join(work, '05-after', 'built.md')), '05-after/built.md', ['항목', '시안', '구현', '판단'], ['색', '글꼴', '간격', '정보 순서'], { min: 2 });
}

// ---------- S7 ----------
export function checkReportTrace(work, md, c, rep) {
  if (c.scope === 'small-fix') return;
  const cols = ['changeID', '사용자 문제', '근거', '바꾼 곳', '확인', '남은 한계'], rows = rowsOf(md, cols);
  if (!rows?.length) rep.fail(`06-report.md: change table (${cols.join(' | ')}) missing`);
  else {
    let ok = true;
    for (const r of rows) {
      const proof = r.근거.match(/[\w./가-힣-]+\.(png|webp|md)/gi) || [];
      if (!/^[A-Z]+-\d+$/i.test(r.changeID) || cols.slice(1).some((k) => isThin(r[k], 2) && r[k] !== '없음')) { rep.fail(`06-report.md line ${r.line}: change row is incomplete`); ok = false; }
      if (!proof.length || proof.some((p) => !isFile(path.join(work, p)))) { rep.fail(`06-report.md line ${r.line}: ${r.changeID} must name an existing reference or before capture as its reason`); ok = false; }
    }
    if (ok) rep.pass(`report: ${rows.length} change(s) traced from problem and reference to the check`);
  }
  if (c.scope === 'implement' && c.existing === 'yes') cover(rep, md, '06-report.md', ['과업', '이전', '이후', '확인 방법'], c.tasks, { key: (v) => v.split(/[\s:.]/)[0], min: 2 });
  const lines = md.split(/\r?\n/), at = lines.findIndex((l) => /^#{1,6}\s.*미확인/.test(l));
  const body = at < 0 ? '' : lines.slice(at + 1, (lines.slice(at + 1).findIndex((l) => /^#{1,6}\s/.test(l)) + 1 || lines.length) + at).join(' ');
  if (at < 0 || !body.trim()) rep.fail('06-report.md: section "미확인" missing (what was not checked, or 없음)');
}
