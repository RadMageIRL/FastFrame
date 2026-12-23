// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);

  // Layout: the old editor lost line breaks and never wrapped on export.
  const layout = await b.eval(`
    const l = baseLayer({ id: 'wrap-test', text: 'ONE TWO THREE FOUR FIVE SIX\\nSEVEN', fontSize: 80, w: 400, autoWidth: false });
    const L = layoutOf(l);
    const hug = baseLayer({ id: 'hug-test', text: 'ONE TWO THREE FOUR FIVE SIX', fontSize: 80, w: 400, autoWidth: true });
    const accent = layoutOf(baseLayer({ id: 'accent-test', text: 'THIS *CHANGED* IT' })).items.filter(i => i.accent).map(i => i.text);
    const literal = layoutOf(baseLayer({ id: 'literal-test', text: '5 * 3' })).items.map(i => i.text);
    return { lines: L.lines.length, lastLine: L.lines.at(-1).words.map(w => w.parts.map(p => p.text).join('')), hugLines: layoutOf(hug).lines.length, accent, literal };
  `);
  t.check(layout.lines >= 3, 'text wider than its box wraps onto more lines', layout.lines);
  t.equal(layout.lastLine, ['SEVEN'], 'a typed line break starts a new line');
  t.equal(layout.hugLines, 1, 'a hugging box does not wrap');
  t.equal(layout.accent, ['CHANGED'], 'words in *asterisks* are marked as accent');
  t.equal(layout.literal, ['5', '*', '3'], 'a single asterisk stays literal text');

  // Preview and export come from one renderer, so a scaled export matches the preview.
  const wysiwyg = await b.eval(`
    adoptLayers(TEMPLATES.find(x => x.name === 'Highlight bar').layers);
    const l = current(); l.text = 'A LONGER LINE THAT *WRAPS* ACROSS\\nTWO PARAGRAPHS'; l.w = 700;
    await document.fonts.ready; renderNow();
    const exp = await renderForExport();
    const c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(exp, 0, 0, c.width, c.height);
    const a = x.getImageData(0, 0, c.width, c.height).data, v = viewCtx.getImageData(0, 0, view.width, view.height).data;
    let diff = 0; for (let i = 0; i < a.length; i += 4) diff += Math.abs(a[i] - v[i]) + Math.abs(a[i+1] - v[i+1]) + Math.abs(a[i+2] - v[i+2]);
    return diff / (a.length / 4);
  `);
  t.check(wysiwyg < 8, 'export scaled to preview size differs by under 8/765 per pixel on average', wysiwyg);

  // Every gallery style and every effect draws something and does not throw.
  const styles = await b.eval(`
    const out = {};
    for (const tpl of TEMPLATES) {
      const c = document.createElement('canvas'); c.width = 640; c.height = 360;
      const x = c.getContext('2d', { willReadFrequently: true });
      for (const [j, def] of tpl.layers.entries()) { const l = baseLayer({ ...def, id: 'tpl-' + tpl.name + j }); await document.fonts.load(fontString(l), l.text); drawLayer(x, l, 0.5); }
      const d = x.getImageData(0, 0, 640, 360).data; let painted = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) painted++;
      out[tpl.name] = painted;
    }
    return out;
  `);
  t.check(Object.keys(styles).length === 16, 'the gallery has 16 text styles', Object.keys(styles));
  t.check(Object.values(styles).every(n => n > 500), 'every text style paints pixels', styles);
  const effects = await b.eval(`
    const l = current(), out = {};
    for (const type of ['none', 'echo', 'splice', 'glitch', 'neon', 'hollow']) { l.effect.type = type; try { renderNow(); out[type] = 'ok'; } catch (e) { out[type] = e.message; } }
    l.curve = -60; renderNow(); l.curve = 0; l.effect.type = 'none';
    return out;
  `);
  t.equal(Object.values(effects), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok'], 'every effect type renders without an exception');

  // Neon glows in its own color, not the fill color.
  const neon = await b.eval(`
    const l = baseLayer({ id: 'neon-test', text: 'I', fontSize: 200, fill: { color: '#000000' }, effect: { type: 'neon', color: '#00ff00', intensity: 50 } });
    l.x = 100; l.y = 100;
    const c = document.createElement('canvas'); c.width = 200; c.height = 200; const x = c.getContext('2d', { willReadFrequently: true });
    drawLayer(x, l, 1);
    const L = layoutOf(l), edge = Math.round(100 + L.minX - 12);
    const p = x.getImageData(edge, 100, 1, 1).data; return [p[0], p[1], p[2]];
  `);
  t.check(neon[1] > 60 && neon[0] < 30, 'neon glow beside the letter is the glow color (green), not the fill (black)', neon);

  // Shadows and see-through fills are painted on shared canvases: what the last layer set must not stay behind.
  const carried = await b.eval(`
    const text = over => baseLayer({ text: 'LEGEND', x: 640, y: 360, w: 1200, fontSize: 200, letterSpacing: 0, ...over });
    const px = l => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1); return x.getImageData(0, 0, 1280, 720).data; };
    const looks = { shadow: { shadow: { enabled: true, color: '#000000', opacity: 1, blur: 0, distance: 30, angle: 90 } }, seeThrough: { fill: { color: '#ffffff', alpha: 0.5 }, stroke: { width: 8, color: '#000000' } } }, out = {};
    for (const [name, look] of Object.entries(looks)) { scratch.width = isolated.width = 1; const alone = px(text(look)); px(text({ ...look, letterSpacing: 300 })); const after = px(text(look)); out[name] = alone.some(v => v) && alone.every((v, i) => v === after[i]); }
    return out;`);
  t.equal(carried, { shadow: true, seeThrough: true }, 'the letter spacing of one text never reaches the shadow or fill of the next');

  // Frame tone: brightness, contrast, saturation and the Pop preset, through the shared renderer.
  const tone = await b.eval(`
    const c0 = document.createElement('canvas'); c0.width = 64; c0.height = 36; const x0 = c0.getContext('2d'); x0.fillStyle = 'rgb(160,90,90)'; x0.fillRect(0, 0, 64, 36);
    const saved = state.bgImage; state.bgImage = await createImageBitmap(c0);
    select(null);   // the canvas controls, Pop included, are what you see with nothing selected
    const px = () => { const c = document.createElement('canvas'); c.width = 128; c.height = 72; const x = c.getContext('2d', { willReadFrequently: true }); drawBackground(x, 128 / state.design.width); return [...x.getImageData(64, 36, 1, 1).data].slice(0, 3); };
    const D = state.design, base = px();
    D.bgBright = 150; const bright = px(); D.bgBright = 100;
    D.bgSat = 0; const gray = px(); D.bgSat = 100;
    const index = timeline.index; $('#pop-frame').click(); const popped = px(); const undoable = timeline.index === index + 1;
    const values = [D.bgBright, D.bgContrast, D.bgSat];
    $('#reset-frame-adjust').click(); const reset = px();
    state.bgImage = saved; renderNow();
    const spread = p => Math.max(...p) - Math.min(...p);
    return { brighter: bright.every((v, i) => v > base[i]), gray: spread(gray) <= 2, popMoreColor: spread(popped) > spread(base), values, undoable, reset: JSON.stringify(reset) === JSON.stringify(base) };
  `);
  t.equal(tone, { brighter: true, gray: true, popMoreColor: true, values: [105, 115, 135], undoable: true, reset: true },
    'frame brightness, saturation and Pop change the frame, Pop is one undo step, and Reset puts it back');

  // Transparent export keeps alpha; a normal export is opaque.
  const alpha = await b.eval(`
    $('#export-transparent').checked = true; const a = (await renderForExport()).getContext('2d').getImageData(2, 2, 1, 1).data[3];
    $('#export-transparent').checked = false; const o = (await renderForExport()).getContext('2d').getImageData(2, 2, 1, 1).data[3];
    return [a, o];
  `);
  t.equal(alpha, [0, 255], 'transparent export has a clear corner, normal export an opaque one');
}
