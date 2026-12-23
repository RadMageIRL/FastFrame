// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// Fill and outline opacity apart from the layer's, and gradient presets for fills.
export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);
  const HELP = `
    const render = (...layers) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#000000'; x.fillRect(0, 0, 1280, 720); for (const l of layers) drawLayer(x, l, 1); return x.getImageData(0, 0, 1280, 720).data; };
    const at = (d, a, y) => [...d.slice((y * 1280 + a) * 4, (y * 1280 + a) * 4 + 3)];
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  `;

  // A shape with a half see-through fill and a solid outline.
  const shape = await b.eval(`${HELP}
    const box = makeLayer({ id: 'box', type: 'shape', shape: 'rect', x: 640, y: 360, w: 400, h: 200, radius: 0, fill: { color: '#ffffff', alpha: 0.5 }, stroke: { width: 10, color: '#ff0000', alpha: 1 } });
    const d = render(box), faint = render({ ...box, id: 'box2', stroke: { ...box.stroke, alpha: 0.5 } });
    return { fill: at(d, 640, 360), edge: at(d, 440, 360), faintEdge: at(faint, 437, 360) };   // 437: the outer half of the outline, off the fill
  `);
  t.equal(shape.fill, [128, 128, 128], 'Fill opacity 50% lets half the backdrop through the fill');
  t.equal(shape.edge, [255, 0, 0], 'the outline stays solid at full outline opacity');
  t.equal(shape.faintEdge, [128, 0, 0], 'Outline opacity 50% fades the outline on its own');

  // Text: fill opacity applies to the letters and accent words; a see-through fill does not show the
  // inner half of the outline through the letters.
  const text = await b.eval(`${HELP}
    const base = { id: 'txt', text: 'I *I*', fontFamily: SANS, fontWeight: 900, fontSize: 300, autoWidth: true, x: 640, y: 360, fill: { color: '#ffffff', alpha: 0.5 }, accentColor: '#00ff00' };
    await document.fonts.ready;
    const l = makeLayer(base), L = layoutOf(l);
    const plainItem = L.items.find(i => !i.accent), accentItem = L.items.find(i => i.accent);
    applyFont(measureCtx, l);
    const stem = it => Math.round(640 + it.x + measureCtx.measureText(it.text).width / 2);
    const d = render(l);
    // Outline: compare where the letters are solid with where an outlined, fully see-through version paints.
    const solid = render(makeLayer({ ...base, id: 'solid', fill: { color: '#ffffff', alpha: 1 } }));
    const ghost = render(makeLayer({ ...base, id: 'ghost', fill: { color: '#ffffff', alpha: 0 }, stroke: { width: 12, color: '#ff0000' } }));
    let inside = 0, leaked = 0, ring = 0;
    for (let i = 0; i < solid.length; i += 4) {
      if (solid[i] === 255 && solid[i + 1] === 255) { inside++; if (ghost[i] > 40) leaked++; }
      else if (ghost[i] > 200) ring++;
    }
    return { letter: at(d, stem(plainItem), 360), accent: at(d, stem(accentItem), 360), inside, leaked, ring };
  `);
  t.equal(text.letter, [128, 128, 128], 'text fill opacity 50% shows half the backdrop through the letters');
  t.equal(text.accent, [0, 128, 0], 'accent words take the same fill opacity');
  t.check(text.inside > 5000 && text.leaked < text.inside * 0.03 && text.ring > 2000, 'an outline around see-through letters stays outside the letters', text);

  // The inspector: Fill opacity and Outline opacity sliders; gradient presets for a fill.
  const ui = await b.eval(`${HELP}
    adoptLayers([{ text: 'GRADIENT', fontSize: 120 }]); await frame();
    const l = current(), shown = el => !!el && !el.closest('[hidden]');
    const chipsBefore = $$('[data-gradients="fill"]').filter(shown).length;
    $$('[name="filltype"]').find(r => r.value === 'gradient').click(); await frame();
    const box = $$('[data-gradients="fill"]').find(shown);
    box.querySelector('[title="Ocean"]').click(); await frame();
    const fill = { type: l.fill.type, colors: [l.fill.color, l.fill.color2] };
    const slider = $$('[data-prop="fill.alpha"]').find(shown); slider.value = 30; slider.dispatchEvent(new Event('input', { bubbles: true })); slider.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const out = slider.closest('label').querySelector('.value').textContent;
    const outline = shown($$('[data-prop="stroke.alpha"]').find(shown)), alpha = l.fill.alpha;
    // A built-in look replaces the whole look, opacity of the fill included.
    $('#preset-select').value = 'builtin-clean-caption'; $('#apply-preset').click(); await frame();
    return { chipsBefore, fill, alpha, out, outline, afterLook: current().fill.alpha };
  `);
  t.equal(ui.chipsBefore, 0, 'gradient presets hide while the fill is solid');
  t.equal(ui.fill, { type: 'gradient', colors: ['#00c6ff', '#0052d4'] }, 'a gradient preset sets both fill colors');
  t.equal({ alpha: ui.alpha, out: ui.out, outline: ui.outline }, { alpha: 0.3, out: '30%', outline: true }, 'the Fill opacity slider sets the fill alone; an Outline opacity slider is there too');
  t.equal(ui.afterLook, 1, 'applying a built-in look resets the fill opacity');
}
