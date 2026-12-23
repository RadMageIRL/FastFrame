// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint, key } from '../lib/page.mjs';

const SHIFT = 8;

export default async function (t) {
  const b = t.browser;
  // Three layers spread out: the title plus a shape and a second text.
  await b.eval(`${LOAD_FRAME}
    const title = current(); title.x = 640; title.y = 590;
    adoptLayers([{ type: 'shape', shape: 'arrow', x: 250, y: 200, w: 200, h: 90 }], false);
    adoptLayers([{ text: 'SECOND', fontFamily: BIG, fontSize: 70, autoWidth: true, x: 1000, y: 180 }], false);
    select(null); renderNow();
  `);
  const click = async (expr, modifiers = 0) => {
    const [x, y] = await screenPoint(b, expr);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers });
    await new Promise(r => setTimeout(r, 120));
  };
  const layer = which => `state.design.layers.find(l => ${which})`;
  const TITLE = `l.text === 'TERMINAL MUSIC PLAYER'`, ARROW = `l.type === 'shape'`, SECOND = `l.text === 'SECOND'`;

  await click(layer(TITLE));
  await click(layer(ARROW), SHIFT);
  await click(layer(SECOND), SHIFT);
  const picked = await b.eval(`return { n: selectedLayers().length, panel: !$('#multi-inspector').hidden, layerPanel: !$('#layer-inspector').hidden, title: $('#multi-title').textContent, listed: $$('.layer-item.selected').length };`);
  t.equal(picked, { n: 3, panel: true, layerPanel: false, title: '3 layers', listed: 3 }, 'Shift-click builds a selection of three, shown in the multi panel and the layer list');

  // Drag one member: all three move by the same amount, as one undo step.
  const before = await b.eval(`return { pos: selectedLayers().map(l => [l.x, l.y]), index: timeline.index };`);
  const from = await screenPoint(b, layer(ARROW));
  await b.drag(from, [from[0] + 37, from[1] + 23], { steps: 8, modifiers: 1 });   // Alt: no snapping, so the offset is exact
  const moved = await b.eval(`return { pos: selectedLayers().map(l => [l.x, l.y]), index: timeline.index, n: selectedLayers().length };`);
  const deltas = moved.pos.map((p, i) => [Math.round(p[0] - before.pos[i][0]), Math.round(p[1] - before.pos[i][1])]);
  t.check(new Set(deltas.map(d => d.join())).size === 1 && deltas[0][0] > 30, 'dragging one selected layer moves all three by the same amount', deltas);
  t.equal({ n: moved.n, steps: moved.index - before.index }, { n: 3, steps: 1 }, 'the group move keeps the selection and is one undo step');
  const undone = await b.eval(`undo(); return selectedLayers().map(l => [l.x, l.y]);`);
  t.equal(undone, before.pos, 'one undo puts all three back');

  // Align and distribute.
  const aligned = await b.eval(`
    $('[data-malign="left"]').click();
    const lefts = selectedLayers().map(l => Math.round(aabb(l).l));
    $('[data-malign="top"]').click(); $('[data-malign="hcenter"]').click();
    $('[data-distribute="y"]').click();
    const ys = selectedLayers().map(l => l.y).sort((a, b) => a - b);
    return { lefts, gaps: [Math.round(ys[1] - ys[0]), Math.round(ys[2] - ys[1])] };
  `);
  t.equal(new Set(aligned.lefts).size, 1, 'Align left lines up the left edges of every selected layer');
  t.check(Math.abs(aligned.gaps[0] - aligned.gaps[1]) <= 1, 'Distribute down spaces the centers evenly', aligned.gaps);

  // One look for every text layer; the shape is left alone.
  const looks = await b.eval(`
    $('#multi-preset').value = 'builtin-bold-outline'; $('#multi-apply').click();
    return selectedLayers().map(l => l.type === 'shape' ? 'shape:' + l.fill.color : l.fontWeight + '/' + l.stroke.width);
  `);
  t.check(looks.filter(v => v.startsWith('shape:')).length === 1 && looks.filter(v => v.startsWith('900/')).length === 2, 'Apply look restyles both text layers and leaves the shape alone', looks);

  // Keyboard: arrows move all, Ctrl+D duplicates all, Delete removes all, Ctrl+A selects all.
  const keys = await b.eval(`
    const xs = () => selectedLayers().map(l => l.x);
    const x0 = xs(); ${key('ArrowRight', 'shiftKey: true')} const nudged = xs().map((x, i) => Math.round(x - x0[i]));
    const count0 = state.design.layers.length;
    ${key('d', 'ctrlKey: true')} const dup = { layers: state.design.layers.length - count0, selected: selectedLayers().length };
    ${key('Delete')} const del = state.design.layers.length - count0;
    ${key('a', 'ctrlKey: true')} const all = selectedLayers().length;
    ${key('Escape')} const none = selectedLayers().length;
    return { nudged, dup, del, all, none };
  `);
  t.equal(keys, { nudged: [10, 10, 10], dup: { layers: 3, selected: 3 }, del: 0, all: 3, none: 0 },
    'arrows nudge the whole selection, Ctrl+D duplicates it (and selects the copies), Delete removes it, Ctrl+A selects all, Esc clears');

  // A plain click on one member narrows the selection to it; the layer list adds with Shift too.
  await b.eval(`${key('a', 'ctrlKey: true')}`);
  await click(layer(SECOND));
  const narrowed = await b.eval(`return { n: selectedLayers().length, text: current().text };`);
  t.equal(narrowed, { n: 1, text: 'SECOND' }, 'a plain click on one member of the group selects just that layer');
  const fromList = await b.eval(`
    const row = [...$$('.layer-item')].find(li => li.querySelector('.name').textContent === 'Arrow');
    row.querySelector('.name').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    return selectedLayers().map(l => l.type === 'shape' ? 'Arrow' : l.text).sort();
  `);
  t.equal(fromList, ['Arrow', 'SECOND'], 'Shift-click in the layer list adds to the selection');

  // Copy and paste the whole selection.
  const pasted = await b.eval(`
    const n0 = state.design.layers.length;
    ${key('c', 'ctrlKey: true')}
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
    return { added: state.design.layers.length - n0, selected: selectedLayers().length };
  `);
  t.equal(pasted, { added: 2, selected: 2 }, 'copying a selection and pasting adds every layer in it');
}
