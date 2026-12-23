// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, handlePoint } from '../lib/page.mjs';

// Paints black and white stripes (1 px by default), then the given layers over them; returns
// pixel helpers. With ramp, the gray climbs one step per column instead, so no two blocks side by side match.
const STRIPES = `
  const striped = (layers, { size = 1280, stripe = 1, ramp = false } = {}) => {
    const c = document.createElement('canvas'); c.width = size; c.height = Math.round(size * 9 / 16);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff';
    if (ramp) for (let i = 0; i < c.width; i++) { x.fillStyle = rgbToHex(i % 256, i % 256, i % 256); x.fillRect(i, 0, 1, c.height); }
    else for (let i = 0; i < c.width; i += stripe * 2) x.fillRect(i, 0, stripe, c.height);
    for (const l of layers) drawLayer(x, l, size / 1280);
    const px = (a, b) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3);
    const spread = (a, b, w, hgt) => { const d = x.getImageData(a, b, w, hgt).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return hi - lo; };
    return { px, spread };
  };
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);

  // Blur smooths what is under it, inside its box only.
  const blur = await b.eval(`${STRIPES}
    const l = baseShape({ id: 'blur-test', shape: 'blur', x: 640, y: 360, w: 400, h: 120, radius: 0, fill: { enabled: false } });
    const { px, spread } = striped([l]);
    return { inside: spread(560, 330, 160, 60), outside: spread(300, 330, 40, 60), edge: px(437, 360).join() };
  `);
  t.check(blur.inside < 40, 'blur flattens 1 px stripes inside its box', blur.inside);
  t.equal(blur.outside, 255, 'pixels outside the box keep their stripes');

  // Strength sets how far the blur reaches: 10 px stripes survive a light blur, not a strong one.
  const strength = await b.eval(`${STRIPES}
    const at = amount => striped([baseShape({ id: 'blur-' + amount, shape: 'blur', x: 640, y: 360, w: 400, h: 120, radius: 0, amount, fill: { enabled: false } })], { stripe: 10 }).spread(560, 330, 160, 60);
    return { light: at(5), strong: at(100) };
  `);
  t.check(strength.light > 150 && strength.strong < 60, 'Strength 5 leaves 10 px stripes visible; Strength 100 flattens them', strength);

  // Pixelate turns what is under it into flat blocks, all the way to the box edge.
  const pix = await b.eval(`${STRIPES}
    // 130 px tall: not a whole number of 20 px blocks, so the last row of blocks is only partly over the box.
    const l = baseShape({ id: 'pix-test', shape: 'pixelate', x: 640, y: 360, w: 410, h: 130, radius: 0, amount: 45, fill: { enabled: false } });
    const { px, spread } = striped([l]);
    const size = Math.round(3 + 45 * 0.37), x0 = 435, y0 = 295;   // block size and the box's corner at 1280 x 720, k = 1
    const solid = v => v.every(c => c > 60 && c < 200), same = (...ps) => ps.every(p => p.join() === ps[0].join());
    // The last row of blocks: the box ends at y = 425, mid-block. Neighboring white and black stripe columns must match.
    const lastRow = same(px(600, 423), px(601, 423), px(610, 423)) && solid(px(601, 423));
    // On a ramp, a block is one color and its neighbor another, so the block size shows.
    const n = striped([l], { ramp: true }).px;
    const blocks = { same: same(n(x0 + 2, y0 + 2), n(x0 + size - 3, y0 + size - 3)), next: !same(n(x0 + 2, y0 + 2), n(x0 + size + 2, y0 + 2)) };
    return { size, sameBlock: blocks.same && blocks.next, gray: solid(px(x0 + 2, y0 + 2)), lastRow, outside: spread(300, 330, 40, 60) };
  `);
  t.equal(pix.sameBlock, true, 'pixelate makes every pixel of a block one color and the next block another (20 px blocks at Strength 45)');
  t.equal(pix.gray, true, 'a block averages the black and white stripes under it');
  t.equal(pix.lastRow, true, 'the last row of blocks is solid too, nothing of the original shows through');
  t.equal(pix.outside, 255, 'pixelate leaves the rest of the canvas alone');

  // Only layers below a cover are hidden; a layer above it stays sharp. One renderer for both.
  const order = await b.eval(`
    const D = clone(state.design); D.bgColor = '#000000';
    D.layers = [
      makeLayer({ id: 'below', text: 'BELOW', fontFamily: SANS, fontWeight: 900, fontSize: 90, autoWidth: true, x: 640, y: 330, fill: { color: '#ff0000' } }),
      makeLayer({ id: 'cover', type: 'shape', shape: 'blur', x: 640, y: 360, w: 700, h: 260, amount: 80, fill: { enabled: false } }),
      makeLayer({ id: 'above', text: 'ABOVE', fontFamily: SANS, fontWeight: 900, fontSize: 90, autoWidth: true, x: 640, y: 400, fill: { color: '#00ff00' } }),
    ];
    await document.fonts.ready;
    const count = hidden => {
      D.layers[1].hidden = hidden;
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const x = c.getContext('2d', { willReadFrequently: true }); drawDesign(x, 1, { design: D, bgImage: null });
      const d = x.getImageData(290, 230, 700, 260).data; let red = 0, green = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] === 255 && d[i + 1] === 0) red++; if (d[i] === 0 && d[i + 1] === 255) green++; }
      return { red, green };
    };
    return { plain: count(true), covered: count(false) };
  `);
  t.check(order.plain.red > 2000 && order.covered.red < order.plain.red * 0.02, 'text below the blur is no longer readable', order);
  t.equal(order.covered.green, order.plain.green, 'text above the blur is untouched');

  // The inspector: covers show Strength and the privacy note, offer Blur and Pixelate, and no fill.
  const ui = await b.eval(`
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    if ($('#elements').hidden) $('#toggle-elements').click();
    $$('#elements-grid .tile').find(x => $('span', x).textContent === 'Blur').click(); await frame();
    const shown = sel => { const el = $(sel); return !!el && !el.closest('[hidden]'); };
    const kinds = $$('[data-shape-kind]').filter(x => !x.hidden).map(x => x.textContent);
    const before = { title: $('#layer-title').textContent, strength: shown('[data-prop="amount"]'), fill: shown('[data-prop="fill.enabled"]'), radius: shown('[data-prop="radius"]'), kinds };
    $('[data-shape-kind="pixelate"]').click(); await frame();
    const slider = $('[data-prop="amount"]'); slider.value = 80; slider.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const after = { shape: current().shape, amount: current().amount, out: slider.closest('label').querySelector('.value').textContent };
    $$('#elements-grid .tile')[0].click(); await frame();
    const arrowKinds = $$('[data-shape-kind]').filter(x => !x.hidden).length;
    return { before, after, arrowKinds, toggled: !$('#elements').hidden && ($('#toggle-elements').click(), true) };
  `);
  t.equal(ui.before, { title: 'Blur', strength: true, fill: false, radius: true, kinds: ['Blur', 'Pixelate'] }, 'a blur shows Strength and corner radius, no fill, and offers Blur or Pixelate');
  t.equal(ui.after, { shape: 'pixelate', amount: 80, out: '80' }, 'switching to Pixelate and changing Strength apply to the layer');
  t.equal(ui.arrowKinds, 11, 'an arrow still offers the eleven pointing marks, not the covers');

  // Spotlight: dims around its box; two spotlights share one backdrop; layers above stay bright.
  const spot = await b.eval(`
    const D = clone(state.design); D.bgColor = '#ffffff';
    const lamp = (id, over) => makeLayer({ id, type: 'shape', shape: 'spotlight', x: 400, y: 360, w: 300, h: 200, radius: 0, opacity: 0.6, amount: 0, fill: { color: '#000000' }, ...over });
    const render = layers => {
      D.layers = layers;
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const x = c.getContext('2d', { willReadFrequently: true }); drawDesign(x, 1, { design: D, bgImage: null });
      return (a, b) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3);
    };
    const one = render([lamp('a')]);
    const two = render([lamp('a'), lamp('b', { shape: 'spotlight-circle', x: 900, y: 360, w: 240, h: 240 }), makeLayer({ id: 'top', type: 'shape', shape: 'rect', x: 1150, y: 650, w: 60, h: 40, radius: 0, fill: { color: '#ff0000' } })]);
    const overlap = render([lamp('a'), lamp('b', { x: 500, y: 360 })]);
    const soft = render([lamp('a', { amount: 100 })]);
    return {
      inside: one(400, 360)[0], outside: one(100, 100)[0], edgeIn: one(252, 360)[0], edgeOut: one(247, 360)[0],
      twoHoles: [two(400, 360)[0], two(900, 360)[0]], twoOutside: two(100, 100)[0], above: two(1150, 650),
      overlap: overlap(450, 360)[0], softOut: soft(247, 360)[0],
    };
  `);
  t.check(spot.inside === 255 && Math.abs(spot.outside - 102) <= 2, 'a spotlight leaves its box bright and dims the rest by its opacity (60% black on white)', spot);
  t.check(spot.edgeIn === 255 && Math.abs(spot.edgeOut - 102) <= 2, 'with no soft edge the spotlight edge is sharp', spot);
  t.check(spot.softOut > spot.edgeOut + 20, 'Soft edge feathers the border of the spotlight', spot);
  t.check(spot.twoHoles.every(v => v === 255) && Math.abs(spot.twoOutside - 102) <= 2, 'two spotlights light up two places and dim the rest only once', spot);
  t.equal(spot.overlap, 255, 'where two spotlights overlap the area stays bright');
  t.equal(spot.above, [255, 0, 0], 'a layer above the spotlight is not dimmed');

  const spotUi = await b.eval(`
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    if ($('#elements').hidden) $('#toggle-elements').click();
    $$('#elements-grid .tile').find(x => $('span', x).textContent === 'Spotlight').click(); await frame();
    const shown = el => !!el && !el.closest('[hidden]');
    const section = $('#shape-kinds').closest('.section-body');
    const colors = $$('[data-prop="fill.color"]', section).filter(shown).map(el => el.closest('label').firstChild.textContent);
    const out = { title: $('#layer-title').textContent, colors, soft: shown($('[data-when="focus"] [data-prop="amount"]')), shadow: shown($('#shadow-section')),
      kinds: $$('[data-shape-kind]').filter(x => !x.hidden).map(x => x.textContent), fillToggle: shown($('[data-prop="fill.enabled"]', section)) };
    current().x = 1200; current().y = 680; renderNow(); await new Promise(r => setTimeout(r, 400));
    out.badge = $$('#feed-warnings li').some(li => li.textContent.includes('Spotlight'));
    $('#toggle-elements').click();
    return out;
  `);
  t.equal(spotUi, { title: 'Spotlight box', colors: ['Dim color'], soft: true, shadow: false, kinds: ['Spotlight box', 'Spotlight circle'], fillToggle: false, badge: false },
    'a spotlight shows Dim color and Soft edge, no fill or shadow, offers box or circle, and is not flagged under the duration badge');

  // Magnifier: renders what is under it again at the larger scale, so detail finer than the canvas shows.
  const lens = await b.eval(`
    // A 2560 x 1440 frame of 1 px stripes: on the 1280 x 720 canvas they average to gray.
    const c = document.createElement('canvas'); c.width = 2560; c.height = 1440; const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 2560, 1440); x.fillStyle = '#fff'; for (let i = 0; i < 2560; i += 2) x.fillRect(i, 0, 1, 1440);
    x.fillStyle = '#ff0000'; x.fillRect(400, 400, 80, 80);   // a red square at canvas point (220, 220)
    await setBackgroundBlob(await new Promise(r => c.toBlob(r, 'image/png')), { name: 'stripes.png' });
    state.design.layers = [];
    adoptLayers([{ ...ELEMENTS.find(e => e.name === 'Magnifier').layer, x: 900, y: 360, w: 300, h: 300, zoom: 4, src: { x: 640, y: 500 } }], false);
    const l = current();
    const shot = () => { const v = document.createElement('canvas'); v.width = 1280; v.height = 720; const vx = v.getContext('2d', { willReadFrequently: true }); drawDesign(vx, 1); return vx; };
    const spread = (vx, a, y, w, hgt) => { const d = vx.getImageData(a, y, w, hgt).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return hi - lo; };
    let vx = shot();
    const sharp = { canvas: spread(vx, 100, 600, 40, 20), lens: spread(vx, 880, 340, 40, 40) };
    l.src = { x: 220, y: 220 }; vx = shot();
    const red = [...vx.getImageData(900, 360, 1, 1).data].slice(0, 3);
    // The small ring around the source: on its edge, in the outline color.
    const ring = [...vx.getImageData(220 + 300 / 4 / 2, 220, 1, 1).data].slice(0, 3);
    l.showSource = false; const noRing = [...shot().getImageData(220 + 300 / 4 / 2, 220, 1, 1).data].slice(0, 3); l.showSource = true;
    // A layer below the magnifier shows up in it; one above does not.
    adoptLayers([{ type: 'shape', shape: 'rect', x: 220, y: 220, w: 30, h: 30, radius: 0, fill: { color: '#0000ff' } }], false);
    const above = shot().getImageData(900, 360, 1, 1).data[2];
    const blue = state.design.layers.pop(); state.design.layers.unshift(blue);
    const below = [...shot().getImageData(900, 360, 1, 1).data].slice(0, 3);
    state.design.layers.shift(); select(l.id);
    let alone; try { const t = document.createElement('canvas'); t.width = 320; t.height = 180; drawLayer(t.getContext('2d'), l, 0.25); alone = 'ok'; } catch (e) { alone = e.message; }
    return { sharp, red, ring, noRing, above, below, alone };
  `);
  t.check(lens.sharp.canvas < 40 && lens.sharp.lens > 100, 'the magnifier shows stripes too fine for the canvas: it renders the frame again at its zoom', lens.sharp);
  t.equal(lens.red, [255, 0, 0], 'the middle of the magnifier shows its source point');
  t.equal({ ring: lens.ring, noRing: lens.noRing.join() !== '255,255,255' }, { ring: [255, 255, 255], noRing: true }, 'a ring in the outline color marks where it looks, unless Show where it looks is off');
  t.equal({ above: lens.above === 255 ? 'shown' : 'not shown', below: lens.below }, { above: 'not shown', below: [0, 0, 255] }, 'layers below the magnifier show in it, layers above do not');
  t.equal(lens.alone, 'ok', 'a magnifier drawn on its own (a gallery tile) magnifies the pixels there');

  // The pink target handle moves the source point; undo puts it back; a new canvas size moves it along.
  await b.eval(`renderNow();`);
  const target = await handlePoint(b, 'src');
  await b.drag(target, [target[0] + 60, target[1] + 30]);
  const moved = await b.eval(`
    const l = current(), src = { ...l.src }; undo(); const back = { ...current().src };
    setDesignSize('hd'); const hd = { ...current().src }; undo();
    const shown = el => !!el && !el.closest('[hidden]');
    syncInspector();
    return { moved: Math.round(src.x - 220) > 40 && Math.round(src.y - 220) > 15, lensAt: [l.x, l.y], back: [Math.round(back.x), Math.round(back.y)], hd: [Math.round(hd.x), Math.round(hd.y)],
      zoom: shown($('[data-prop="zoom"]')), fill: shown($('[data-prop="fill.enabled"]')), kinds: $$('[data-shape-kind]').filter(x => !x.hidden).map(x => x.textContent) };
  `);
  t.equal({ moved: moved.moved, lensAt: moved.lensAt }, { moved: true, lensAt: [900, 360] }, 'dragging the target moves what it magnifies, not the magnifier');
  t.equal(moved.back, [220, 220], 'undo puts the target back');
  t.equal(moved.hd, [330, 330], 'a new canvas size keeps the target on the same spot of the frame');
  t.equal({ zoom: moved.zoom, fill: moved.fill, kinds: moved.kinds }, { zoom: true, fill: false, kinds: ['Magnifier', 'Magnifier box'] }, 'the inspector shows Zoom, no fill, and offers a round or box magnifier');

  // Covers survive a reload and render in the preview without errors.
  const kept = await b.eval(`persist(); return state.design.layers.filter(l => isRedact(l)).map(l => l.shape);`);
  await b.goto(`${t.url}/index.html`);
  const back = await b.eval(`renderNow(); return state.design.layers.filter(l => isRedact(l)).map(l => l.shape);`);
  t.equal(back, kept, 'covers survive a reload');
}
