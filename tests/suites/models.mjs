// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LOAD_FRAME } from '../lib/page.mjs';

// The model files behind the cutouts: they come with FastFrame, are checked before use, never replaced
// by anything unchecked or from elsewhere, and kept locally. Everything but the first two checks runs
// on small stand-in files.
const SETUP = `
  window.asked = []; window.ran = [];
  const enc = new TextEncoder(), hex = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
  // A tiny library: its segmenter reads the files it was given, the way the real one does.
  window.good = {
    library: "window.ran.push('library'); export const FilesetResolver = { isSimdSupported: async () => window.simd !== false }; const make = async (files, o) => { const read = u => fetch(u).then(r => r.text()); window.given = [files.wasmLoaderPath, files.wasmBinaryPath, o.baseOptions.modelAssetPath]; window.texts = await Promise.all(given.map(read)); return { segment: src => ({ confidenceMasks: [{ width: 4, height: 4, getAsFloat32Array: () => new Float32Array(16).fill(1) }] }) }; }; export const ImageSegmenter = { createFromOptions: make }, InteractiveSegmenterLegacy = { createFromOptions: make };",
    loader: 'the loader', runtime: 'the runtime', person: 'the person model', object: 'the object model' };
  for (const [name, text] of Object.entries(good)) MODEL_FILES[name].sha256 = await hex(text);
  window.served = { ...good };
  const real = window.fetch.bind(window);
  window.fetch = async (url, options) => {
    const name = Object.keys(MODEL_FILES).find(n => MODEL_FILES[n].url === String(url));
    if (!name) return real(url, options);
    asked.push([name, options.cache, options.mode, options.redirect, options.referrerPolicy].join(' '));
    if (window.offline) throw new TypeError('Failed to fetch');
    return served[name] === 404 ? new Response('', { status: 404 }) : new Response(served[name]);
  };
  window.names = () => asked.splice(0).map(a => a.split(' ')[0]).sort().join(' ');
  window.stored = async () => (await idb.keys()).filter(k => String(k).startsWith('model:')).map(k => Object.keys(MODEL_FILES).find(n => 'model:' + MODEL_FILES[n].sha256 === k) || k).sort().join(' ');
  window.restart = () => { segmenterPromise = objectSegmenterPromise = visionLibrary = null; modelBlobs.clear(); ran.length = 0; asked.length = 0; };
  // Files still on their way from the round before would be kept (rightly: they are good) in the middle of the next.
  window.forget = async () => { await Promise.allSettled([...modelBlobs.values()]); restart(); for (const k of await idb.keys()) if (String(k).startsWith('model:')) await idb.del(k); };
`;

