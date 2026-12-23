// SPDX-License-Identifier: AGPL-3.0-only
// FastFrame browser tests. Usage: node tests/run.mjs [suite ...]
// Needs Node 22+ and Chrome or Edge (CHROME_PATH overrides the lookup). The video suite
// also needs ffmpeg on PATH to make its test clip; without it that suite is SKIPPED, not passed.
// BROWSER=firefox runs the same suites in Firefox; what it cannot be asked to do is SKIPPED and said so.
// BROWSER=<path to a module> uses that module's launchBrowser. Nothing here needs the network. When a check fails, the log, a screenshot and the page's state are
// kept in tests/.tmp/failures/ (the newest five runs that failed).
import { mkdirSync, readdirSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';
import { launchFirefox } from './lib/firefox.mjs';
import { startServer } from './lib/server.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const tmp = join(here, '.tmp');
mkdirSync(tmp, { recursive: true });

// Fixtures, made by ffmpeg and cached between runs: a 20 s test clip, a 60 fps one whose frames
// carry their number as light and dark bars, and a recording that does not say how long it is.
const CLIPS = {
  'clip.mp4': ['-f', 'lavfi', '-i', 'testsrc2=d=20:s=640x360:r=30', '-f', 'lavfi', '-i', 'sine=f=440:d=20', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '60', '-c:a', 'aac'],
  'counted.mp4': ['-f', 'lavfi', '-i', "color=black:s=320x180:r=60:d=6,format=yuv420p,geq=lum='if(gt(bitand(N,pow(2,floor(X/20))),0),235,16)':cb=128:cr=128", '-c:v', 'libx264', '-crf', '12', '-g', '60', '-movflags', '+faststart'],
  'endless.webm': ['-f', 'lavfi', '-i', 'testsrc2=d=8:s=640x360:r=30', '-c:v', 'libvpx', '-b:v', '4M', '-deadline', 'realtime', '-cpu-used', '8', '-f', 'webm', '-live', '1'],
};
const hasClip = Object.entries(CLIPS).every(([name, args]) => {
  const file = join(tmp, name);
  return existsSync(file) || spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args, file], { stdio: 'ignore' }).status === 0 && existsSync(file);
});

const wanted = process.argv.slice(2);
const suites = readdirSync(join(here, 'suites')).filter(f => f.endsWith('.mjs')).map(f => f.replace(/\.mjs$/, '')).filter(n => !wanted.length || wanted.includes(n)).sort();
const server = await startServer({ root, fixtures: tmp });
const engine = process.env.BROWSER || 'chrome';
const launch = engine === 'chrome' ? launchBrowser : engine === 'firefox' ? launchFirefox : (await import(pathToFileURL(engine).href)).launchBrowser;
const browser = await launch({ tmpDir: tmp });

let passed = 0, failed = 0, skipped = 0, skippedChecks = 0;
const lines = [], evidence = [];
const print = line => { lines.push(line); console.log(line); };
print(browser.name);
for (const name of suites) {
  const suite = await import(pathToFileURL(join(here, 'suites', `${name}.mjs`)).href);
  if (suite.needsClip && !hasClip) { print(`\nSKIP ${name}: ffmpeg was not found, so there is no test clip.`); skipped++; continue; }
  if (suite.needs && !browser.supports[suite.needs]) { print(`\nSKIP ${name}: ${browser.name} cannot be driven that way (${suite.needs}).`); skipped++; continue; }
  print(`\n${name}`);
  // The page as it was at the suite's first failure, before later checks change it.
  let snapshot = null;
  const fail = line => { failed++; print(line); snapshot ||= browser.snapshot(); };
  browser.errors.length = 0;
  // Fresh storage for every suite.
  await browser.goto(`${server.url}/index.html`);
  await browser.eval(`clearTimeout(persistTimer); clearTimeout(commitTimer); persistTimer = commitTimer = 0;   // or leaving would save once more
    (await idb.open()).close(); localStorage.clear(); await new Promise(r => { const q = indexedDB.deleteDatabase('fastframe'); q.onsuccess = q.onerror = q.onblocked = r; });`);
  await browser.goto(`${server.url}/index.html`);
  const t = {
    browser, url: server.url, root,
    check(ok, label, detail) {
      if (ok) { passed++; print(`  ok    ${label}`); }
      else fail(`  FAIL  ${label}${detail !== undefined ? `  (got ${JSON.stringify(detail)})` : ''}`);
    },
    equal(actual, expected, label) { t.check(JSON.stringify(actual) === JSON.stringify(expected), label, actual); },
    // Numbers that depend on where the pointer was: Firefox only has whole pixels for it.
    close(actual, expected, tolerance, label) { t.check(actual?.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance), label, actual); },
    skip(label) { skippedChecks++; print(`  SKIP  ${label}`); },
    near(actual, expected, tolerance, label) { t.check(Math.abs(actual - expected) <= tolerance, label, actual); },
  };
  try { await suite.default(t); }
  catch (e) { fail(`  FAIL  ${name} threw: ${e.message.split('\n')[0]}`); }
  t.check(browser.errors.length === 0, 'no console errors or exceptions', browser.errors);
  if (snapshot) evidence.push({ name, errors: [...browser.errors], ...await snapshot });
}
await browser.close();
server.close();
print(`\n${passed} passed, ${failed} failed${skipped ? `, ${skipped} suite(s) SKIPPED` : ''}${skippedChecks ? `, ${skippedChecks} check(s) SKIPPED` : ''}`);
if (failed) {
  const all = join(tmp, 'failures'), dir = join(all, new Date().toISOString().replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'log.txt'), lines.join('\n') + '\n');
  for (const { name, shot, ...rest } of evidence) {
    if (shot) writeFileSync(join(dir, `${name}.png`), shot);
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(rest, null, 2));
  }
  for (const old of readdirSync(all).sort().slice(0, -5)) rmSync(join(all, old), { recursive: true, force: true });
  console.log(`Evidence: ${dir}`);
}
process.exit(failed ? 1 : 0);
