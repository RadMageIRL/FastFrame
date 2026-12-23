// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, key } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  const pickers = await b.eval(`return { def: $('#default-preset').value, builtins: [...$('#preset-select').options].map(o => o.textContent) };`);
  t.equal(pickers.def, 'builtin-rdm', 'new text defaults to RDM TXT Default on a fresh install');
  t.check(pickers.builtins.includes('RDM TXT Default'), 'RDM TXT Default is in the preset list', pickers.builtins);

  // The measured RDM look lands on the first captured frame's title.
  await b.eval(LOAD_FRAME);
  const title = await b.eval(`const l = current(); return { family: l.fontFamily, weight: l.fontWeight, caps: l.uppercase, spacing: l.letterSpacing, fill: l.fill.color, effect: [l.effect.type, l.effect.color, l.effect.intensity], shadow: l.shadow.enabled, stroke: l.stroke.width };`);
  t.equal(title, { family: "'Big Shoulders Display', Impact, sans-serif", weight: 800, caps: true, spacing: -10, fill: '#ffd2b5', effect: ['neon', '#ba5c1e', 15], shadow: false, stroke: 0 },
    'the first title uses the RDM look: Big Shoulders 800 caps, #ffd2b5 fill, #ba5c1e neon at 15');

  const heading = await b.eval(`$('#add-heading').click(); const l = current(); return { size: l.fontSize, fill: l.fill.color, effect: l.effect.type };`);
  t.equal(heading, { size: 104, fill: '#ffd2b5', effect: 'neon' }, '+ Heading takes the RDM look but keeps its own 104 px size');

  const plain = await b.eval(`$('#default-preset').value = ''; $('#default-preset').dispatchEvent(new Event('change')); $('#add-heading').click(); const l = current(); return { fill: l.fill.color, effect: l.effect.type };`);
  t.equal(plain, { fill: '#ffffff', effect: 'none' }, 'with New text set to Plain, + Heading is white with no effect');

  const applied = await b.eval(`const l = current(); const size = l.fontSize; $('#preset-select').value = 'builtin-rdm'; $('#apply-preset').click(); return { same: l.fontSize === size, fill: l.fill.color };`);
  t.equal(applied, { same: true, fill: '#ffd2b5' }, 'applying RDM TXT Default restyles the text and keeps its size');

  // The built-in looks: named, distinct, all paint, and scale to the text they land on.
  const builtins = await b.eval(`
    const names = BUILTIN_PRESETS.map(p => p.name);
    const inMenus = BUILTIN_PRESETS.every(p => [...$('#default-preset').options].some(o => o.value === p.id) && [...$('#preset-select').options].some(o => o.value === p.id));
    const painted = {};
    for (const p of BUILTIN_PRESETS) {
      const l = baseLayer({ id: 'look-' + p.id, text: 'Look', fontSize: 100, x: 200, y: 100, ...presetStyleFor(p, 100) });
      await document.fonts.load(fontString(l), l.text);
      const c = document.createElement('canvas'); c.width = 400; c.height = 200; const x = c.getContext('2d', { willReadFrequently: true });
      drawLayer(x, l, 1);
      const d = x.getImageData(0, 0, 400, 200).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      painted[p.name] = n;
    }
    return { names, unique: new Set(names).size === names.length, inMenus, painted };
  `);
  t.equal(builtins.names.length, 14, 'there are 14 built-in looks');
  t.equal(builtins.names[0], 'RDM TXT Default', 'RDM TXT Default is listed first');
  t.equal(builtins.unique, true, 'built-in look names are unique');
  t.equal(builtins.inMenus, true, 'every built-in look is in both the New text and preset menus');
  t.check(Object.values(builtins.painted).every(n => n > 800), 'every built-in look paints its text', builtins.painted);
  const scaled = await b.eval(`
    const p = presetById('builtin-bold-outline');
    return [presetStyleFor(p, 100).stroke.width, presetStyleFor(p, 200).stroke.width, presetStyleFor(p, 50).shadow.distance];
  `);
  t.equal(scaled, [7, 14, 4.5], 'Bold Outline scales its outline and shadow with the text (7 px at 100, 14 px at 200)');
  const replaced = await b.eval(`
    const l = current();
    $('#preset-select').value = 'builtin-highlighter'; $('#apply-preset').click(); const on = l.bg.enabled;
    $('#preset-select').value = 'builtin-clean-caption'; $('#apply-preset').click();
    return { highlightWasOn: on, highlightNow: l.bg.enabled, effect: l.effect.type, family: l.fontFamily };
  `);
  t.equal(replaced, { highlightWasOn: true, highlightNow: false, effect: 'none', family: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif" },
    'applying Clean Caption over Highlighter fully replaces the look');

  const del = await b.eval(`$('#preset-select').value = 'builtin-rdm'; $('#delete-preset').click(); return !!presetById('builtin-rdm');`);
  t.equal(del, true, 'the built-in preset survives a delete');

  // Neon from the effect grid: glow takes the old fill, fill lightens once.
  const neon = await b.eval(`
    const l = current(); l.effect.type = 'none'; l.fill.color = '#ff4fd8'; syncInspector();
    $('[data-fx="neon"]').click(); const first = [l.fill.color, l.effect.color];
    $('[data-fx="neon"]').click(); return { first, again: l.fill.color };
  `);
  t.equal(neon.first, ['#ffc1f1', '#ff4fd8'], 'picking Neon moves the fill color to the glow and lightens the fill');
  t.equal(neon.again, '#ffc1f1', 'clicking Neon again does not lighten the fill a second time');

  // Presets export and import through a file.
  const io = await b.eval(`
    $('#preset-name').value = 'Mine'; $('#save-preset').click();
    const file = JSON.stringify({ app: 'FastFrame', kind: 'presets', presets: state.presets });
    state.presets = []; renderPresetOptions();
    const input = $('#import-presets');
    const load = async (text, name) => { const dt = new DataTransfer(); dt.items.add(new File([text], name)); input.files = dt.files; input.dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 300)); };
    await load(file, 'p.json'); const names = state.presets.map(p => p.name);
    await load('{"x":1}', 'bad.json'); return { names, bad: $('#toast').textContent };
  `);
  t.equal(io.names, ['Mine'], 'an exported preset file imports back');
  t.equal(io.bad, 'That file has no FastFrame presets in it.', 'a file without presets is rejected with a message');

  // Ctrl+S saves the design file.
  const saved = await b.eval(`
    let made = false; const orig = URL.createObjectURL; URL.createObjectURL = x => { made = true; return orig(x); };
    ${key('s', 'ctrlKey: true')} await new Promise(r => setTimeout(r, 800)); URL.createObjectURL = orig;
    return { made, toast: $('#toast').textContent };
  `);
  t.equal(saved, { made: true, toast: 'Design saved.' }, 'Ctrl+S writes the design file');
}