export default async function (t) {
  const b = t.browser;
  // The files on disk are the ones the page asks for, byte for byte, with nothing extra and nothing twice.
  const pins = await b.eval(`return Object.values(MODEL_FILES).map(f => [f.url, f.bytes, f.sha256]);`);
  const onDisk = readdirSync(join(t.root, 'assets/models')).filter(f => f !== 'NOTICES.txt').map(f => { const data = readFileSync(join(t.root, 'assets/models', f)); return [`assets/models/${f}`, data.length, createHash('sha256').update(data).digest('hex')]; });
  t.equal([...pins].sort(), onDisk.sort(), 'the five files in assets/models are exactly the ones the page expects: name, size and SHA-256');
  t.check(pins.every(([url]) => /-(\d+\.\d+\.\d+|float\d+-\d+)\.\w+$/.test(url)), 'every file name carries its version, so it can be cached for good', pins.map(p => p[0]));
  const notices = readFileSync(join(t.root, 'assets/models/NOTICES.txt'), 'utf8');
  t.check(pins.every(([url, , sha]) => notices.includes(sha) && notices.includes(url.split('/').pop())) && /Apache License\s+Version 2\.0/.test(notices) && /Mozilla Public License/.test(notices), 'the license notices beside them name each file and its hash');

  await b.eval(`${LOAD_FRAME} ${SETUP}`);
  const wait = `const until = async test => { for (let i = 0; i < 80 && !await test(); i++) await new Promise(r => setTimeout(r, 25)); };`;

  // Asking first: selecting, ticking and the first click fetch nothing.
  t.equal(await b.eval(`select(state.design.layers[0].id); $('#behind-toggle').click(); $('#subject-person').click(); await new Promise(r => setTimeout(r, 150)); const out = [asked.length, !!state.prefs.cutoutOk]; select(null); select(state.design.layers[0].id); return out;`),
    [0, false], 'nothing is requested before the second, confirming click');

  // Wrong bytes: every file in turn, and nothing of it runs or is kept.
  const wrong = await b.eval(`const out = {};
    for (const name of ['library', 'loader', 'runtime', 'person']) {
      await forget(); served = { ...good, [name]: name === 'library' ? "window.ran.push('EVIL'); " + good.library : good[name] + ' ' };
      let reason = null; try { await personMask(state.bgImage); } catch (e) { reason = e.reason; }
      out[name] = [reason, ran.join(), asked.filter(a => a.startsWith(name + ' ')).map(a => a.split(' ')[1]).join(), (await stored()).includes(name)];
    } return out;`);
  t.equal(wrong, Object.fromEntries(['library', 'loader', 'runtime', 'person'].map(n => [n, ['mismatch', '', 'default,reload', false]])), 'a file with other contents is refused, whichever it is: tried once more past the browser cache, then nothing runs and it is not kept');
  t.equal(await b.eval(`await forget(); served = { ...good, person: 'swapped' }; await findSubjectPerson(); return [$('#toast').textContent, state.design.subject, $('#subject-person').disabled];`),
    ['The person model was not used: one of its files is not the exact one FastFrame expects. Nothing from it was run.', null, false], 'the app says why, changes nothing, and the button works again');

  // The right bytes: checked files only, from memory, asked for from this site alone.
  const right = await b.eval(`await forget(); await idb.set('model:retired', new Blob(['x'])); served = { ...good }; const { coverage } = await personMask(state.bgImage);
    return { coverage, polite: asked.every(a => a.endsWith(' same-origin error no-referrer')), asked: names(), given: given.every(u => u.startsWith('blob:')), texts, stored: await stored() };`);
  t.equal({ coverage: right.coverage, texts: right.texts, given: right.given }, { coverage: 1, texts: ['the loader', 'the runtime', 'the person model'], given: true }, 'matching files run, and the library is only handed the checked copies in memory');
  t.equal({ asked: right.asked, polite: right.polite }, { asked: 'library loader person runtime', polite: true }, 'the person model asks for its own files alone, from this site only, and follows no redirect');
  t.equal(right.stored, 'library loader person runtime', 'they are kept in the browser, and files of an older version are cleared out');
  t.equal(await b.eval(`asked.length = 0; await objectMask(state.bgImage, { x: 0.5, y: 0.5 }).catch(() => {}); return names();`), 'object', 'the object model adds only its own file');

  // Later sessions: the kept copies, checked again, without the network.
  await b.eval(`${wait} await until(async () => (await stored()).includes('object'));`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`${SETUP} offline = true; const { coverage } = await personMask(state.bgImage); return [coverage, asked.length];`), [1, 0], 'after a reload the kept files work offline, with no request at all');
  t.equal(await b.eval(`restart(); offline = false; const key = 'model:' + MODEL_FILES.library.sha256; await idb.set(key, new Blob(["window.ran.push('EVIL')"])); await personMask(state.bgImage); return [ran.join(), names(), await (await idb.get(key)).text() === good.library];`),
    ['library', 'library', true], 'a kept copy that was changed is not used: it is downloaded again and replaced');

  // Failures other than a mismatch, and recovery from them.
  t.equal(await b.eval(`const say = []; const go = async () => { await forget(); await findSubjectPerson(); say.push($('#toast').textContent); };
    served = { ...good, runtime: 404 }; await go(); served = { ...good }; offline = true; await go(); offline = false;
    simd = false; await go(); simd = true;
    Object.defineProperty(crypto, 'subtle', { value: undefined, configurable: true }); await go(); const quiet = asked.length; delete crypto.subtle;
    await findSubjectPerson(); return { say, quiet, recovered: !!state.design.subject };`), {
    say: ['The person model is not in this copy of FastFrame: a file in assets/models is missing.', 'Could not run the person model. Are you online? It loads from this site on first use.', 'This browser is too old for the person model.', 'The person model needs a secure page (https, or index.html opened from disk) so its files can be checked.'],
    quiet: 0, recovered: true }, 'a missing file, no connection, an old browser and a page that cannot check hashes each say so, and trying again later works');

  // Save locally off: nothing stays, nothing is added.
  t.equal(await b.eval(`${wait} const had = await stored(); $('#save-settings').click(); await until(async () => !(await stored())); const cleared = await stored(); restart(); await personMask(state.bgImage); const after = [names(), await stored()]; $('#save-settings').click(); return [had, cleared, after];`),
    ['library loader person runtime', '', ['library loader person runtime', '']], 'turning Save locally off removes the kept files, and none are kept while it is off');

  // The browser itself refuses code from an address, even our own unchecked file, and pictures from elsewhere.
  t.equal(await b.eval(`const blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(e.effectiveDirective + ' ' + new URL(e.blockedURI).host.replace(location.host, 'here')));
    const failed = await import(new URL(MODEL_FILES.library.url, document.baseURI)).then(() => false, () => true);
    await new Promise(r => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm/vision_wasm_internal.js'; s.onload = s.onerror = r; document.body.append(s); });
    await new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = 'https://example.com/pixel.png'; });
    await new Promise(r => setTimeout(r, 100)); return [failed, blocked];`), [true, ['script-src-elem here', 'script-src-elem cdn.jsdelivr.net', 'img-src example.com']], 'the page cannot load a script from any address or a picture from another site');
  // Refused loads are reported on the console too; they are what this suite asks for.
  b.errors.splice(0, b.errors.length, ...b.errors.filter(e => !/Content Security Policy/.test(e)));
}
