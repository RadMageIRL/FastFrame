// SPDX-License-Identifier: AGPL-3.0-only
// Headless Firefox over WebDriver BiDi, with the same face as browser.mjs, so the suites run unchanged:
// the few DevTools calls they make are translated here. Set FIREFOX_PATH to use another build.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { interactions, removeDir, sleep, sweepProfiles } from './browser.mjs';

function findFirefox() {
  if (process.env.FIREFOX_PATH) return process.env.FIREFOX_PATH;
  for (const c of ['C:/Program Files/Mozilla Firefox/firefox.exe', 'C:/Program Files (x86)/Mozilla Firefox/firefox.exe', '/Applications/Firefox.app/Contents/MacOS/firefox', '/usr/bin/firefox']) if (existsSync(c)) return c;
  throw new Error('No Firefox found. Set FIREFOX_PATH to its executable.');
}

// WebDriver's code points for the keys the suites press.
const KEYS = { Tab: '\uE004', Enter: '\uE007', Escape: '\uE00C', ArrowLeft: '\uE012', ArrowUp: '\uE013', ArrowRight: '\uE014', ArrowDown: '\uE015', Delete: '\uE017', Backspace: '\uE003' };
const MODIFIERS = [[1, '\uE00A'], [2, '\uE009'], [4, '\uE03D'], [8, '\uE008']];   // Alt, Ctrl, Meta, Shift

