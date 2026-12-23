// SPDX-License-Identifier: AGPL-3.0-only
// What the browser keeps, when more than one tab, a full disk or an odd file gets in the way.
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser, url = `${t.url}/index.html`;
  const HELP = `
    const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (f, ms = 8000) => { for (let i = 0; i < ms / 50 && !(await f()); i++) await wait(50); return !!(await f()); };
    const texts = d => d.layers.filter(isText).map(l => l.text), title = text => adoptLayers([{ type: 'text', text }], false), said = () => $('#toast').textContent;
    const picture = async (color, type = 'image/png') => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 320, 180); return new File([await new Promise(r => c.toBlob(r, type))], 'p.png', { type }); };
    const record = id => idb.get('design:' + id), pixel = img => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };`;
  const run = (body, ms) => b.eval(HELP + body, ms);

  // An edit made right before leaving.
  await b.eval(LOAD_FRAME);
  await run(`await wait(700); current().text = 'LAST WORDS'; commitSoon();`);
  await b.goto(url);
  t.equal(await run(`return texts(state.design);`), ['LAST WORDS'], 'an edit made right before the page closes is kept');

  // A second tab, opened from the first so that it can be reached.
  const tabs = await run(`
    const id = state.designId; await saveToLibraryNow(); persist();
    const box = window.open(location.href, '_blank'); if (!box) throw new Error('no second tab'); await until(() => box.document.readyState === 'complete' && box.document.querySelector('#toast'));
    window.inTab = body => new Promise((resolve, reject) => {
      const s = box.document.createElement('script'); box.done = resolve; box.failed = e => reject(new Error(e));
      s.textContent = '(async () => { ' + ${JSON.stringify(HELP)} + body + ' })().then(done, e => failed(String(e)))'; box.document.body.append(s);
    });
    window.box = box;
    const out = { start: await inTab("await until(() => timeline.index >= 0); return [guest, state.design.layers.length, $('#save-settings').checked, $('#save-settings').disabled, said().includes('open in another tab')];") };
    title('MORE WORK'); await saveToLibraryNow(); persist();
    await inTab("title('OTHER TAB'); state.prefs.showThirds = true; persist(); await saveToLibraryNow(); await newDesign(); await newDesign(); await wait(700); await setBackgroundBlob(await picture('#00f')); await idb.set('frame', { blob: await picture('#00f') }); await idb.del('variants'); await addImageLayer(await picture('#0f0')); commit(); await wait(1500);");
    const rec = await record(id), saved = JSON.parse(localStorage.getItem('fastframe-v2')), frame = await idb.get('frame');
    out.kept = [texts(rec.design), rec.frame.size === state.frameBlob.size, saved.designId === id, frame.blob.size === state.frameBlob.size, (await library.list()).length];
    out.note = await inTab("$('#designs-button').click(); await wait(100); const note = $('#designs-note').textContent; $('#designs').close(); return note.includes('open in another tab');");
    return { ...out, own: [guest, state.saveSettings], id };
  `, 60000);
  t.equal(tabs.start, [true, 0, false, true, true], 'a second tab starts empty, saves nothing and says why');
  t.equal(tabs.kept, [['LAST WORDS', 'MORE WORK'], true, true, true, 1], 'whatever it does, the first tab\'s design, picture and place are untouched');
  t.equal([tabs.note, tabs.own], [true, [false, true]], 'Designs explains it there, and the first tab goes on saving');

  // The first tab goes away: the second takes over, with what is on it.
  const over = await run(`
    clearTimeout(persistTimer); clearTimeout(libraryTimer); persistTimer = commitTimer = 0; guest = true;   // this one is done
    state.presets.push({ id: 'p-first', name: 'First', style: {} }); localStorage.setItem('fastframe-v2', JSON.stringify({ ...JSON.parse(localStorage.getItem('fastframe-v2')), presets: state.presets }));
    await wait(3500); const early = await inTab('return guest;');
    letGo(); const took = await inTab("title('MINE'); commit(); return until(() => !guest, 12000);");
    await inTab("await saveToLibraryNow(); await wait(300);");
    const recs = await library.list(), mine = recs.find(r => r.id !== ${JSON.stringify(tabs.id)});
    return { early, took, all: recs.length, first: texts(recs.find(r => r.id === ${JSON.stringify(tabs.id)}).design), mine: texts(mine.design).includes('MINE') && !!mine.frame, picture: (await idb.keys()).includes('asset:' + mine.design.layers.find(l => l.type === 'image').asset), box: await inTab("return [$('#save-settings').checked, $('#save-settings').disabled, state.presets.map(p => p.name)];"), closed: (box.close(), true) };
  `, 60000);
  t.equal(over, { early: true, took: true, all: 2, first: ['LAST WORDS', 'MORE WORK'], mine: true, picture: true, box: [true, false, ['First']], closed: true }, 'when the first tab is gone the second saves its design as another one, and keeps the presets');
  await b.goto(url);
  t.equal(await run(`return [guest, texts(state.design).includes('MINE'), !!state.bgImage];`), [false, true, true], 'a reload then opens that design, and is not a guest');

  // Chrome answers a write that does not fit with success, and then aborts it.
  const full = await run(`
    const real = idb.db.transaction, before = state.designId; title('TOO MUCH');
    idb.db.transaction = function (names, mode) {
      const tx = real.call(this, names, mode); if (mode !== 'readwrite') return tx;
      const store = tx.objectStore('kv'), put = store.put; store.put = (...a) => { const r = put.apply(store, a); r.addEventListener('success', () => tx.abort()); return r; };
      tx.objectStore = () => store; return tx;
    };
    const answer = await Promise.race([saveToLibraryNow(), wait(5000).then(() => 'hangs')]), toastSays = said().includes('refused to store it') || said().includes('refused to store the design');
    await Promise.race([newDesign(), wait(5000)]); const stays = state.designId === before;
    const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e);
    delete idb.db.transaction; const again = await saveToLibraryNow();
    return { answer, toastSays, stays, asks: e.defaultPrevented, again };
  `, 40000);
  t.equal(full, { answer: false, toastSays: true, stays: true, asks: true, again: true }, 'storage that is really full is noticed: it says so, keeps the design open and asks before leaving');

  // localStorage is shared with every other app on the address; when it is full, the library still saves.
  await run(`const real = Storage.prototype.setItem; await wait(5); title('NEWER'); Storage.prototype.setItem = function (k, v) { if (k === 'fastframe-v2') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; commit(); await wait(2500);`);   // left to save itself
  await b.goto(url);
  t.equal(await run(`return texts(state.design).includes('NEWER');`), true, 'with localStorage full the design is saved all the same, and a reload opens the newer copy');

  // Pictures that undo or paste bring back after they were cleaned away.
  await run(`await newDesign(); title('B'); await saveToLibraryNow(); window.idB = state.designId; await newDesign(); const l = await addImageLayer(await picture('#f00')); state.layerClipboard = clone([l]); removeLayer(l.id); commit(); await saveToLibraryNow();
    await openDesignById(idB); await wait(200); document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })); await saveToLibraryNow(); persist();`);
  await b.goto(url);
  t.equal(await run(`const l = state.design.layers.find(x => x.type === 'image'); return [texts(state.design), !!l, assets.has(l?.asset)];`), [['B'], true, true], 'an image layer pasted into another design still has its picture after a reload');

  // An SVG as the frame.
  const svg = await run(`
    await newDesign();
    await setBackgroundBlob(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#ff0000"/></svg>'], 'a.svg', { type: 'image/svg+xml' }), { name: 'a.svg' });
    await saveToLibraryNow(); persist(); return [state.frameBlob.type, state.bgImage.width, state.bgImage.height, pixel(state.bgImage)];
  `);
  t.equal(svg, ['image/png', 1920, 1080, [255, 0, 0]], 'an SVG used as the frame is drawn sharp and kept as a PNG');
  await b.goto(url);
  t.equal(await run(`const rec = await record(state.designId); return [!!state.bgImage && pixel(state.bgImage), await loadDesignRecord(rec)];`), [[255, 0, 0], true], 'so the design opens again after a reload, and from Designs');

  // A design file: its pictures never replace those of another design, and nothing is added to it.
  const file = await run(`
    const png = await picture('#00ff00'), url = await blobToDataURL(png), mine = await addImageLayer(await picture('#ff0000')); await saveToLibraryNow();
    const layer = { type: 'image', asset: mine.asset, x: 100, y: 100, w: 50, h: 50 }, open = d => openDesignFile(new File([JSON.stringify({ app: 'FastFrame', version: 2, ...d })], 'x.fastframe.json'));
    await open({ design: { layers: [layer] }, assets: { [mine.asset]: url } }); await saveToLibraryNow();
    const theirs = state.design.layers[0].asset, out = [theirs !== mine.asset, pixel(assets.get(theirs).bitmap), pixel(await createImageBitmap(await idb.get('asset:' + mine.asset)))];
    await open({ design: { layers: [] }, frame: url }); return [...out, state.design.layers.length, !!state.bgImage];
  `);
  t.equal(file, [true, [0, 255, 0], [255, 0, 0], 0, true], 'pictures in a design file get names of their own, and a file with only a frame opens as just that');

  // Presets from a file are repaired like designs.
  const preset = await run(`
    const input = $('#import-presets'), dt = new DataTransfer(); dt.items.add(new File([JSON.stringify({ presets: [{ name: 'Broken', style: { fill: null, fontSize: 'x', curve: 5, evil: 1 } }] })], 'p.json')); input.files = dt.files; input.dispatchEvent(new Event('change'));
    await until(() => state.presets.some(p => p.name === 'Broken')); const p = state.presets.find(p => p.name === 'Broken');
    title('X'); state.selected = state.design.layers[0].id; $('#preset-select').value = p.id; $('#apply-preset').click(); await wait(100);
    return [Object.keys(p.style).sort(), p.style.fill.type, typeof p.style.fontSize, p.style.curve];
  `);
  t.equal(preset, [['curve', 'fill', 'fontSize'], 'solid', 'number', 5], 'a damaged preset file cannot stop the page');

  // Fonts survive turning Save locally off and on.
  const fonts = await run(`
    await addFontFile(new File([await (await fetch('assets/fonts/JetBrainsMono-Regular.ttf')).arrayBuffer()], 'Kept Font.ttf'));
    const names = async () => ((await idb.get('fonts')) || []).map(f => f.family), out = [await names()];
    $('#save-settings').click(); await until(async () => !(await names()).length); out.push(await names()); $('#save-settings').click(); await until(async () => (await names()).length); out.push(await names()); return out;
  `);
  t.equal(fonts, [['Kept Font'], [], ['Kept Font']], 'loaded fonts are stored again when Save locally is turned back on');
}
