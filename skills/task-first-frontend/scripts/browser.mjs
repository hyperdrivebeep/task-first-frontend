// Minimal headless Chrome driver over --remote-debugging-pipe. Node 18+, no dependencies.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function findChrome() {
  if (process.env.CHROME_PATH) return fs.existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : null;
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const list = process.platform === 'win32'
    ? roots.flatMap((r) => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe'].map((p) => path.join(r, p)))
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((n) => (process.env.PATH || '').split(':').map((d) => path.join(d, n)));
  return list.find((p) => fs.existsSync(p)) || null;
}
export async function openBrowser() {
  const exe = findChrome();
  if (!exe) throw new Error('Chrome, Edge or Chromium not found; install one or set CHROME_PATH');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tff-chrome-'));
  const args = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-extensions', '--disable-background-networking', '--force-color-profile=srgb', '--allow-file-access-from-files', '--user-data-dir=' + profile];
  if (process.getuid?.() === 0) args.push('--no-sandbox');
  const child = spawn(exe, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  let seq = 0, rest = Buffer.alloc(0), dead = null; const waiting = new Map(), listeners = new Set();
  const stop = (e) => { dead = e; for (const w of waiting.values()) w.reject(e); waiting.clear(); };
  child.on('error', stop); child.on('exit', () => stop(new Error('Chrome closed')));
  child.stdio[3].on('error', () => {});
  child.stdio[4].on('data', (d) => {
    rest = Buffer.concat([rest, d]); let i;
    while ((i = rest.indexOf(0)) >= 0) {
      const m = JSON.parse(rest.subarray(0, i).toString('utf8')); rest = rest.subarray(i + 1);
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.reject(new Error(m.error.message)); else w?.resolve(m.result); }
      else for (const l of listeners) l(m);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (dead) { reject(dead); return; }
    const id = ++seq; const timer = setTimeout(() => { waiting.delete(id); reject(new Error(method + ' timed out')); }, 30000);
    waiting.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
  return {
    async open(file, { width, height, scale = 1 }) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => send(m, p, sessionId);
      await s('Page.enable');
      await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      let done; const loaded = new Promise((r) => { done = r; });
      const l = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') done(); }; listeners.add(l);
      const nav = await s('Page.navigate', { url: pathToFileURL(file).href });
      if (nav.errorText) throw new Error(nav.errorText);
      await Promise.race([loaded, new Promise((r) => { setTimeout(r, 20000).unref(); })]); listeners.delete(l);
      const evaluate = async (fn, ...a) => {
        const r = await s('Runtime.evaluate', { expression: '(' + fn + ')(' + a.map((x) => JSON.stringify(x)).join(',') + ')', awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      await evaluate(async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 200)); });
      return {
        send: s, evaluate,
        async screenshot(full = false) {
          const p = { format: 'png' };
          if (full) { const [w, h] = await evaluate(() => [innerWidth, document.documentElement.scrollHeight]); Object.assign(p, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }); }
          return Buffer.from((await s('Page.captureScreenshot', p)).data, 'base64');
        },
        close: () => send('Target.closeTarget', { targetId }),
      };
    },
    async close() {
      const gone = new Promise((r) => { child.on('exit', r); setTimeout(r, 4000).unref(); });
      if (!dead) { try { await send('Browser.close'); } catch { child.kill(); } await gone; }
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Chrome may still hold a profile file */ }
    },
  };
}
