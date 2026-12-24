// Evidence rules shared by gate.mjs and review-sheet.mjs: filler text, two outside reviews, report links.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isFile, sha256, parseTables, findTable, parseGateBlock, parseCrop, cropFits, imageDims, findImage } from './lib.mjs';

const FILLER = /^(ok|okay|yes|no|good|fine|done|pass|passed|test|na|none|좋음|좋다|좋습니다|양호|양호함|이상없음|문제없음|확인|확인함|완료|통과|없음|해당없음|무관)$/i;
// True when a cell is a placeholder rather than an observation. It cannot tell whether a real sentence is true.
export function isThin(value, min = 4) {
  const t = (value || '').replace(/[^\p{L}\p{N}]/gu, '');
  return t.length < min || FILLER.test(t) || new Set(t).size < Math.min(3, min);
}

export const REVIEW_CRITERIA = { 'R-1': '첫눈에 할 일', 'R-2': '기준 화면 수준', 'R-3': '실제 데이터', 'R-4': '한 제품', 'R-5': '기본값 티', 'R-6': '반복 업무', 'R-7': '분위기의 근거' };
const SEVERITY = ['P0', 'P1', 'P2', 'P3'];
export function reviewImages(dir, ids, widths) { return [...ids].flatMap((id) => widths.map((w) => findImage(dir, `alt-${id}-${w}`))).filter(Boolean); }

// Two fresh reviewers (or one person) score the current captures. The maker's own PASS rows do not count here.
export function checkReviews(dir, ids, widths, { pass, fail, warn }) {
  const rdir = path.join(dir, 'reviews');
  const files = fs.existsSync(rdir) ? fs.readdirSync(rdir).filter((n) => /^review-[\w-]+\.md$/i.test(n)).sort() : [];
  const images = reviewImages(dir, ids, widths), widest = Math.max(...widths), names = new Set(), scores = new Map(), evidence = new Map(); let human = false, valid = 0;
  for (const n of files) {
    const label = 'reviews/' + n; let ok = true; const bad = (m) => { fail(label + ': ' + m); ok = false; };
    const md = fs.readFileSync(path.join(rdir, n), 'utf8'), kv = parseGateBlock(md) || {}, tables = parseTables(md);
    const name = (kv.reviewer || '').toLowerCase();
    if (isThin(name, 2) || names.has(name)) bad('reviewer must be a distinct name'); names.add(name);
    if (!['agent', 'human'].includes(kv.kind)) bad('kind must be agent or human');
    if (kv.kind === 'agent' && kv.context !== 'fresh') bad('an agent reviewer needs context: fresh (a separate agent that did not make the alternatives)');
    const it = findTable(tables, ['image', 'sha256']), seen = new Map((it?.rows ?? []).map((r) => [it.get(r, 'image').toLowerCase(), it.get(r, 'sha256')]));
    const stale = images.filter((p) => seen.get(path.basename(p).toLowerCase()) !== sha256(p)).map((p) => path.basename(p));
    if (stale.length) bad('did not review the current ' + stale.join(', ') + ' (make a new sheet with scripts/review-sheet.mjs and review again)');
    const st = findTable(tables, ['alt', 'criterion', 'score', 'region', 'evidence']), done = new Set();
    if (!st) bad('score table (alt|criterion|score|region|evidence) missing');
    const inside = (id, region) => { const c = parseCrop(region), img = findImage(dir, `alt-${id}-${widest}`); return !!(c && img && cropFits(c, imageDims(img))); };
    for (const row of st?.rows ?? []) {
      const id = st.get(row, 'alt').toLowerCase(), k = st.get(row, 'criterion').toUpperCase().match(/R-\d/)?.[0], v = st.get(row, 'score'), ev = st.get(row, 'evidence'), at = 'line ' + row.line;
      if (!ids.has(id) || !(k in REVIEW_CRITERIA)) { bad(at + ': unknown alternative or criterion'); continue; }
      if (!/^[0-4]$/.test(v)) { bad(at + ': score must be 0-4'); continue; }
      if (!inside(id, st.get(row, 'region'))) bad(at + `: region must be x,y,w,h inside alt-${id}-${widest}`);
      if (isThin(ev, 10)) bad(at + ': say what is visible in that region');
      const key = ev.replace(/\s+/g, ' ').toLowerCase(); if (evidence.has(key)) bad(at + ': same evidence text as ' + evidence.get(key)); evidence.set(key, label + ' ' + at);
      done.add(id + k); if (!scores.has(id + ' ' + k)) scores.set(id + ' ' + k, []); scores.get(id + ' ' + k).push(Number(v));
    }
    const missing = [...ids].flatMap((id) => Object.keys(REVIEW_CRITERIA).filter((k) => !done.has(id + k)).map((k) => id + ' ' + k));
    if (missing.length) bad('no score for ' + missing.join(', '));
    const ft = findTable(tables, ['alt', 'severity', 'region', 'problem']), found = new Set();
    if (!ft) bad('findings table (alt|severity|region|problem) missing');
    for (const row of ft?.rows ?? []) {
      const id = ft.get(row, 'alt').toLowerCase(), sev = ft.get(row, 'severity').toUpperCase(), what = ft.get(row, 'problem');
      if (!ids.has(id) || !SEVERITY.includes(sev) || isThin(what, 8) || !inside(id, ft.get(row, 'region'))) { bad('line ' + row.line + ': finding needs an alternative, P0-P3, a region and the problem'); continue; }
      found.add(id); if (sev === 'P0' || sev === 'P1') bad(`alternative ${id} has an open ${sev}: ${what}`); else if (sev === 'P2') warn(`${label}: alternative ${id} ${sev}: ${what}`);
    }
    const quiet = [...ids].filter((id) => !found.has(id)); if (quiet.length) bad('name the weakest place of alternative ' + quiet.join(', '));
    if (ok) { valid++; human ||= kv.kind === 'human'; }
  }
  const need = human ? 1 : 2;
  if (files.length < need) fail(`03-alts/reviews: ${files.length} review(s); need 2 fresh reviewers, or 1 person (references/review-criteria.md)`);
  for (const id of ids) {
    const rows = [...scores].filter(([k]) => k.startsWith(id + ' ')), flat = rows.flatMap(([, v]) => v); if (!flat.length) continue;
    const low = rows.filter(([, v]) => Math.min(...v) < 2).map(([k]) => k.split(' ')[1]), mean = flat.reduce((s, v) => s + v, 0) / flat.length;
    const split = rows.filter(([, v]) => Math.max(...v) - Math.min(...v) >= 2).map(([k]) => k.split(' ')[1]);
    if (split.length) warn(`reviews: reviewers disagree by 2 or more on alternative ${id} ${split.join(', ')}; the lower score counts`);
    if (low.length || mean < 3) fail(`reviews: alternative ${id} averages ${mean.toFixed(1)} (need 3.0)${low.length ? ' and scores below 2 on ' + low.join(', ') : ''}`);
    else if (valid >= need) pass(`reviews: alternative ${id} averages ${mean.toFixed(1)} from ${valid} reviewer(s)`);
  }
}

