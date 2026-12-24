#!/usr/bin/env node
// Opens the html alternatives in headless Chrome. gate.mjs uses the exports to compare submitted captures with
// the source and to measure what is on the screen. As a command it takes the captures:
//   node render.mjs <work> final [ids]     03-alts/alt-<id>-<width>.png for every declared width
//   node render.mjs <work> step <id> <n>   03-alts/steps/alt-<id>-step<n>-<widest>.png + a steps/log.json entry
//   node render.mjs <work> states <id>     03-alts/states/alt-<id>-<state>-<width>.png from states/alt-<id>-<state>.html
//   node render.mjs <work> white <id>      03-alts/white-<id>.png, the alternative on a white page (AS-5)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFile, sha256, parseGateBlock, kvList } from './lib.mjs';
import { openBrowser } from './browser.mjs';

export const viewHeight = (w) => (w < 700 ? 844 : 900);
export function altSource(dir, id, width) {
  return [`alt-${id}-${width}.html`, `alt-${id}.html`, `alt-${id}/index.html`].map((n) => path.join(dir, n)).find(isFile) || null;
}
export const STEP_LOG = 'log.json';
export function readStepLog(dir) { try { const l = JSON.parse(fs.readFileSync(path.join(dir, 'steps', STEP_LOG), 'utf8')); return Array.isArray(l) ? l : []; } catch { return []; } }

