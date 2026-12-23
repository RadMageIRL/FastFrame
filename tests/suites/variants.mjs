// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

const TEXTS = `const texts = () => state.design.layers.filter(isText).map(l => l.text); const tabs = () => $$('#variant-tabs .tab').map(t => t.textContent + (t.classList.contains('active') ? '*' : ''));`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} current().text = 'ORIGINAL'; commit();`);

  const start = await b.eval(`${TEXTS} return { tabs: tabs(), exportHidden: $('#export-variants').hidden };`);
  t.equal(start, { tabs: [], exportHidden: true }, 'a design starts with no variants and only the + Variant button');

  const added = await b.eval(`${TEXTS}
    $('#add-variant').click(); for (let i = 0; i < 40 && tabs().length < 2; i++) await new Promise(r => setTimeout(r, 50));
    return { tabs: tabs(), texts: texts(), undo: $('#undo').disabled };
  `);
  t.equal(added, { tabs: ['A', 'B*'], texts: ['ORIGINAL'], undo: true }, '+ Variant makes B as a copy of A and switches to it with a fresh undo history');

  // Each variant keeps its own text and frame.
  const separate = await b.eval(`${TEXTS}
    current() || select(state.design.layers.find(isText).id);
    state.design.layers.find(isText).text = 'SECOND TAKE'; commit();
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.fillStyle = '#123456'; x.fillRect(0, 0, 320, 180);
    await setBackgroundBlob(await new Promise(r => c.toBlob(r, 'image/png')), { name: 'b.png' });
    const bFrame = [state.bgImage.width, state.bgImage.height];
    $$('#variant-tabs .tab')[0].click(); for (let i = 0; i < 40 && !tabs()[0].endsWith('*'); i++) await new Promise(r => setTimeout(r, 50));
    const a = { texts: texts(), frame: [state.bgImage.width, state.bgImage.height] };
    $$('#variant-tabs .tab')[1].click(); for (let i = 0; i < 40 && !tabs()[1].endsWith('*'); i++) await new Promise(r => setTimeout(r, 50));
    return { a, b: { texts: texts(), frame: [state.bgImage.width, state.bgImage.height] }, bFrame };
  `);
  t.equal(separate.a, { texts: ['ORIGINAL'], frame: [1600, 900] }, 'variant A keeps its own text and frame');
  t.equal(separate.b, { texts: ['SECOND TAKE'], frame: [320, 180] }, 'variant B keeps the text and frame it was given');

  // Up to three variants, then the button stops.
  const limit = await b.eval(`${TEXTS}
    $('#add-variant').click(); for (let i = 0; i < 40 && tabs().length < 3; i++) await new Promise(r => setTimeout(r, 50));
    const three = tabs(); const disabled = $('#add-variant').disabled;
    await addVariant();
    return { three, disabled, stillThree: tabs().length, toast: $('#toast').textContent };
  `);
  t.equal(limit, { three: ['A', 'B', 'C*'], disabled: true, stillThree: 3, toast: 'YouTube tests up to three thumbnails, so three variants is the limit.' }, 'variants stop at three, the Test & Compare limit');

  // Export all variants writes one file per variant.
  const exported = await b.eval(`
    const names = []; const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
    try { await exportVariants(); } finally { HTMLAnchorElement.prototype.click = orig; }
    return names;
  `);
  t.equal(exported.map(n => n.replace(/^.*-variant-/, 'variant-')), ['variant-a.png', 'variant-b.png', 'variant-c.png'], 'Export all variants writes one file per variant');
  t.check(exported[0].startsWith('original-') && exported[1].startsWith('second-take-'), 'each exported variant is named after its own title', exported);

  // Remove C; the rest stay. Then the variants survive a reload.
  const removed = await b.eval(`${TEXTS} $('#delete-variant').click(); for (let i = 0; i < 40 && tabs().length > 2; i++) await new Promise(r => setTimeout(r, 50)); return tabs();`);
  t.equal(removed, ['A', 'B*'], 'removing a variant keeps the others and relabels them');
  await b.eval(`persist(); await new Promise(r => setTimeout(r, 300));`);
  await b.goto(`${t.url}/index.html`);
  const reloaded = await b.eval(`${TEXTS}
    const now = { tabs: tabs(), texts: texts() };
    $$('#variant-tabs .tab')[0].click(); for (let i = 0; i < 40 && !tabs()[0].endsWith('*'); i++) await new Promise(r => setTimeout(r, 50));
    return { now, a: texts() };
  `);
  t.equal(reloaded, { now: { tabs: ['A', 'B*'], texts: ['SECOND TAKE'] }, a: ['ORIGINAL'] }, 'variants survive a reload with their own texts');

  // They travel with the design in the Designs library.
  const library = await b.eval(`${TEXTS}
    await newDesign(); const blank = tabs();
    const recs = await library.list(); const withVariants = recs.find(r => r.variants?.list?.length === 2);
    await loadDesignRecord(withVariants);
    return { blank, restored: tabs() };
  `);
  t.equal(library, { blank: [], restored: ['A*', 'B'] }, 'a new design has no variants, and reopening the tested design brings them back');
}
