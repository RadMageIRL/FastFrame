// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} current().text = 'ALPHA'; commit(); await saveToLibraryNow();`);

  const first = await b.eval(`
    $('#designs-button').click(); for (let i = 0; i < 40 && !$$('.design-card').length; i++) await new Promise(r => setTimeout(r, 50));
    const cards = $$('.design-card').map(c => ({ name: c.querySelector('input').value, current: c.classList.contains('current'), thumb: !!c.querySelector('img') }));
    $('#designs').close();
    return cards;
  `);
  t.equal(first, [{ name: 'ALPHA', current: true, thumb: true }], 'the open design is in the Designs library, named after its title, with a thumbnail');

  // A new design starts blank, with nothing to undo; the old one stays in the library.
  const fresh = await b.eval(`
    const alphaId = state.designId;
    $('#designs-button').click(); await new Promise(r => setTimeout(r, 200));
    $('#new-design').click(); for (let i = 0; i < 40 && state.designId === alphaId; i++) await new Promise(r => setTimeout(r, 50));
    const blank = { layers: state.design.layers.length, frame: !!state.bgImage, undo: $('#undo').disabled, newId: state.designId !== alphaId };
    const png = await new Promise(r => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 64, 64); c.toBlob(r, 'image/png'); });
    adoptLayers([{ text: 'BETA', fontSize: 90 }], false);
    const img = await addImageLayer(new File([png], 'beta-logo.png', { type: 'image/png' }));
    await saveToLibraryNow();
    return { blank, alphaId, betaId: state.designId, betaAsset: img.asset };
  `);
  t.equal(fresh.blank, { layers: 0, frame: false, undo: true, newId: true }, 'New design starts blank, frameless, with nothing to undo');

  // Open the first one again: its layers and frame come back, and history starts fresh.
  const reopened = await b.eval(`
    $('#designs-button').click(); for (let i = 0; i < 40 && $$('.design-card').length < 2; i++) await new Promise(r => setTimeout(r, 50));
    const names = $$('.design-card input').map(i => i.value);
    const card = $$('.design-card').find(c => c.querySelector('input').value === 'ALPHA');
    [...card.querySelectorAll('button')].find(x => x.textContent === 'Open').click();
    // Opening finishes by closing the dialog, so wait for that rather than the id changing.
    for (let i = 0; i < 80 && $('#designs').open; i++) await new Promise(r => setTimeout(r, 50));
    return { names, texts: state.design.layers.filter(isText).map(l => l.text), frame: !!state.bgImage, undo: $('#undo').disabled, open: $('#designs').open };
  `);
  t.equal(reopened.names, ['BETA', 'ALPHA'], 'the library lists both designs, newest first');
  t.equal({ texts: reopened.texts, frame: reopened.frame, undo: reopened.undo, open: reopened.open }, { texts: ['ALPHA'], frame: true, undo: true, open: false },
    'opening a design brings back its layers and frame with a fresh undo history');

  // Rename, duplicate, and the two-click delete.
  const edits = await b.eval(`
    const wait = () => new Promise(r => setTimeout(r, 250));
    const until = async test => { for (let i = 0; i < 80 && !test(); i++) await new Promise(r => setTimeout(r, 50)); };
    $('#designs-button').click(); await until(() => $$('.design-card.current').length === 1);
    const rename = $$('.design-card').find(c => c.classList.contains('current')).querySelector('input');
    rename.value = 'Launch thumbnail'; rename.dispatchEvent(new Event('change')); await wait();
    const named = state.designName;
    [...$$('.design-card').find(c => c.querySelector('input').value === 'BETA').querySelectorAll('button')].find(x => x.textContent === 'Duplicate').click();
    await until(() => $$('.design-card').length === 3);
    const afterDup = $$('.design-card input').map(i => i.value).sort();
    const copyCard = () => $$('.design-card').find(c => c.querySelector('input').value === 'BETA copy');
    const del = () => [...copyCard().querySelectorAll('button')].find(x => x.classList.contains('danger'));
    del().click(); await wait();
    const armed = { label: del().textContent, stillThere: !!copyCard() };
    del().click(); await wait();
    const afterDel = $$('.design-card input').map(i => i.value).sort();
    $('#designs').close();
    return { named, afterDup, armed, afterDel };
  `);
  t.equal(edits.named, 'Launch thumbnail', 'renaming the open design names it');
  t.equal(edits.afterDup, ['BETA', 'BETA copy', 'Launch thumbnail'], 'Duplicate adds a copy');
  t.equal(edits.armed, { label: 'Really delete?', stillThere: true }, 'the first click on Delete only arms it');
  t.equal(edits.afterDel, ['BETA', 'Launch thumbnail'], 'the second click deletes that design');

  // After a reload the library is intact, the open design is the one you left, and the image
  // in the other design survived the clean-up of unused stored images.
  await b.eval(`persist(); await saveToLibraryNow();`);
  await b.goto(`${t.url}/index.html`);
  const after = await b.eval(`
    const recs = await library.list();
    return { names: recs.map(r => r.name).sort(), open: state.designName, betaImageKept: !!(await idb.get('asset:${fresh.betaAsset}')) };
  `);
  t.equal(after, { names: ['BETA', 'Launch thumbnail'], open: 'Launch thumbnail', betaImageKept: true }, 'the library survives a reload and keeps images used by designs that are not open');
  const beta = await b.eval(`
    $('#designs-button').click(); for (let i = 0; i < 40 && $$('.design-card').length < 2; i++) await new Promise(r => setTimeout(r, 50));
    [...$$('.design-card').find(c => c.querySelector('input').value === 'BETA').querySelectorAll('button')].find(x => x.textContent === 'Open').click();
    for (let i = 0; i < 80 && $('#designs').open; i++) await new Promise(r => setTimeout(r, 50));
    const img = state.design.layers.find(l => l.type === 'image');
    return { text: state.design.layers.filter(isText).map(l => l.text), imageLoaded: !!img && assets.has(img.asset) };
  `);
  t.equal(beta, { text: ['BETA'], imageLoaded: true }, 'opening the other design after a reload brings its image back too');

  // Deleting every design, the open one last, leaves none behind.
  const emptied = await b.eval(`
    $('#designs-button').click(); for (let i = 0; i < 40 && $$('.design-card').length < 2; i++) await new Promise(r => setTimeout(r, 50));
    for (let left = 2; left > 0; left--) {
      const del = $('.design-card.current .danger'); del.click(); del.click();
      for (let i = 0; i < 40 && $$('.design-card').length !== left - 1; i++) await new Promise(r => setTimeout(r, 50));
    }
    await new Promise(r => setTimeout(r, 1500));   // longer than the wait before a design saves itself
    const out = { saved: (await library.list()).length, layers: state.design.layers.length, open: $('#designs').open }; $('#designs').close(); return out;
  `);
  t.equal(emptied, { saved: 0, layers: 0, open: true }, 'deleting the open design really deletes it, also when it is the only one');

  // A design that is kept nowhere is not dropped at the first click, and nothing claims that it was kept.
  const unkept = await b.eval(`
    const wait = ms => new Promise(r => setTimeout(r, ms)), said = () => $('#toast').textContent, on = () => state.design.layers.length, out = {};
    const file = () => new File([JSON.stringify({ app: 'FastFrame', version: 2, design: { layers: [{ type: 'text', text: 'FROM A FILE' }] } })], 'x.fastframe.json');
    adoptLayers([{ type: 'text', text: 'HOURS OF WORK' }], false); await saveToLibraryNow();
    const real = idb.set; idb.set = (key, value) => String(key).startsWith('design:') ? Promise.resolve(undefined) : real.call(idb, key, value);   // what a refused write answers
    await newDesign(); out.refused = [on(), said().includes('refused to store it')];
    await newDesign(); out.doubleClick = on();
    await openDesignFile(file()); await wait(700); out.edited = (current() || state.design.layers[0]).text;
    adoptLayers([{ type: 'text', text: 'MORE' }], false); await newDesign(); out.changedSince = on();
    await wait(700); await newDesign(); out.secondTry = [on(), said()];
    idb.set = real;
    adoptLayers([{ type: 'text', text: 'KEPT' }], false); await newDesign(); out.kept = [on(), said()];
    $('#save-settings').click(); await wait(200);
    adoptLayers([{ type: 'text', text: 'NOT SAVED' }], false); await openDesignFile(file()); out.off = [state.design.layers[0].text, said().includes('Save locally is off')];
    await saveDesign(); await openDesignFile(file()); out.asFile = state.design.layers[0].text;
    $('#save-settings').click(); await wait(200);
    return out;
  `);
  t.equal(unkept, { refused: [1, true], doubleClick: 1, edited: 'HOURS OF WORK', changedSince: 2, secondTry: [0, 'New design.'], kept: [0, 'New design. The last one is kept under Designs.'], off: ['NOT SAVED', true], asFile: 'FROM A FILE' },
    'a design that could not be saved stays until you ask twice or save it as a file');

  // A stored picture or design that the browser cannot read back: nothing is half opened, overwritten or cleaned away.
  const unread = await b.eval(`
    const wait = ms => new Promise(r => setTimeout(r, ms)), decode = window.createImageBitmap, out = {};
    await newDesign(); { ${LOAD_FRAME} } current().text = 'WITH PICTURE'; commit();
    const png = await new Promise(r => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64); c.toBlob(r, 'image/png'); });
    const asset = (await addImageLayer(new File([png], 'logo.png', { type: 'image/png' }))).asset, id = state.designId; await saveToLibraryNow(); persist(); await wait(200);
    const stored = async () => { const r = await idb.get('design:' + id); return [!!r?.frame, r?.design.layers.filter(isText).map(l => l.text).join()]; };
    let fails = 2; window.createImageBitmap = (...a) => fails-- > 0 ? Promise.reject(new Error('unreadable')) : decode(...a);
    await newDesign(); adoptLayers([{ type: 'text', text: 'OPEN NOW' }], false); await saveToLibraryNow(); fails = 2;
    await openDesignById(id); out.secondWind = [state.designId === id, !!state.bgImage];
    await newDesign(); adoptLayers([{ type: 'text', text: 'OPEN NOW' }], false); await saveToLibraryNow(); fails = 99;
    await openDesignById(id); await saveToLibraryNow();
    out.stays = [state.designId === id, state.design.layers.filter(isText).map(l => l.text).join(), $('#toast').textContent.includes('could not be read'), await stored()];
    fails = 0; await openDesignById(id); persist(); await wait(200); fails = 99; state.bgImage = null; state.frameBlob = null;
    await restore(); await saveToLibraryNow(); out.restored = [state.designId === id, await stored(), guest];   // the page has the storage already, so it is no guest
    window.createImageBitmap = decode;
    await newDesign(); await wait(200); const get = idb.get; idb.get = key => String(key).startsWith('design:') ? Promise.resolve(undefined) : get.call(idb, key);
    await loadStoredAssets(); await wait(200); idb.get = get; out.pictureKept = !!(await idb.get('asset:' + asset));
    const real = idb.db.transaction; let trips = 2; idb.db.transaction = function (...a) { if (trips-- > 0) throw new Error('not now'); return real.apply(this, a); };
    out.readAgain = !!(await idb.get('design:' + id)); delete idb.db.transaction;
    const rec = await idb.get('design:' + id), kept = rec.frame; await loadDesignRecord(rec);
    out.ownCopy = state.frameBlob !== kept && state.frameBlob.size === kept.size;   // WebKit cannot store a picture again once its entry is rewritten
    return out;
  `);
  t.equal(unread, { secondWind: [true, true], stays: [false, 'OPEN NOW', true, [true, 'WITH PICTURE']], restored: [false, [true, 'WITH PICTURE'], false], pictureKept: true, readAgain: true, ownCopy: true },
    'a stored design that cannot be read is tried again, and otherwise left whole while the open one stays');
}