// A second reader goes over the verdicts and over every rule left out. groups: a row may hold several ids.
export function checkVerdictReview(work, passed, excluded, { pass, fail }) {
  const file = path.join(work, '04-verdict-review.md');
  if (!isFile(file)) { fail('04-verdict-review.md missing: a reader who did not make this checks the verdicts (scripts/review-sheet.mjs <work> <name> verdicts)'); return; }
  const md = fs.readFileSync(file, 'utf8'), kv = parseGateBlock(md) || {}; let ok = true; const bad = (m) => { fail('04-verdict-review.md: ' + m); ok = false; };
  if (isThin(kv.reviewer, 2) || !(kv.kind === 'human' || (kv.kind === 'agent' && kv.context === 'fresh'))) bad('needs reviewer and kind: human, or kind: agent with context: fresh');
  for (const [k, f] of [['contract_sha256', '00-contract.md'], ['verdicts_sha256', '04-verdicts.md']]) if (kv[k] !== sha256(path.join(work, f))) bad(f + ' changed after this review; review again');
  const seen = new Set(), said = new Map(), found = parseTables(md).map((x) => findTable([x], ['rule_id', '의견', '본 것'])).filter(Boolean);
  if (!found.length) bad('table rule_id | 의견 | 본 것 missing');
  for (const t of found) for (const row of t.rows) {
    const ids = t.get(row, 'rule_id').split(/[,\s]+/).filter(Boolean), view = t.get(row, '의견'), what = t.get(row, '본 것');
    if (!['동의', '반대'].includes(view)) { bad('line ' + row.line + ': 의견 must be 동의 or 반대'); continue; }
    if (isThin(what, 6)) bad('line ' + row.line + ': say what was seen');
    if (ids.some((i) => passed.has(i)) && ids.length > 6) bad('line ' + row.line + ': at most 6 applied rules in one row');
    if (said.has(what)) bad('line ' + row.line + ': same words as line ' + said.get(what)); said.set(what, row.line);
    if (view === '반대') bad('line ' + row.line + ' disagrees on ' + ids.join(', ') + ': ' + what);
    for (const i of ids) seen.add(i);
  }
  const left = [...passed, ...excluded].filter((i) => !seen.has(i));
  if (left.length) bad('not reviewed: ' + left.slice(0, 20).join(', ') + (left.length > 20 ? ' ...' : ''));
  if (ok) pass(`verdict review: ${passed.size} verdict(s) and ${excluded.size} excluded rule(s) read by ${kv.reviewer}`);
}

// ok: true exists, false not found, null could not be checked
export function checkGithubLink(url) {
  if (process.env.TFF_OFFLINE) return { ok: null, why: 'TFF_OFFLINE is set' };
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(pull|tree|blob)\/([^\s)#?]+)/); if (!m) return { ok: false, why: 'not a PR, branch or file link' };
  const api = `repos/${m[1]}/${m[2]}` + (m[3] === 'pull' ? '/pulls/' + parseInt(m[4], 10) : m[3] === 'tree' ? '/branches/' + encodeURIComponent(decodeURIComponent(m[4])) : '');
  const r = spawnSync('gh', ['api', api, '--silent'], { encoding: 'utf8', timeout: 20000 });
  if (r.status === 0) return { ok: true };
  if (/HTTP 404/.test(r.stderr || '')) return { ok: false, why: 'GitHub returns 404 for this login' };
  return { ok: null, why: r.error ? 'gh is not available' : (r.stderr || '').trim().split('\n')[0].slice(0, 120) };
}
export const isImage = (f) => /\.(png|webp|jpe?g|gif)$/i.test(f || '');
// A written record has to say which rule it is about; a stray note is not proof.
export function proofProblem(work, file, id) {
  if (!/\.(txt|log|md)$/i.test(file) || !isFile(path.resolve(work, file))) return null;
  const t = fs.readFileSync(path.resolve(work, file), 'utf8');
  if (isThin(t, 20)) return `proof ${file} is almost empty`;
  return new RegExp('(^|[^\\w])' + id + '(?!\\d)').test(t) ? null : `proof ${file} does not mention ${id}`;
}