// Runs in the page. Reports only what a person can see at this width.
export function measure() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }), memo = new Map();
  const rgba = (c) => { if (!memo.has(c)) { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); } return memo.get(c); };
  const accent = (c) => { const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]), l = (mx + mn) / 510; return c[3] >= 0.15 && (mx - mn) / 255 >= 0.2 && l >= 0.12 && l <= 0.94; };
  const over = (a, b) => [0, 1, 2].map((k) => a[k] * a[3] + b[k] * (1 - a[3])).concat(1);
  const lum = (c) => { const f = [0, 1, 2].map((k) => { const v = c[k] / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const px = (v) => parseFloat(v) || 0;
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim();
  const label = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + e.textContent.replace(/\s+/g, ' ').trim().slice(0, 20) + '"';
  const all = [...document.body.querySelectorAll('*')].map((e) => ({ e, r: e.getBoundingClientRect(), s: getComputedStyle(e) }))
    .filter(({ e, r, s }) => r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && s.visibility === 'visible' && e.checkVisibility?.({ opacityProperty: true }) !== false);
  // null: the background is an image or gradient, so contrast needs a person
  const backdrop = (e) => { const layers = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const c = rgba(s.backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; } return layers.reverse().reduce((b, c) => over(c, b), [255, 255, 255, 1]); };
  const out = { overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, texts: 0, low: [], unresolved: 0, small: [], targets: [], unnamed: [], mouseOnly: [], clipped: [], primary: [], uneven: [], dots: [], emoji: [], bars: [], strips: [], gradients: [], stats: [], odd: {} };
  for (const { e, r, s } of all) {
    const t = own(e);
    if (t) {
      e.setAttribute('data-tff-text', ''); out.texts++;
      const size = px(s.fontSize), off = e.closest('[disabled],[aria-disabled="true"]');
      if (size < (innerWidth < 700 ? 15 : 14)) out.small.push([label(e), size]); // F-11
      if ((t.match(/\s[·•‧∙・]\s/g) || []).length) out.dots.push(label(e));
      if (/\p{Emoji_Presentation}|\p{Emoji}\uFE0F/u.test(t)) out.emoji.push(label(e));
      if (!off) {
        const bg = backdrop(e);
        if (!bg) out.unresolved++;
        else {
          let o = 1; for (let n = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
          const c = rgba(s.color), fg = over([c[0], c[1], c[2], c[3] * o], bg), a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
          if (ratio < (large ? 3 : 4.5) - 0.01) out.low.push([label(e), Math.round(ratio * 100) / 100]);
        }
      }
    }
    // F-05: touch size. Links inside a sentence are exempt, and a label counts together with its field.
    if (innerWidth < 700 && e.matches('a[href],button,[role="button"],summary,select,input:not([type="hidden"]),textarea') && !(s.display === 'inline' && own(e.parentElement))) {
      const b = (e.closest('label') || e).getBoundingClientRect(); if (b.width < 43.5 || b.height < 43.5) out.targets.push(label(e) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    }
    const L = px(s.borderLeftWidth), lc = rgba(s.borderLeftColor);
    if (L >= 2 && !/none|hidden/.test(s.borderLeftStyle) && lc[3] > 0.1 && r.height >= 16 && r.width > L * 2 && [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth].every((v) => px(v) < L)) out.bars.push(label(e) + ' ' + L + 'px');
    for (const k of ['::before', '::after']) {
      const p = getComputedStyle(e, k); if (p.content === 'none' || !/absolute|fixed/.test(p.position)) continue;
      const w = px(p.width), h = px(p.height), c = rgba(p.backgroundColor);
      if (w >= 2 && w <= 8 && h >= 16 && h >= r.height * 0.6 && Math.abs(px(p.left)) <= 1 && c[3] > 0.1) out.bars.push(label(e) + ' ' + k + ' ' + w + 'px');
    }
    if (r.width >= 2 && r.width <= 8 && r.height >= 24 && !e.childElementCount && !t && e.parentElement) { const p = e.parentElement.getBoundingClientRect(); if (Math.abs(r.left - p.left) <= 1 && r.height >= p.height * 0.6 && p.width > 40 && accent(rgba(s.backgroundColor))) out.strips.push(label(e.parentElement)); }
    if (/gradient\(/.test(s.backgroundImage)) { const c = [...new Set(s.backgroundImage.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/g) || [])].filter((x) => accent(rgba(x))); if (c.length >= 2) out.gradients.push(label(e)); }
    for (const v of [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft, s.marginTop, s.marginBottom, s.rowGap, s.columnGap]) { const n = Math.abs(px(v)); if (Number.isInteger(n) && n >= 3 && n % 2) out.odd[n] = (out.odd[n] || 0) + 1; }
  }
  const fields = 'input:not([type="hidden"]),select,textarea', controls = 'a[href],button,[role="button"],summary,' + fields;
  const shown = new Set(all.map((x) => x.e));
  for (const { e, r, s } of all) {
    if (e.matches(controls)) {
      const by = (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => i && document.getElementById(i)?.textContent).join('');
      const name = [e.getAttribute('aria-label'), by, e.title, e.matches(fields) ? [...(e.labels || [])].map((l) => l.textContent).join('') || (/^(submit|button|reset)$/.test(e.type) ? e.value : '') : e.textContent + [...e.querySelectorAll('img[alt],svg title')].map((i) => i.alt || i.textContent).join('')].join('').trim();
      if (!name) out.unnamed.push(e.outerHTML.replace(/\s+/g, ' ').slice(0, 60));
      if (!e.matches(fields) && r.top < innerHeight && accent(rgba(s.backgroundColor)) && rgba(s.backgroundColor)[3] > 0.6 && r.width < innerWidth * 0.98) out.primary.push(label(e));
    } else if (s.cursor === 'pointer' && getComputedStyle(e.parentElement).cursor !== 'pointer' && !e.closest(controls + ',label,[tabindex]') && !e.querySelector(controls + ',[tabindex]')) out.mouseOnly.push(label(e));
    if (own(e) && /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && !e.title) out.clipped.push(label(e));
  }
  for (const p of new Set(all.filter((x) => x.e.matches('button,a[href],[role="button"]')).map((x) => x.e.parentElement))) {
    const row = [...p.children].filter((c) => shown.has(c) && c.matches('button,a[href],[role="button"]')).map((c) => ({ c, b: c.getBoundingClientRect(), s: getComputedStyle(c) })).filter(({ s }) => px(s.borderTopWidth) > 0 || rgba(s.backgroundColor)[3] > 0.1);
    for (let i = 1; i < row.length; i++) if (row[i].b.top < row[i - 1].b.bottom && row[i].b.bottom > row[i - 1].b.top && Math.abs(row[i].b.height - row[i - 1].b.height) > 1) out.uneven.push(label(row[i - 1].c) + ' / ' + label(row[i].c));
  }
  const number = /^[₩$€+\-−]?\d[\d,.:]*\s*(%|명|건|원|만원|회|개|일|시간|분|점|권|k|m|x)?$/i, seen = new Set(all.map((x) => x.e));
  for (const p of new Set(all.map((x) => x.e.parentElement).filter(Boolean))) {
    const by = new Map(); for (const c of p.children) if (seen.has(c) && !/^(TR|TD|TH|OPTION)$/.test(c.tagName)) { const k = c.tagName + '.' + c.className; if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
    for (const g of by.values()) {
      if (g.length < 3) continue; const box = g.map((c) => c.getBoundingClientRect());
      if (box.some((b) => Math.abs(b.width - box[0].width) > 4 || Math.abs(b.height - box[0].height) > 4) || box[0].width * box[0].height < 2000) continue;
      const boxed = g.every((c) => { const s = getComputedStyle(c); return px(s.borderTopLeftRadius) >= 4 || s.boxShadow !== 'none' || px(s.borderTopWidth) > 0; });
      if (boxed && g.every((c) => c.textContent.trim().length <= 60 && [c, ...c.querySelectorAll('*')].some((x) => number.test(own(x))))) out.stats.push(g.length + ' x ' + label(g[0]));
    }
  }
  return out;
}
// Runs last in the page: doubles every text size and reports boxes that cut their text (F-04).
export function enlarge() {
  const texts = [...document.querySelectorAll('[data-tff-text]')], sizes = texts.map((e) => parseFloat(getComputedStyle(e).fontSize));
  texts.forEach((e, i) => e.style.setProperty('font-size', sizes[i] * 2 + 'px', 'important'));
  const cut = new Set();
  for (const t of texts) for (let e = t; e && e !== document.documentElement; e = e.parentElement) {
    const s = getComputedStyle(e); if (!/hidden|clip/.test(s.overflowX + s.overflowY)) { if (/auto|scroll/.test(s.overflowX + s.overflowY)) break; continue; }
    if (e === t && s.textOverflow === 'ellipsis' && t.title) break;
    if (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2) { cut.add(e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + t.textContent.trim().slice(0, 16) + '"'); break; }
  }
  return [...cut];
}
// Presses Tab through the page and reports controls whose look does not change when they get focus (I-09).
async function focusWalk(page) {
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const total = await page.evaluate(() => {
    document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important;animation:none!important}</style>');
    window.__sig = (e) => { const s = getComputedStyle(e); return [s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0 ? 'none' : s.outlineStyle + s.outlineWidth + s.outlineColor, s.boxShadow, s.borderColor, s.borderWidth, s.backgroundColor, s.color, s.textDecorationLine].join(); };
    window.__rest = new Map(); const list = [...document.querySelectorAll('a[href],button:not([disabled]),input:not([type="hidden"]):not([disabled]),select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter((e) => e.getClientRects().length);
    for (const e of list) window.__rest.set(e, window.__sig(e)); return list.length;
  });
  const hidden = new Set();
  for (let i = 0; i < Math.min(total, 30); i++) {
    for (const type of ['rawKeyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const same = await page.evaluate(() => { const e = document.activeElement; return window.__rest.get(e) === window.__sig(e) ? e.tagName.toLowerCase() + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 16) + '"' : null; });
    if (same) hidden.add(same);
  }
  return [...hidden];
}
// Glyphs drawn with a loaded web font compared with fonts installed on this computer.
async function fontUse(page) {
  await page.send('DOM.enable'); await page.send('CSS.enable');
  const { root } = await page.send('DOM.getDocument', { depth: 0 });
  const { nodeIds } = await page.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-tff-text]' });
  let custom = 0, system = 0; const names = {};
  for (const nodeId of nodeIds.slice(0, 500)) for (const f of (await page.send('CSS.getPlatformFontsForNode', { nodeId })).fonts) { if (f.isCustomFont) custom += f.glyphCount; else { system += f.glyphCount; names[f.familyName] = (names[f.familyName] || 0) + f.glyphCount; } }
  return { custom, system, names };
}
export const stateSource = (dir, id, state) => { const p = path.join(dir, 'states', `alt-${id}-${state}.html`); return isFile(p) ? p : null; };
export const requiredStates = (kv) => [...new Set([...kvList(kv, 'states').map((s) => s.toLowerCase()), 'parts', ...(kvList(kv, 'themes').includes('dark') ? ['dark'] : [])])];
export async function pageWidth(browser, file, width) {
  const page = await browser.open(file, { width, height: viewHeight(width) });
  try { return await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); } finally { await page.close(); }
}
export async function renderAlt(browser, file, { width, height, scale = 1, full = false, inspect = true, deep = false }) {
  const page = await browser.open(file, { width, height, scale });
  try { const png = await page.screenshot(full); if (!inspect) return { png }; const m = await page.evaluate(measure); m.fonts = await fontUse(page); if (deep) { m.noFocus = await focusWalk(page); m.cut = await page.evaluate(enlarge); } return { png, m }; } finally { await page.close(); }
}

async function main() {
  const [workArg, what, a, b] = process.argv.slice(2);
  const usage = () => { console.error('usage: node render.mjs <work> final [ids] | step <id> <n> | states <id> | white <id>'); process.exit(2); };
  if (!workArg || !['final', 'step', 'states', 'white'].includes(what)) usage();
  const work = path.resolve(workArg), dir = path.join(work, '03-alts');
  const kv = parseGateBlock(isFile(path.join(work, '00-contract.md')) ? fs.readFileSync(path.join(work, '00-contract.md'), 'utf8') : '');
  if (!kv) { console.error('render: 00-contract.md with a gate block is required'); process.exit(1); }
  const widths = kvList(kv, 'widths').map(Number), widest = Math.max(...widths), jobs = [];
  if (what === 'step') {
    if (!/^[a-z0-9]+$/.test(a || '') || !/^[1-9]\d*$/.test(b || '')) usage();
    jobs.push({ id: a, w: widest, out: path.join(dir, 'steps', `alt-${a}-step${b}-${widest}.png`), step: Number(b) });
  } else if (what === 'states' || what === 'white') {
    if (!/^[a-z0-9]+$/.test(a || '')) usage();
    if (what === 'white') jobs.push({ id: a, w: widest, white: true, out: path.join(dir, `white-${a}.png`) });
    else for (const state of requiredStates(kv)) for (const w of widths) jobs.push({ id: a, w, src: path.join(dir, 'states', `alt-${a}-${state}.html`), out: path.join(dir, 'states', `alt-${a}-${state}-${w}.png`) });
  } else {
    const ids = a ? a.split(',') : [...new Set(fs.readdirSync(dir).map((n) => n.match(/^alt-([a-z0-9]+)(?:-\d+)?(?:\.html)?$/i)?.[1]?.toLowerCase()).filter(Boolean))];
    for (const id of ids) for (const w of widths) jobs.push({ id, w, out: path.join(dir, `alt-${id}-${w}.png`) });
  }
  const browser = await openBrowser();
  try {
    for (const j of jobs) {
      const src = j.src || altSource(dir, j.id, j.w); if (!src || !isFile(src)) throw new Error(`${j.src ? path.relative(work, j.src) : `03-alts/alt-${j.id}.html`} not found`);
      let png;
      if (j.white) { const page = await browser.open(src, { width: j.w, height: viewHeight(j.w) }); try { await page.evaluate(() => { for (const e of [document.documentElement, document.body, ...document.querySelectorAll('main')]) e.style.setProperty('background', '#fff', 'important'); }); png = await page.screenshot(); } finally { await page.close(); } }
      else ({ png } = await renderAlt(browser, src, { width: j.w, height: viewHeight(j.w), inspect: false }));
      fs.mkdirSync(path.dirname(j.out), { recursive: true }); fs.writeFileSync(j.out, png);
      if (j.step) { const log = readStepLog(dir); log.push({ alt: j.id, step: j.step, at: new Date().toISOString(), html_sha256: sha256(src), image_sha256: sha256(j.out) }); fs.writeFileSync(path.join(dir, 'steps', STEP_LOG), JSON.stringify(log, null, 2) + '\n'); }
      console.log('render ' + path.relative(work, j.out).replace(/\\/g, '/'));
    }
  } finally { await browser.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('render: ' + e.message); process.exit(1); });
