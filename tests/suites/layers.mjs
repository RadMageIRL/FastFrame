// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint, handlePoint } from '../lib/page.mjs';

// Paints one layer alone on a transparent canvas and counts the pixels it covers.
const PAINTED = `
  const painted = (l, size = 1280) => {
    const c = document.createElement('canvas'); c.width = size; c.height = Math.round(size * 9 / 16);
    const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, size / 1280);
    const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n;
  };
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);

  // Elements panel: five to a row; it takes turns with the text styles panel.
  const panel = await b.eval(`
    $('#toggle-gallery').click(); $('#toggle-elements').click(); await new Promise(r => setTimeout(r, 150));
    const tops = $$('#elements-grid .tile').map(t => Math.round(t.getBoundingClientRect().top));
    return { tiles: tops.length, rows: [...new Set(tops)].map(top => tops.filter(x => x === top).length), galleryHidden: $('#gallery').hidden, elementsOpen: !$('#elements').hidden };
  `);
  t.equal(panel, { tiles: 20, rows: [5, 5, 5, 5], galleryHidden: true, elementsOpen: true }, 'the Elements panel shows 20 elements in four rows of five and replaces the text styles panel');

  // Every element adds a shape layer that paints (covers paint what is under them, so they are checked in the covers suite).
  const added = await b.eval(`${PAINTED}
    const out = [];
    for (const tile of $$('#elements-grid .tile')) { tile.click(); const l = current(); out.push({ type: l.type, shape: l.shape || l.type, painted: isRedact(l) || isSpot(l) || painted(l) > 300 }); }
    return out;
  `);
  t.equal(added.map(a => a.shape), ['arrow', 'curved-arrow', 'ellipse', 'ellipse', 'rect', 'rect', 'rect', 'underline', 'line-arrow', 'brace', 'check', 'cross', 'burst', 'step', 'text', 'key', 'magnify', 'spotlight', 'blur', 'pixelate'], 'each element tile adds its shape (the callout is text on a bubble)');
  t.check(added.every(a => (a.type === 'shape' || a.shape === 'text') && a.painted), 'every added element is a layer that paints', added);

  // The inspector switches to the Shape section and hides the text-only ones.
  const inspector = await b.eval(`
    $$('#elements-grid .tile')[0].click();
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const shown = sel => !$(sel).closest('[data-kinds]').hidden;
    const line = () => ({ fillShown: !$('[data-prop="fill.enabled"]').closest('label').hidden, radiusShown: !$('[data-prop="radius"]').closest('label').hidden });
    const arrow = { title: $('#layer-title').textContent, shape: shown('#shape-kinds'), font: shown('#font-select'), effect: shown('#fx-grid'), shadow: shown('[data-prop="shadow.enabled"]'), ...line() };
    $('[data-shape-kind="line"]').click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const asLine = { shape: current().shape, thickness: current().stroke.width >= 2, ...line() };
    $('[data-shape-kind="rect"]').click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const asRect = line();
    undo(); undo();
    return { arrow, asLine, asRect, undone: current().shape };
  `);
  t.equal(inspector.arrow, { title: 'Arrow', shape: true, font: false, effect: false, shadow: true, fillShown: true, radiusShown: false },
    'an arrow shows the Shape and Shadow sections, not the text ones');
  t.equal(inspector.asLine, { shape: 'line', thickness: true, fillShown: false, radiusShown: false }, 'switching to Line gives it a visible thickness and hides the fill controls');
  t.equal(inspector.asRect, { fillShown: true, radiusShown: true }, 'a box shows fill and corner radius');
  t.equal(inspector.undone, 'arrow', 'shape changes are undoable');

  // Fill colors only show while the shape's fill is on (Circle it starts with none).
  const fillToggle = await b.eval(`
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    select(state.design.layers.find(l => l.shape === 'ellipse').id); await frame();
    const color = () => !$('#shape-kinds').closest('.section-body').querySelector('[data-prop="fill.color"]').closest('.two').hidden;
    const off = color();
    const box = $('#shape-kinds').closest('.section-body').querySelector('[data-prop="fill.enabled"]'); box.click(); await frame();
    const on = color(); undo(); await frame();
    return { off, on };
  `);
  t.equal(fillToggle, { off: false, on: true }, 'fill colors hide while a shape has no fill and appear when Fill is ticked');

  // Handles: top/bottom change height only, sides width only, corners scale everything.
  await b.eval(`const l = current(); l.x = 640; l.y = 360; l.rotation = 0; l.w = 320; l.h = 150; l.stroke.width = 6; renderNow();`);
  const s0 = await handlePoint(b, 's');
  await b.drag(s0, [s0[0], s0[1] + 40]);
  const afterS = await b.eval(`return { w: current().w, h: Math.round(current().h) };`);
  t.check(afterS.w === 320 && afterS.h > 150, 'dragging the bottom handle down makes the shape taller and keeps its width', afterS);
  const e0 = await handlePoint(b, 'e');
  await b.drag(e0, [e0[0] + 40, e0[1]]);
  const afterE = await b.eval(`return { w: Math.round(current().w), h: Math.round(current().h) };`);
  t.check(afterE.w > 320 && afterE.h === afterS.h, 'dragging the right handle out makes it wider and keeps its height', afterE);
  const before = await b.eval(`const l = current(); return { w: l.w, h: l.h, stroke: l.stroke.width };`);
  const se = await handlePoint(b, 'se');
  await b.drag(se, [se[0] + 50, se[1] + 30]);
  const scaled = await b.eval(`const l = current(); return { w: l.w, h: l.h, stroke: l.stroke.width };`);
  const f = scaled.w / before.w;
  t.check(f > 1.05 && Math.abs(scaled.h / before.h - f) < 0.001 && Math.abs(scaled.stroke / before.stroke - f) < 0.001, 'a corner drag scales width, height and outline together', { before, scaled });

  // Shadow presets size from the shape, not a font size it does not have.
  const shadow = await b.eval(`$('[data-prop="shadow.enabled"]').checked || ($('[data-prop="shadow.enabled"]').click()); $('[data-shadow="soft"]').click(); const s = current().shadow; return [s.blur, s.distance].every(Number.isFinite);`);
  t.equal(shadow, true, 'shadow presets on a shape give real numbers');

  // Text-only actions leave shapes alone.
  const guards = await b.eval(`
    const l = current(); const before = JSON.stringify(l);
    openInlineEdit(l); const edited = !inlineEdit.hidden;
    copyStyle(); const copyToast = $('#toast').textContent;
    fitToBox(l); autoContrast();
    return { edited, copyToast, unchanged: JSON.stringify(l) === before };
  `);
  t.equal(guards, { edited: false, copyToast: 'Styles copy between text layers.', unchanged: true }, 'inline editing, style copying, fit and readability skip shapes');

  // Layer list names shapes by kind; export and design files handle them.
  const misc = await b.eval(`
    const names = $$('#layer-list .name').map(n => n.textContent);
    const c = await renderForExport();
    return { hasArrowName: names.includes('Arrow'), exported: c.width === 1280, name: exportName('png') };
  `);
  t.equal(misc, { hasArrowName: true, exported: true, name: 'terminal-music-player-1280x720.png' }, 'shapes are named in the layer list and export cleanly');

  // ---------------------------------------------------------------- image layers
  // Test images made in the page: a red disc on transparency, a red|blue split, an opaque square.
  const MAKE = `
    const png = (w, hgt, paint) => new Promise(r => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; paint(c.getContext('2d')); c.toBlob(r, 'image/png'); });
    const disc = await png(200, 200, x => { x.fillStyle = '#ff0000'; x.beginPath(); x.arc(100, 100, 80, 0, Math.PI * 2); x.fill(); });
    const split = await png(200, 100, x => { x.fillStyle = '#ff0000'; x.fillRect(0, 0, 100, 100); x.fillStyle = '#0000ff'; x.fillRect(100, 0, 100, 100); });
    const square = await png(200, 200, x => { x.fillStyle = '#00ff00'; x.fillRect(0, 0, 200, 200); });
    const pixel = (l, px, py) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1); return [...x.getImageData(Math.round(px), Math.round(py), 1, 1).data]; };
  `;
  const img = await b.eval(`${MAKE} ${PAINTED}
    const l = await addImageLayer(new File([disc], 'logo.png', { type: 'image/png' }), 'logo.png');
    const kinds = handlesOf(l).map(hd => hd.kind);
    const bare = painted(l);
    l.stroke.width = 10; l.stroke.color = '#ffffff';
    const outlined = painted(l);
    const edge = pixel(l, l.x + l.w / 2 * 0.8 + 5, l.y);   // 5 px outside the disc's right edge
    const corner = pixel(l, l.x - l.w / 2 + 4, l.y - l.h / 2 + 4)[3];   // the image's transparent corner, far from the disc
    l.stroke.width = 0;
    return { type: l.type, name: l.name, square: l.w === l.h, kinds, bare: bare > 1000, outlineAdds: outlined > bare, edge: edge.slice(0, 3), corner };
  `);
  t.equal({ type: img.type, name: img.name, square: img.square }, { type: 'image', name: 'logo', square: true }, '+ Image adds an image layer named after the file, keeping its shape');
  t.equal(img.kinds, ['nw', 'ne', 'sw', 'se', 'w', 'e', 'n', 's', 'rot'], 'images scale from the corners (and crop from the sides), so they never stretch');
  t.equal({ bare: img.bare, outlineAdds: img.outlineAdds, edge: img.edge, corner: img.corner }, { bare: true, outlineAdds: true, edge: [255, 255, 255], corner: 0 }, "the outline follows a transparent image's own edge, like a sticker, and leaves its empty corners empty");

  const effects = await b.eval(`${MAKE}
    const flat = await addImageLayer(new File([split], 'split.png', { type: 'image/png' }));
    const leftBefore = pixel(flat, flat.x - flat.w / 4, flat.y).slice(0, 3);
    $('#flip-image').click();
    const leftAfter = pixel(flat, flat.x - flat.w / 4, flat.y).slice(0, 3);
    const sq = await addImageLayer(new File([square], 'square.png', { type: 'image/png' }));
    const cornerSharp = pixel(sq, sq.x - sq.w / 2 + 1, sq.y - sq.h / 2 + 1)[3];
    sq.radius = 60;
    const cornerRound = pixel(sq, sq.x - sq.w / 2 + 1, sq.y - sq.h / 2 + 1)[3];
    return { leftBefore, leftAfter, flipped: flat.flipX, cornerSharp, cornerRound };
  `);
  t.equal({ before: effects.leftBefore, after: effects.leftAfter, flipped: effects.flipped }, { before: [255, 0, 0], after: [0, 0, 255], flipped: true }, 'Flip mirrors the image');
  t.equal({ sharp: effects.cornerSharp, round: effects.cornerRound }, { sharp: 255, round: 0 }, 'corner radius rounds the image off');

  // Drop and paste: onto the canvas an image becomes a layer (a frame exists); onto the source panel it is the frame.
  const routing = await b.eval(`${MAKE}
    const count = () => state.design.layers.filter(l => l.type === 'image').length;
    const frameBefore = state.bgImage, n0 = count();
    const drop = (target, blob, name) => { const dt = new DataTransfer(); dt.items.add(new File([blob], name, { type: 'image/png' })); target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); };
    drop($('#overlay'), disc, 'dropped.png');
    for (let i = 0; i < 30 && count() === n0; i++) await new Promise(r => setTimeout(r, 50));
    const afterCanvasDrop = { layers: count() - n0, frameSame: state.bgImage === frameBefore };
    const dt = new DataTransfer(); dt.items.add(new File([disc], 'pasted.png', { type: 'image/png' }));
    document.body.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: dt }));   // Firefox empties the data of a made-up ClipboardEvent
    for (let i = 0; i < 30 && count() === n0 + 1; i++) await new Promise(r => setTimeout(r, 50));
    const afterPaste = count() - n0;
    drop($('#drop'), square, 'frame.png');
    for (let i = 0; i < 30 && state.bgImage === frameBefore; i++) await new Promise(r => setTimeout(r, 50));
    return { afterCanvasDrop, afterPaste, sourceDropSetsFrame: state.bgImage !== frameBefore && state.bgImage.width === 200, layersAfterSource: count() - n0 };
  `);
  t.equal(routing, { afterCanvasDrop: { layers: 1, frameSame: true }, afterPaste: 2, sourceDropSetsFrame: true, layersAfterSource: 2 },
    'an image dropped or pasted on the canvas becomes a layer; dropped on the source panel it becomes the frame');

  // Stored images come back after a reload; images nothing uses are cleared out; missing ones draw a placeholder.
  const stored = await b.eval(`await idb.set('asset:orphan', new Blob(['x'])); persist(); await new Promise(r => setTimeout(r, 300)); return state.design.layers.filter(l => l.type === 'image').map(l => l.asset);`);
  await b.goto(`${t.url}/index.html`);
  const reloaded = await b.eval(`${PAINTED}
    const imgs = state.design.layers.filter(l => l.type === 'image');
    return { ids: imgs.map(l => l.asset), loaded: imgs.every(l => assets.has(l.asset)), painted: imgs.every(l => painted(l) > 500), orphan: await idb.get('asset:orphan') };
  `);
  t.equal(reloaded.ids, stored, 'image layers survive a reload');
  t.equal({ loaded: reloaded.loaded, painted: reloaded.painted, orphan: reloaded.orphan }, { loaded: true, painted: true, orphan: undefined }, 'their images reload from storage and unused stored images are cleared');
  const file = await b.eval(`${PAINTED}
    const imageCount = state.design.layers.filter(l => l.type === 'image').length;
    const json = JSON.stringify(await buildDesignFile());
    const ids = Object.keys(JSON.parse(json).assets);
    assets.clear(); state.design.layers = [];
    await openDesignFile(new File([json], 'x.fastframe.json'));
    const imgs = state.design.layers.filter(l => l.type === 'image');
    const missing = baseImage({ asset: 'nope', x: 200, y: 200, w: 200, h: 120 });
    let placeholder; try { placeholder = painted(missing) > 100; } catch (e) { placeholder = e.message; }
    return { carried: ids.length >= 2, back: imgs.length === imageCount, loaded: imgs.every(l => assets.has(l.asset)), placeholder };
  `);
  t.equal(file, { carried: true, back: true, loaded: true, placeholder: true }, 'design files carry their images, and a missing image draws a placeholder instead of failing');

  const persisted = await b.eval(`persist(); return state.design.layers.filter(l => l.type === 'shape').map(l => l.shape);`);
  await b.goto(`${t.url}/index.html`);
  const restored = await b.eval(`return state.design.layers.filter(l => l.type === 'shape').map(l => l.shape);`);
  t.equal(restored, persisted, 'shapes survive a reload');
}
