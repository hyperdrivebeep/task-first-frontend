// Pixel checks for gate.mjs: blank captures, copied captures and recolored copies.
// PNG is decoded here with zlib. WebP and interlaced PNG need ffmpeg on PATH. Node 18+, no dependencies.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { imageDims } from './lib.mjs';

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
export function decodePng(buf) {
  let at = 8, head = null, palette = null; const idat = [];
  while (at + 8 <= buf.length) {
    const len = buf.readUInt32BE(at), type = buf.toString('ascii', at + 4, at + 8), data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') head = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (!head || !idat.length || head.interlace || !(head.color in CHANNELS)) return null;
  const { w, h, depth, color } = head, ch = CHANNELS[color], bits = ch * depth;
  const bpp = Math.max(1, bits >> 3), stride = Math.ceil((w * bits) / 8), raw = zlib.inflateSync(Buffer.concat(idat));
  const rgb = Buffer.alloc(w * h * 3); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1), filter = raw[o], line = Buffer.from(raw.subarray(o + 1, o + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      if (filter === 1) line[i] += a;
      else if (filter === 2) line[i] += b;
      else if (filter === 3) line[i] += (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); line[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    for (let x = 0; x < w; x++) {
      const d = (y * w + x) * 3; let v;
      if (depth < 8) {
        const s = (line[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
        v = color === 3 ? s : Math.round((s * 255) / ((1 << depth) - 1));
      }
      const step = depth === 16 ? 2 : 1, p = x * ch * step, at0 = depth < 8 ? v : line[p];
      if (color === 3) for (let k = 0; k < 3; k++) rgb[d + k] = palette?.[at0 * 3 + k] ?? 0;
      else if (ch <= 2) rgb[d] = rgb[d + 1] = rgb[d + 2] = at0;
      else for (let k = 0; k < 3; k++) rgb[d + k] = line[p + k * step];
      const alpha = ch === 2 ? line[p + step] : ch === 4 ? line[p + 3 * step] : 255; // transparent areas show as white
      if (alpha !== 255) for (let k = 0; k < 3; k++) rgb[d + k] = Math.round((rgb[d + k] * alpha + 255 * (255 - alpha)) / 255);
    }
    prev = line;
  }
  return { w, h, rgb };
}
const cache = new Map();
export function loadPixels(file) {
  const st = fs.statSync(file), key = file + '|' + st.size + '|' + st.mtimeMs;
  if (cache.has(key)) return cache.get(key);
  const dims = imageDims(file); let img = null;
  if (!dims.error && dims.type === 'png') { try { img = decodePng(fs.readFileSync(file)); } catch { img = null; } }
  if (!img && !dims.error) {
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 30 });
    if (r.status === 0 && r.stdout.length === dims.w * dims.h * 3) img = { w: dims.w, h: dims.h, rgb: r.stdout };
  }
  cache.set(key, img); return img;
}
// Share of pixels that differ from the most common color. A flat or empty capture is close to 0.
export function inkShare(img) {
  const n = img.w * img.h, step = Math.max(1, Math.floor(n / 400000)), bins = new Map(); let seen = 0;
  for (let i = 0; i < n; i += step) { const k = ((img.rgb[i * 3] >> 3) << 10) | ((img.rgb[i * 3 + 1] >> 3) << 5) | (img.rgb[i * 3 + 2] >> 3); bins.set(k, (bins.get(k) || 0) + 1); seen++; }
  const top = [...bins].sort((a, b) => b[1] - a[1])[0][0], base = [((top >> 10) & 31) * 8 + 4, ((top >> 5) & 31) * 8 + 4, (top & 31) * 8 + 4]; let ink = 0;
  for (let i = 0; i < n; i += step) if (Math.max(...base.map((v, k) => Math.abs(img.rgb[i * 3 + k] - v))) > 20) ink++;
  return ink / seen;
}
// Mean color of gw x gh cells, compared cell by cell so antialiasing differences do not matter.
export function cells(img, gw, gh) {
  const sum = new Float64Array(gw * gh * 3), count = new Uint32Array(gw * gh);
  for (let y = 0; y < img.h; y++) { const cy = Math.min(gh - 1, Math.floor((y * gh) / img.h)); for (let x = 0; x < img.w; x++) { const c = cy * gw + Math.min(gw - 1, Math.floor((x * gw) / img.w)), p = (y * img.w + x) * 3; for (let k = 0; k < 3; k++) sum[c * 3 + k] += img.rgb[p + k]; count[c]++; } }
  return sum.map((v, i) => v / Math.max(1, count[Math.floor(i / 3)]));
}
export function changedShare(a, b, cell = 12) {
  const gw = Math.max(1, Math.round(a.w / cell)), gh = Math.max(1, Math.round(a.h / cell)), A = cells(a, gw, gh), B = cells(b, gw, gh); let n = 0;
  for (let i = 0; i < gw * gh; i++) if (Math.max(Math.abs(A[i * 3] - B[i * 3]), Math.abs(A[i * 3 + 1] - B[i * 3 + 1]), Math.abs(A[i * 3 + 2] - B[i * 3 + 2])) > 10) n++;
  return n / (gw * gh);
}
// Correlation of where edges are. Two captures with the same layout and different colors stay close to 1.
export function layoutLikeness(a, b) {
  const gw = 120, gh = 75;
  const edges = (img) => {
    const c = cells(img, gw, gh), l = (x, y) => { const i = (y * gw + x) * 3; return 0.3 * c[i] + 0.59 * c[i + 1] + 0.11 * c[i + 2]; }, out = [];
    for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw - 1; x++) out.push(Math.sqrt(Math.abs(l(x + 1, y) - l(x, y)) + Math.abs(l(x, y + 1) - l(x, y))));
    return out;
  };
  const A = edges(a), B = edges(b), mean = (v) => v.reduce((s, x) => s + x, 0) / v.length, ma = mean(A), mb = mean(B); let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < A.length; i++) { ab += (A[i] - ma) * (B[i] - mb); aa += (A[i] - ma) ** 2; bb += (B[i] - mb) ** 2; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : aa === bb ? 1 : 0;
}