export async function launchFirefox({ tmpDir, width = 1500, height = 1000 }) {
  sweepProfiles(tmpDir);
  const profile = join(tmpDir, `profile-${process.pid}`);
  mkdirSync(profile, { recursive: true });
  writeFileSync(join(profile, 'user.js'), ['"browser.shell.checkDefaultBrowser", false', '"datareporting.policy.dataSubmissionEnabled", false', '"app.normandy.enabled", false', '"media.autoplay.default", 0', '"browser.download.useDownloadDir", true', `"browser.download.dir", ${JSON.stringify(profile)}`, '"browser.download.folderList", 2'].map(p => `user_pref(${p});`).join('\n'));
  const proc = spawn(findFirefox(), ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port=0'], { stdio: 'ignore' });
  let cleaned = false;
  const cleanUp = () => {
    if (cleaned) return;
    cleaned = true;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill('SIGKILL');
    removeDir(profile);
  };
  process.on('exit', cleanUp);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(130));
  // Firefox writes the port it picked to WebDriverBiDiServer.json in the profile.
  let ws;
  for (let i = 0; i < 150 && !ws; i++) {
    await sleep(200);
    let port;
    try { port = JSON.parse(readFileSync(join(profile, 'WebDriverBiDiServer.json'), 'utf8')).ws_port; } catch { continue; }
    ws = await new Promise(resolve => { const w = new WebSocket(`ws://127.0.0.1:${port}/session`); w.onopen = () => resolve(w); w.onerror = () => resolve(null); });
  }
  if (!ws) { cleanUp(); throw new Error('Firefox did not open a debugging port.'); }

  let nextId = 0;
  const pending = new Map(), errors = [], dialogs = [];
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { method, resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.type === 'error') reject(new Error(`${method}: ${msg.error}: ${msg.message}`)); else resolve(msg.result);
    }
    if (msg.method === 'browsingContext.userPromptOpened') dialogs.push(msg.params.type);
    // Page errors and console.error, as in Chrome; the browser's own remarks (a refused load, say) are not errors of the page.
    if (msg.method === 'log.entryAdded' && msg.params.level === 'error' && ['console', 'javascript'].includes(msg.params.type) && !/^Content-Security-Policy:/.test(msg.params.text)) errors.push(msg.params.text);
  });
  const bidi = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out after ${timeoutMs / 1000} s`)); }, timeoutMs);
    pending.set(id, { method, resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const session = await bidi('session.new', { capabilities: { alwaysMatch: { unhandledPromptBehavior: { default: 'accept' } } } });
  await bidi('session.subscribe', { events: ['log.entryAdded', 'browsingContext.userPromptOpened'] });
  // The window Firefox starts with has the keyboard in its address bar; a window of our own has it in the page.
  const { context } = await bidi('browsingContext.create', { type: 'window' });
  const viewport = (w, h) => bidi('browsingContext.setViewport', { context, viewport: { width: w, height: h } });
  // The tab Firefox starts with is a page of its own that BiDi may not touch; an ordinary one is fine.
  await bidi('browsingContext.navigate', { context, url: 'about:blank', wait: 'complete' });
  await viewport(width, height);

  const perform = (...actions) => bidi('input.performActions', { context, actions });
  const held = bits => MODIFIERS.filter(([bit]) => bits & bit).map(([, value]) => value);
  const keys = actions => perform({ type: 'key', id: 'keyboard', actions });
  const withModifiers = async (bits, act) => {
    if (bits) await keys(held(bits).map(value => ({ type: 'keyDown', value })));
    await act();
    if (bits) await keys(held(bits).map(value => ({ type: 'keyUp', value })));
  };
  const calls = {
    'Input.dispatchMouseEvent': ({ type, x, y, modifiers = 0 }) => withModifiers(modifiers, () => perform({ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [
      { type: 'pointerMove', x, y, duration: 0 }, ...(type === 'mousePressed' ? [{ type: 'pointerDown', button: 0 }] : type === 'mouseReleased' ? [{ type: 'pointerUp', button: 0 }] : [])] })),
    'Input.dispatchKeyEvent': async ({ type, key, modifiers = 0 }) => {
      const value = KEYS[key] || key;
      if (type === 'keyDown') await keys([...held(modifiers).map(v => ({ type: 'keyDown', value: v })), { type: 'keyDown', value }]);
      else await keys([{ type: 'keyUp', value }, ...held(modifiers).map(v => ({ type: 'keyUp', value: v }))]);
    },
    'Input.insertText': ({ text }) => keys([...text].flatMap(value => [{ type: 'keyDown', value }, { type: 'keyUp', value }])),
    'Emulation.setDeviceMetricsOverride': p => viewport(p.width, p.height),
    'Page.addScriptToEvaluateOnNewDocument': async ({ source }) => ({ identifier: (await bidi('script.addPreloadScript', { functionDeclaration: `() => { ${source} }` })).script }),
    'Page.removeScriptToEvaluateOnNewDocument': ({ identifier }) => bidi('script.removePreloadScript', { script: identifier }),
  };
  const send = (method, params = {}) => calls[method] ? calls[method](params) : Promise.reject(new Error(`${method} has no counterpart in Firefox`));

  const browser = {
    name: `Firefox ${session.capabilities.browserVersion}`, send, errors, dialogs, bidi,
    // What the suites may ask for that this browser cannot be asked over BiDi.
    supports: { accessibilityTree: false, emulatedMedia: false, fileChooser: false, videoFiles: true },
    // Listens to a BiDi event; the names differ from the DevTools ones.
    on(method, fn) {
      const hear = ev => { const msg = JSON.parse(ev.data); if (msg.method === method) fn(msg.params); };
      ws.addEventListener('message', hear);
      return () => ws.removeEventListener('message', hear);
    },
    async goto(url) {
      await bidi('browsingContext.navigate', { context, url, wait: 'complete' });
      await bidi('browsingContext.activate', { context });   // a page in the background draws no focus
      await browser.eval(`for (let i = 0; i < 100 && !(typeof timeline !== "undefined" && timeline.index >= 0); i++) await new Promise(r => setTimeout(r, 50));`);
    },
    async eval(body, timeoutMs = 30000) {
      const r = await bidi('script.evaluate', { expression: `(async () => { const value = await (async () => { ${body} })(); return value === undefined ? undefined : JSON.stringify(value); })()`, target: { context }, awaitPromise: true, userActivation: true }, timeoutMs);
      if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
      return r.result.type === 'string' ? JSON.parse(r.result.value) : undefined;
    },
    screenshot: async () => Buffer.from((await bidi('browsingContext.captureScreenshot', { context })).data, 'base64'),
    async close() {
      const gone = new Promise(resolve => proc.once('exit', resolve));
      try { await bidi('browser.close', {}, 5000); } catch {}
      await Promise.race([gone, sleep(5000)]);
      cleanUp();
    },
  };
  return Object.assign(browser, interactions(browser), {
    // Two clicks count as one double-click only when they are sent together.
    async doubleClick(x, y) {
      const click = [{ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }];
      await perform({ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', x, y, duration: 0 }, ...click, ...click] });
      await sleep(150);
    },
  });
}
