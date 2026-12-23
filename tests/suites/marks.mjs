// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// The brace, check and cross marks, and the hand-drawn style.
export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);
  const HELP = `
    const render = l => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1); return x.getImageData(0, 0, 1280, 720).data; };
    const inked = d => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; };
    const alphaAt = (d, a, y) => d[(Math.round(y) * 1280 + Math.round(a)) * 4 + 3];
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  `;

  // The new marks: where they put ink.
  const marks = await b.eval(`${HELP}
    const make = (shape, over = {}) => makeLayer({ id: shape, type: 'shape', shape, x: 640, y: 360, w: 300, h: 200, stroke: { width: 12, color: '#ffffff' }, ...over });
    const brace = render(make('brace')), check = render(make('check')), cross = render(make('cross'));
    return {
      brace: { tip: alphaAt(brace, 640, 455), ends: alphaAt(brace, 492, 262) + alphaAt(brace, 788, 262) > 0, hollow: alphaAt(brace, 640, 300) },
      check: { low: alphaAt(check, 610, 425), center: alphaAt(check, 640, 360) },
      cross: { center: alphaAt(cross, 640, 360), corner: alphaAt(cross, 532, 284) },
    };
  `);
  t.check(marks.brace.tip > 0 && marks.brace.ends && marks.brace.hollow === 0, 'the brace reaches its ends at the top corners and points down in the middle', marks.brace);
  t.check(marks.check.low > 0 && marks.check.center === 0, 'the check dips low on the left and leaves the middle open', marks.check);
  t.check(marks.cross.center > 0 && marks.cross.corner > 0, 'the cross runs corner to corner through the middle', marks.cross);

  // Hand-drawn: the outline goes over twice, slightly off; the same layer always draws the same way.
  const sketch = await b.eval(`${HELP}
    const base = makeLayer({ id: 'sketch-test', type: 'shape', shape: 'ellipse', x: 640, y: 360, w: 400, h: 240, fill: { enabled: false }, stroke: { width: 10, color: '#ffffff' } });
    const plain = render(base), drawn = render({ ...base, sketch: true }), again = render({ ...base, sketch: true }), other = render({ ...base, id: 'another-id', sketch: true });
    const same = (a, c) => a.every((v, i) => v === c[i]);
    // A see-through fill goes down once, so it is no darker than without the hand-drawn style.
    const glass = { ...base, id: 'glass', fill: { enabled: true, type: 'solid', color: '#ff0000' }, stroke: { width: 4, color: '#ffffff' }, opacity: 0.5 };
    return { more: inked(drawn) > inked(plain) * 1.1, steady: same(drawn, again), differs: !same(drawn, plain), seeded: !same(drawn, other),
      fillOnce: alphaAt(render({ ...glass, sketch: true }), 640, 360) === alphaAt(render(glass), 640, 360) };
  `);
  t.equal(sketch, { more: true, steady: true, differs: true, seeded: true, fillOnce: true },
    'Hand-drawn doubles the outline slightly off, the same way every time for a layer (and differently for another), and fills only once');

  // The inspector offers Hand-drawn for pointing marks only, and all eleven marks to switch between.
  const ui = await b.eval(`${HELP}
    if ($('#elements').hidden) $('#toggle-elements').click();
    const tile = n => $$('#elements-grid .tile').find(x => $('span', x).textContent === n);
    tile('Sketch circle').click(); await frame();
    const shown = el => !!el && !el.closest('[hidden]');
    const box = $('[data-prop="sketch"]');
    const circle = { sketch: current().sketch, checked: box.checked, shown: shown(box), kinds: $$('[data-shape-kind]').filter(x => !x.hidden).map(x => x.dataset.shapeKind) };
    box.click(); await frame();
    const off = current().sketch;
    tile('Step').click(); await frame();
    const step = shown(box);
    $('#toggle-elements').click();
    return { circle, off, step };
  `);
  t.equal(ui.circle, { sketch: true, checked: true, shown: true, kinds: ['rect', 'ellipse', 'arrow', 'burst', 'line', 'line-arrow', 'curved-arrow', 'underline', 'brace', 'check', 'cross'] },
    'Sketch circle is hand-drawn, and the inspector offers Hand-drawn and all eleven pointing marks');
  t.equal({ off: ui.off, step: ui.step }, { off: false, step: false }, 'unticking Hand-drawn turns it off; steps do not offer it');
}
