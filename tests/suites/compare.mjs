// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// The side-by-side comparison of variants: true to each variant, and it changes none of them.
const HELPERS = `
  window.settle = (ms = 60) => new Promise(r => setTimeout(r, ms));
  window.until = async test => { for (let i = 0; i < 100 && !await test(); i++) await settle(50); };
  window.open = async () => { $('#compare-variants').click(); await until(() => $$('.compare-item').length === state.variants.list.length); };
  window.hash = c => [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data].reduce((a, v) => (a * 31 + v) >>> 0, 7);
  window.color = async (hex, name) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); x.fillStyle = hex; x.fillRect(0, 0, 1280, 720); await setBackgroundBlob(await new Promise(r => c.toBlob(r)), { name }); };
  window.label = () => state.variants.list[state.variants.active].label;
`;

export default async function (t) {
  const b = t.browser;
  t.equal(await b.eval(`return $('#compare-variants').hidden;`), true, 'with one version there is nothing to compare and no button');
  await b.eval(`${LOAD_FRAME} ${HELPERS} const l = state.design.layers[0]; Object.assign(l, { text: 'FIRST', y: 300 }); commit();
    await addVariant(); await color('#204080', 'b.png'); Object.assign(state.design.layers[0], { text: 'SECOND', y: 300, x: 500 }); commit();
    await addVariant(); await color('#803020', 'c.png'); Object.assign(state.design.layers[0], { text: 'THIRD', y: 650, x: 1000 }); commit();`);

  // Opening it: three columns, the same sizes in each, the open one marked, nothing changed.
  const open = await b.eval(`const design = JSON.stringify(state.design), step = timeline.index, stack = timeline.stack.length, others = JSON.stringify(state.variants.list.slice(0, 2).map(i => i.design)); await open();
    const items = $$('.compare-item'); return { sizes: new Set(items.map(i => $$('canvas', i).map(c => c.style.width + c.style.height).join())).size, cards: $$('canvas', items[0]).length, badges: $$('.feed-badge').filter(x => $('#compare').contains(x)).length,
      active: items.map(i => i.classList.contains('active')), named: items.map(i => i.getAttribute('aria-label')), different: new Set(items.map(i => hash($('canvas', i)))).size,
      untouched: [design === JSON.stringify(state.design), step === timeline.index, stack === timeline.stack.length, others === JSON.stringify(state.variants.list.slice(0, 2).map(i => i.design))], notes: items.map(i => $$('.warnings li:not(.ok)', i).length), focus: $('#compare').contains(document.activeElement) };`);
  t.equal(open, { sizes: 1, cards: 4, badges: 12, active: [false, false, true], named: ['Variant A', 'Variant B', 'Variant C, the one you are editing'], different: 3, untouched: [true, true, true, true], notes: [0, 0, 1], focus: true },
    'three variants side by side at the same four sizes, the open one marked, each with its own notes, and nothing changed by looking');

  // Every picture is that variant's own render: the same as opening it and looking at its preview.
  const faithful = await b.eval(`const shown = $$('.compare-item').map(i => hash($('canvas', i))); $('#compare').close(); const own = [];
    for (let i = 0; i < 3; i++) { await switchVariant(i); await document.fonts.ready; own.push(hash($('canvas', cardThumb(fullRender(state.design, state.bgImage), CARDS[0], '12:34', '')))); } return JSON.stringify(shown) === JSON.stringify(own);`);
  t.equal(faithful, true, 'each picture is exactly what that variant shows when it is open');

  // Light and dark, shared with the previews. Editing from here switches and closes.
  t.equal(await b.eval(`await open(); $('#compare-light').click(); const light = [$('#compare-grid').classList.contains('light'), $('#feed-light').checked]; $('#compare-light').click(); light.push($('#compare-grid').classList.contains('light'));
    $$('.compare-item')[0].querySelector('[aria-label="Edit variant A"]').click(); await until(() => label() === 'A'); return [light, $('#compare').open, label(), state.design.layers[0].text];`), [[true, true, false], false, 'A', 'FIRST'], 'light mode works here and is shared with the previews; Edit opens that variant');

  // Editing one leaves the others alone, and undo is that variant's own.
  t.equal(await b.eval(`state.design.layers[0].text = 'CHANGED'; commit(); await open(); $('#compare').close(); const mine = state.design.layers[0].text; undo(); const back = state.design.layers[0].text; await switchVariant(1); return [mine, back, state.design.layers[0].text, state.variants.list.map(i => i.design.layers[0].text)];`), ['CHANGED', 'FIRST', 'SECOND', ['FIRST', 'SECOND', 'THIRD']], 'after comparing, undo still works and every variant keeps its own words');

  // An edit and an undo right on the heels of a switch, and two switches at once, stay in their own variant.
  t.equal(await b.eval(`const out = [], real = loadStoredAssets; let go; loadStoredAssets = async () => { await new Promise(r => go = r); return real(); };   // hold the slow part of the switch open
    for (const i of [2, 0, 1]) { const done = switchVariant(i); await until(() => state.variants.active === i && go); state.design.layers[0].text += '!'; commit(); undo(); undo(); out.push(state.design.layers[0].text); go(); go = null; await done; }
    loadStoredAssets = real;
    await Promise.all([switchVariant(0), switchVariant(2)]); await switchVariant(1); return [out, state.design.layers[0].text, state.variants.list.map(i => i.design.layers[0].text)];`), [['THIRD', 'FIRST', 'SECOND'], 'SECOND', ['FIRST', 'SECOND', 'THIRD']], 'switching is one step: nothing done during it ends up in another variant');

  // Export one or all from the dialog; the files are the variants' own exports.
  const files = await b.eval(`const saved = []; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { saved.push(this.download.replace(/^.*-variant-/, '')); };
    try { await open(); $('[aria-label="Export variant C"]').click(); await until(() => saved.length === 1); await until(() => $('#toast').textContent === 'Exported variant C.'); const one = saved.splice(0); $('#compare-export').click(); await until(() => saved.length === 3); return [one, saved, label()]; } finally { HTMLAnchorElement.prototype.click = click; $('#compare').close(); }`);
  t.equal(files, [['c.png'], ['a.png', 'b.png', 'c.png'], 'B'], 'one variant or all of them export from here, without switching');

  // After a reload the ones that are not open are drawn from what was stored, pictures included.
  const before = await b.eval(`await switchVariant(2); const blob = await new Promise(r => { const c = document.createElement('canvas'); c.width = c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#00ff00'; x.fillRect(0, 0, 300, 300); c.toBlob(r); }); const im = await addImageLayer(blob, 'logo'); Object.assign(im, { x: 300, y: 300, w: 300, h: 300 }); commit(); await switchVariant(0); await open(); const h = $$('.compare-item').map(i => hash($('canvas', i))); $('#compare').close(); persist(); await saveToLibraryNow(); await settle(400); return h;`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`${HELPERS} await document.fonts.ready; await open(); const h = $$('.compare-item').map(i => hash($('canvas', i))); $('#compare').close(); return h;`), before, 'after a reload the comparison is the same, frames and image layers included');

  // Vertical covers compare in the Shorts shelf; two variants give two columns.
  t.equal(await b.eval(`$('#delete-variant').click(); await until(() => state.variants.list.length === 2); for (const i of [0, 1]) { await switchVariant(i); setDesignSize('shorts'); commit(); } await open(); const out = [$$('.compare-item').length, $$('.compare-item')[0].querySelectorAll('.feed-badge').length, $('.compare-item canvas').style.width]; $('#compare').close(); return out;`), [2, 0, '209px'], 'two vertical covers compare in the Shorts shelf, without a duration badge');

  // An older design file knows nothing of any of this and still opens.
  t.equal(await b.eval(`await openDesignFile(new File([JSON.stringify({ app: 'FastFrame', version: 2, design: { width: 1280, height: 720, layers: [{ type: 'text', text: 'OLD FILE' }] } })], 'old.json')); return [state.design.layers[0].text, $('#compare-variants').hidden];`), ['OLD FILE', true], 'a design file from before opens as it always did');
}
