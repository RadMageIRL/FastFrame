// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint } from '../lib/page.mjs';

// Position and size fields, view zoom, moving a selection to the canvas, undo for the frame,
// opening a design file as a new design, step numbering on copies, and file names.
export default async function (t) {
  const b = t.browser;
  const frame = () => `await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));`;
  const type = (prop, value, final = true) => `{ const f = $('[data-prop="${prop}"]'); f.value = ${value}; f.dispatchEvent(new Event('input', { bubbles: true })); ${final ? "f.dispatchEvent(new Event('change', { bubbles: true }));" : ''} }`;
  await b.eval(LOAD_FRAME);

  // Typed position and width on the title (a hugging box: the width field shows the text's width and is off).
  const title = await b.eval(`
    ${frame()}
    const l = current();
    const hug = { shown: +$('[data-prop="w"]').value, off: $('[data-prop="w"]').disabled, hField: $('[data-prop="h"]').closest('[data-kinds]').hidden, selW: Math.round(layoutOf(l).selW) };
    ${type('x', 300)} ${type('y', 200)} ${frame()}
    return { hug, at: [l.x, l.y], index: timeline.index };
  `);
  t.equal({ shown: title.hug.shown, off: title.hug.off, hField: title.hug.hField }, { shown: title.hug.selW, off: true, hField: true }, 'for hugging text the Width field shows the text width and cannot be typed in, and there is no Height');
  t.equal(title.at, [300, 200], 'typing X and Y moves the layer there');
  const width = await b.eval(`
    const l = current(); l.autoWidth = false; l.w = 700; syncInspector();
    const on = !$('[data-prop="w"]').disabled;
    ${type('w', 500)} ${frame()}
    return { on, w: l.w, lines: layoutOf(l).lines.length, shown: +$('[data-prop="w"]').value };
  `);
  t.check(width.on && width.w === 500 && width.lines >= 2, 'with Hug text off, typing a width rewraps the text to it', width);

  // A shape stretches to typed sizes; an image keeps its shape.
  const sized = await b.eval(`
    adoptLayers([{ type: 'shape', shape: 'rect', x: 640, y: 360, w: 300, h: 100 }], false);
    ${type('w', 400)} ${type('h', 50)}
    const shape = [current().w, current().h];
    const c = document.createElement('canvas'); c.width = 200; c.height = 100; c.getContext('2d').fillRect(0, 0, 200, 100);
    const img = await addImageLayer(await new Promise(r => c.toBlob(r, 'image/png')), 'logo.png');
    Object.assign(img, { w: 400, h: 200 }); syncInspector();
    ${type('w', 200)}
    const byWidth = [current().w, current().h];
    ${type('h', 300)}
    const byHeight = [current().w, current().h];
    return { shape, byWidth, byHeight, fields: [+$('[data-prop="w"]').value, +$('[data-prop="h"]').value] };
  `);
  t.equal(sized.shape, [400, 50], 'a shape takes the typed width and height as they are');
  t.equal({ byWidth: sized.byWidth, byHeight: sized.byHeight, fields: sized.fields }, { byWidth: [200, 100], byHeight: [600, 300], fields: [600, 300] }, 'an image keeps its proportions: the other side follows and the fields show both');

  // Zoom: 100% is one canvas pixel per device pixel, 200% scrolls, and dragging still lands right.
  const zoom = v => b.eval(`$('#view-zoom').value = '${v}'; $('#view-zoom').dispatchEvent(new Event('change')); ${frame()} return { k: state.view.k, scrolls: wrapEl.scrollWidth > wrapEl.clientWidth + 1, zoomed: wrapEl.classList.contains('zoomed'), css: stageEl.style.width };`);
  const fit = await b.eval(`return state.view.k;`);
  const one = await zoom(1), two = await zoom(2);
  t.check(fit < 1 && Math.abs(one.k - 1) < 1e-9 && one.css === '1280px', 'Fit scales the canvas down to the space; 100% shows it pixel for pixel', { fit, one });
  t.check(Math.abs(two.k - 2) < 1e-9 && two.scrolls && two.zoomed && two.css === '2560px', 'at 200% the canvas is twice its size and the stage scrolls', two);
  await b.eval(`select(state.design.layers.find(l => l.type === 'shape').id); renderNow();`);
  const from = await screenPoint(b, `current()`);
  await b.drag(from, [from[0] + 100, from[1] + 60], { modifiers: 1 });
  const dragged = await b.eval(`return [Math.round(current().x), Math.round(current().y)];`);
  t.equal(dragged, [690, 390], 'a drag on the zoomed canvas moves the layer by the right distance');
  const back = await zoom('fit');
  t.check(Math.abs(back.k - fit) < 1e-9 && !back.zoomed && !back.scrolls, 'Fit brings the canvas back to the space it has', back);

  // Ctrl+wheel steps through the zoom ladder around the pointer; zooming back out lands on Fit.
  const wheel = await b.eval(`
    const r = stageEl.getBoundingClientRect(), at = { clientX: r.left + r.width * 0.25, clientY: r.top + r.height * 0.25 };
    const fire = (dy, ctrl = true) => wrapEl.dispatchEvent(new WheelEvent('wheel', { ...at, deltaY: dy, ctrlKey: ctrl, bubbles: true, cancelable: true }));
    const before = designPoint(at), fitK = state.view.k;
    fire(-100); ${frame()}
    const first = { zoom: state.zoom, menu: $('#view-zoom').value };
    const steps = [];
    while (state.zoom !== 2 && steps.length < 8) { fire(-100); ${frame()} steps.push(state.zoom); }
    const after = designPoint(at);
    const anchored = Math.abs(after.x - before.x) < 2;
    const down = [];
    while (state.zoom !== 'fit' && down.length < 10) { fire(100); ${frame()} down.push(state.zoom); }
    const plain = fire(-100, false);
    return { fitK, first, expected: ZOOM_STEPS.find(z => z > fitK + 1e-3), anchored, down, plain, zoom: state.zoom };
  `);
  t.equal({ zoom: wheel.first.zoom, menu: wheel.first.menu }, { zoom: wheel.expected, menu: String(wheel.expected) }, 'Ctrl+wheel up from Fit goes to the next step of the Zoom menu, and the menu shows it');
  t.check(wheel.anchored, 'the canvas point under the pointer stays under it while zooming in', wheel);
  t.check(wheel.zoom === 'fit' && wheel.down.every(z => z === 'fit' || z >= wheel.fitK - 1e-3) && wheel.plain, 'Ctrl+wheel down steps back to Fit without going below it, and a plain wheel is left to scroll', wheel);

  // The whole selection moves as one block to an edge or the middle of the canvas.
  const group = await b.eval(`
    const ids = state.design.layers.map(l => l.id);
    state.selected = ids[1]; state.multi = new Set([ids[2]]); refreshAll();
    const g0 = groupBox(selectedLayers()), gapBefore = selectedLayers()[1].x - selectedLayers()[0].x;
    $('[data-mcanvas="right"]').click(); $('[data-mcanvas="vmiddle"]').click();
    const g = groupBox(selectedLayers());
    return { right: Math.round(g.r), middle: Math.round((g.t + g.b) / 2), width: Math.round(g.r - g.l) === Math.round(g0.r - g0.l), gap: selectedLayers()[1].x - selectedLayers()[0].x === gapBefore };
  `);
  t.equal(group, { right: 1280, middle: 360, width: true, gap: true }, 'Right and Middle move the selected layers together without changing their spacing');

  // Copies of a numbered step count up however they are made: Ctrl+D on several, or paste.
  const steps = await b.eval(`
    state.design.layers = state.design.layers.filter(l => l.type !== 'shape' && l.type !== 'image');
    const [one] = adoptLayers([{ type: 'shape', shape: 'step', label: '1', w: 100, h: 100 }], false);
    const [two] = adoptLayers([{ type: 'shape', shape: 'step', label: '2', w: 100, h: 100 }], false);
    state.selected = one.id; state.multi = new Set([two.id]); refreshAll();
    duplicateSelected();
    const afterDup = state.design.layers.filter(l => l.shape === 'step').map(l => l.label);
    state.layerClipboard = clone([one]);
    document.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }));
    return { afterDup, afterPaste: state.design.layers.filter(l => l.shape === 'step').map(l => l.label) };
  `);
  t.equal(steps.afterDup, ['1', '3', '2', '4'], 'duplicating two steps together numbers the copies 3 and 4');
  t.equal(steps.afterPaste, ['1', '3', '2', '4', '5'], 'a pasted step takes the next number too');

  // Export and design files are named after the design when it has a name of its own.
  const names = await b.eval(`
    const a = exportName('png');
    state.designName = 'Launch day thumbnail';
    const named = { b: exportName('png'), base: fileBase() };
    state.designName = null;
    return { a, ...named };
  `);
  t.equal(names, { a: 'terminal-music-player-1280x720.png', b: 'launch-day-thumbnail-1280x720.png', base: 'launch-day-thumbnail' }, 'files take the design name when you gave it one, else the first text');

  // The frame is part of undo: capture another one, undo, redo, remove it, undo.
  const frames = await b.eval(`
    const red = await new Promise(r => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 320, 180); c.toBlob(r, 'image/png'); });
    const first = state.frameBlob, before = timeline.index;
    await setBackgroundBlob(red, { name: 'red.png' });
    const captured = { step: timeline.index - before, w: state.bgImage.width };
    undo();
    const undone = { same: state.frameBlob === first, w: state.bgImage.width };
    redo();
    const redone = state.bgImage.width;
    select(null);   // Remove frame lives in the canvas inspector
    $('#clear-frame').click();
    const removed = { frame: !!state.bgImage, step: timeline.index - before };
    undo();
    return { captured, undone, redone, removed, restored: state.bgImage?.width, info: $('#toast').textContent };
  `);
  t.equal(frames.captured, { step: 1, w: 320 }, 'capturing a frame is one undo step');
  t.equal(frames.undone, { same: true, w: 1600 }, 'undo brings the previous frame back');
  t.equal({ redone: frames.redone, removed: frames.removed, restored: frames.restored }, { redone: 320, removed: { frame: false, step: 2 }, restored: 320 }, 'redo returns the new frame, Remove frame is undoable too');

  // A .fastframe.json opens as a design of its own: the one that was open (renamed BETA by then)
  // keeps its slot in the library instead of being overwritten by the file.
  await b.eval(`state.design.layers.find(isText).text = 'ALPHA'; commit(); await saveToLibraryNow(); window.alphaFile = new File([JSON.stringify(await buildDesignFile())], 'alpha.fastframe.json', { type: 'application/json' });`);
  const opened = await b.eval(`
    const betaId = state.designId;
    state.design.layers.find(isText).text = 'BETA'; commit(); await saveToLibraryNow();
    await openDesignFile(alphaFile);
    await saveToLibraryNow();
    const recs = await library.list();
    return { newId: state.designId !== betaId, text: state.design.layers.find(isText).text, frame: state.bgImage?.width, undo: $('#undo').disabled, kept: recs.map(r => [r.name, r.id === betaId]).sort(), toast: $('#toast').textContent };
  `);
  t.equal({ newId: opened.newId, text: opened.text, frame: opened.frame, undo: opened.undo }, { newId: true, text: 'ALPHA', frame: 320, undo: true }, 'the file opens with its layers and frame as a new design with a fresh history');
  t.equal(opened.kept, [['ALPHA', false], ['BETA', true]], 'the design that was open stays in the library untouched');
  t.check(opened.toast.includes('as a new design'), 'the message says it opened as a new design', opened.toast);

  // Flip vertical mirrors an image top to bottom, crop included.
  const flipped = await b.eval(`
    const c = document.createElement('canvas'); c.width = 100; c.height = 200; const x = c.getContext('2d');
    x.fillStyle = '#ff0000'; x.fillRect(0, 0, 100, 100); x.fillStyle = '#0000ff'; x.fillRect(0, 100, 100, 100);
    const l = await addImageLayer(await new Promise(r => c.toBlob(r, 'image/png')), 'tall.png');
    Object.assign(l, { x: 640, y: 360, w: 200, h: 400, rotation: 0 });
    const px = (yy) => { const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const cx = cv.getContext('2d', { willReadFrequently: true }); drawLayer(cx, l, 1); return [...cx.getImageData(640, yy, 1, 1).data].slice(0, 3); };
    const before = px(200);
    ${type('crop.t', 25)}
    const cropped = { t: l.crop.t, h: l.h };
    $('#flip-image-v').click(); ${frame()}
    return { before, after: px(l.y - l.h / 2 + 5), cropped, crop: { t: l.crop.t, b: l.crop.b }, flipY: l.flipY, point: pickPoint(l.id, { x: 640, y: l.y - l.h / 2 + 1 }).y };
  `);
  t.equal({ before: flipped.before, after: flipped.after }, { before: [255, 0, 0], after: [0, 0, 255] }, 'Flip vertical puts the bottom of the image at the top');
  t.check(flipped.flipY && flipped.crop.t === 0 && flipped.crop.b === 0.25 && flipped.cropped.h === 300, 'the crop moves with the picture, so the same part stays showing', flipped);
  t.near(flipped.point, 1, 0.02, 'a click near the top of a flipped image maps to the bottom of its pixels');
}
