// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);
  // A font file loads, applies, and is stored.
  const font = await b.eval(`
    const buf = await (await fetch('assets/fonts/JetBrainsMono-Regular.ttf')).arrayBuffer();
    const input = $('#font-file'); const dt = new DataTransfer(); dt.items.add(new File([buf], 'My Test Font.ttf')); input.files = dt.files; input.dispatchEvent(new Event('change'));
    for (let i = 0; i < 40 && !FONTS.uploaded.length; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    current().rotation = 12; commit(); persist();
    return { layer: current().fontFamily, stored: ((await idb.get('fonts')) || []).map(f => f.family) };
  `);
  t.equal(font.layer, "'My Test Font', sans-serif", 'a loaded font file is applied to the selected text');
  t.equal(font.stored, ['My Test Font'], 'the font file is stored for next time');

  const before = await b.eval(`return JSON.stringify(state.design.layers.map(l => [l.text, Math.round(l.x), l.rotation, l.fontFamily]));`);
  await b.goto(`${t.url}/index.html`);
  const after = await b.eval(`return { layers: JSON.stringify(state.design.layers.map(l => [l.text, Math.round(l.x), l.rotation, l.fontFamily])), frame: !!state.bgImage, font: document.fonts.check("40px 'My Test Font'"), undo: $('#undo').disabled };`);
  t.equal(after.layers, before, 'a reload restores the layers exactly');
  t.equal(after.frame, true, 'a reload restores the frame');
  t.equal(after.font, true, 'a reload re-registers the stored font');
  t.equal(after.undo, true, 'a reload starts with nothing to undo');

  // Design files round-trip, and junk is refused.
  const file = await b.eval(`
    const data = { app: 'FastFrame', version: 2, design: clone(state.design), frame: await blobToDataURL(state.frameBlob) };
    const count = state.design.layers.length;
    state.design.layers = []; state.bgImage = null;
    await openDesignFile(new File([JSON.stringify(data)], 'x.fastframe.json'));
    const back = { layers: state.design.layers.length === count, frame: !!state.bgImage };
    await openDesignFile(new File(['{"nope":1}'], 'bad.json'));
    return { ...back, bad: $('#toast').textContent };
  `);
  t.equal(file.layers, true, 'opening a saved design restores its layers');
  t.equal(file.frame, true, 'opening a saved design restores its frame');
  t.equal(file.bad, 'That file is not a FastFrame design.', 'a non-design file is refused with a message');

  // Presets saved by the old GutnCut editor migrate on first run.
  await b.eval(`
    localStorage.removeItem('fastframe-v2');
    localStorage.setItem('gutncut-screenshot-settings-v1', JSON.stringify({ saveSettings: true, presets: [{ id: 'p1', name: 'Old orange', style: { fontFamily: 'Arial, sans-serif', fontSize: 40, color: '#ffb080', background: 'rgba(10,20,30,.25)', align: 'left', shadow: true } }] }));
  `);
  await b.goto(`${t.url}/index.html`);
  const legacy = await b.eval(`const p = state.presets[0]; return p && { name: p.name, fill: p.style.fill.color, bg: [p.style.bg.color, p.style.bg.opacity], shadow: p.style.shadow.enabled };`);
  t.equal(legacy, { name: 'Old orange', fill: '#ffb080', bg: ['#0a141e', 0.25], shadow: true }, 'an old GutnCut preset migrates with its colors, box and shadow');

  // Turning off local saving clears stored data.
  const off = await b.eval(`$('#save-settings').checked = false; $('#save-settings').dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 300)); return { frame: await idb.get('frame'), saved: JSON.parse(localStorage.getItem('fastframe-v2')) };`);
  t.equal(off.frame, undefined, 'turning off Save locally removes the stored frame');
  t.equal(off.saved, { version: 2, saveSettings: false }, 'turning off Save locally leaves only that setting in storage');

  // With nothing saved locally, leaving the page with work open asks first.
  b.dialogs.length = 0;
  await b.goto(`${t.url}/index.html`);
  t.equal(b.dialogs, ['beforeunload'], 'leaving with unsaved work and Save locally off raises the leave-page prompt');
}
