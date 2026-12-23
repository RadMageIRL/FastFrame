// SPDX-License-Identifier: AGPL-3.0-only
// Headless Chrome over the DevTools protocol. Needs Node 22+ (global WebSocket) and a
// Chrome or Edge install; set CHROME_PATH to point at a specific browser.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    join(local, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ];
  for (const c of candidates) if (c && existsSync(c)) return c;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    const r = spawnSync('which', [name], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  throw new Error('No Chrome or Edge found. Set CHROME_PATH to the browser executable.');
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export const removeDir = dir => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {} return !existsSync(dir); };
const isRunning = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// A run that was killed outright could not clean up after itself, and each profile is up to 300 MB. Every
// run starts by removing the profiles of runs that are no longer there; one a browser still holds open
// stays until the next time.
export function sweepProfiles(tmpDir) {
  let removed = 0;
  for (const name of existsSync(tmpDir) ? readdirSync(tmpDir) : []) {
    const pid = /^profile-(\d+)$/.exec(name)?.[1];
    if (pid && !isRunning(+pid) && removeDir(join(tmpDir, name))) removed++;
  }
  return removed;
}

export async function launchBrowser({ tmpDir, width = 1500, height = 1000 }) {
  sweepProfiles(tmpDir);
  // A fresh profile per run, so a browser left behind by an interrupted run cannot block this one.
  const profile = join(tmpDir, `profile-${process.pid}`);
  mkdirSync(profile, { recursive: true });
  const proc = spawn(findChrome(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    // Extensions a machine installs into every profile would run inside the page under test.
    '--disable-extensions', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank',
  ], { stdio: 'ignore' });
  // However the run ends (done, a thrown error, Ctrl+C), the browser goes and takes its profile along.
  let cleaned = false;
  const cleanUp = () => {
    if (cleaned) return;
    cleaned = true;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill('SIGKILL');
    removeDir(profile);
  };
  process.on('exit', cleanUp);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(130));
  // Chrome writes the port it picked to DevToolsActivePort in the profile.
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch { await sleep(100); }
  }
  if (!port) { cleanUp(); throw new Error('Chrome did not open a debugging port.'); }
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch {}
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const pending = new Map();
  const errors = [];
  const dialogs = [];
  const listeners = new Map();   // event name -> set of functions
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
    // Accept any dialog (the app's leave-page guard included) and keep a record for assertions.
    if (msg.method === 'Page.javascriptDialogOpening') { dialogs.push(msg.params.type); send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); }
    for (const fn of listeners.get(msg.method) || []) fn(msg.params);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
  });
  // Every call times out, so a hung page becomes a named failure instead of a stalled run.
  const send = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out after ${timeoutMs / 1000} s`)); }, timeoutMs);
    pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });   // files the page saves go with the profile, not to the user's downloads
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const browser = {
    name: (await send('Browser.getVersion')).product, send, errors, dialogs,
    supports: { accessibilityTree: true, emulatedMedia: true, fileChooser: true, videoFiles: true },
    // Calls fn with the parameters of every such event; returns a function that stops it.
    on(method, fn) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(fn);
      return () => listeners.get(method).delete(fn);
    },
    async goto(url) {
      const loaded = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { ws.removeEventListener('message', onMsg); reject(new Error(`${url} did not finish loading in 30 s`)); }, 30000);
        const onMsg = ev => { if (JSON.parse(ev.data).method === 'Page.loadEventFired') { clearTimeout(timer); ws.removeEventListener('message', onMsg); resolve(); } };
        ws.addEventListener('message', onMsg);
      });
      await send('Page.navigate', { url });
      await loaded;
      // The app boots asynchronously (storage restore); wait for it to settle.
      await browser.eval(`for (let i = 0; i < 100 && !(typeof timeline !== "undefined" && timeline.index >= 0); i++) await new Promise(r => setTimeout(r, 50));`);
    },
    // Runs an async function body in the page and returns its JSON-able result.
    async eval(body, timeoutMs = 30000) {
      const res = await send('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, timeoutMs);
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return res.result.value;
    },
    screenshot: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, 10000)).data, 'base64'),
    async close() {
      const gone = new Promise(resolve => proc.once('exit', resolve));
      try { await send('Browser.close', {}, 5000); } catch {}
      // Its files are only free once the browser has really exited.
      await Promise.race([gone, sleep(5000)]);
      cleanUp();
    },
  };
  return Object.assign(browser, interactions(browser));
}

// The pointer and the evidence of a failure, the same for every browser that has send, eval and screenshot.
export function interactions(browser) {
  const { send } = browser;
  const mouse = (type, x, y, { buttons = type === 'mouseReleased' ? 0 : 1, modifiers = 0, clickCount = 1 } = {}) =>
    send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseMoved' && buttons === 1 ? 1 : buttons, modifiers, clickCount, pointerType: 'mouse' });
  return {
    mouse,
    async drag(from, to, { steps = 12, modifiers = 0 } = {}) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from[0], y: from[1], pointerType: 'mouse' });
      await mouse('mousePressed', from[0], from[1], { modifiers });
      for (let i = 1; i <= steps; i++) await mouse('mouseMoved', from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps, { modifiers });
      await mouse('mouseReleased', to[0], to[1], { modifiers });
      await sleep(120);
    },
    async doubleClick(x, y) {
      for (const clickCount of [1, 2]) {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount });
      }
      await sleep(150);
    },
    // What the page looked like and held, for the evidence a failed check leaves behind.
    async snapshot() {
      const [shot, page] = await Promise.all([
        browser.screenshot().catch(() => null),
        browser.eval(`return { toast: $('#toast').textContent, status: $('#status').textContent, selected: state.selected, frame: state.bgImage && [state.bgImage.width, state.bgImage.height], undo: [timeline.index, timeline.stack.length], prefs: state.prefs, design: state.design };`, 10000).catch(e => ({ unavailable: e.message })),
      ]);
      return { shot, page };
    },
  };
}
