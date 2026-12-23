// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, key, screenPoint } from '../lib/page.mjs';

// Numbered steps and keycaps: shapes that carry a short label of their own.
export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} if ($('#elements').hidden) $('#toggle-elements').click();`);
  const TILE = `const tile = n => $$('#elements-grid .tile').find(x => $('span', x).textContent === n);
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));`;

  // Steps count up as they are added, and a duplicated step takes the next number.
  const steps = await b.eval(`${TILE}
    tile('Step').click(); tile('Step').click(); tile('Step').click();
    const labels = state.design.layers.filter(l => l.shape === 'step').map(l => l.label);
    ${key('d', 'ctrlKey: true')}
    const dup = current().label;
    state.design.layers.find(l => l.label === '2').label = 'A';
    tile('Step').click();
    const afterLetter = current().label;
    renderLayerList();
    return { labels, dup, afterLetter, names: $$('#layer-list .name').map(n => n.textContent).filter(n => n.startsWith('Step')) };
  `);
  t.equal(steps.labels, ['1', '2', '3'], 'three steps added from Elements are numbered 1, 2, 3');
  t.equal(steps.dup, '4', 'Ctrl+D on a step makes the next number');
  t.equal(steps.afterLetter, '5', 'a step relabeled with a letter is skipped when counting');
  t.equal(steps.names, ['Step 5', 'Step 4', 'Step 3', 'Step A', 'Step 1'], 'the layer list names steps by their label');

  // The label is drawn in its own color, centered, and shrinks to fit a long label.
  const drawn = await b.eval(`
    const count = l => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1);
      const d = x.getImageData(0, 0, 1280, 720).data; let n = 0, sx = 0, minX = 1280, maxX = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 255 && d[i + 3] === 255) { const p = i / 4 % 1280; n++; sx += p; minX = Math.min(minX, p); maxX = Math.max(maxX, p); }
      return { n, cx: n ? sx / n : 0, minX, maxX };
    };
    const step = makeLayer({ id: 's', type: 'shape', shape: 'step', x: 640, y: 360, w: 200, h: 200, label: '8', labelColor: '#0000ff', fill: { color: '#ffffff' }, stroke: { width: 0 } });
    const long = makeLayer({ ...step, id: 'long', label: '88888888' });
    const a = count(step), c = count(long);
    return { inked: a.n > 500, centered: Math.abs(a.cx - 640) < 4, fits: c.minX > 540 && c.maxX < 740, none: count({ ...step, id: 'none', label: '' }).n };
  `);
  t.equal(drawn, { inked: true, centered: true, fits: true, none: 0 }, 'a step draws its label centered in its color, a long label shrinks to fit, an empty one draws nothing');

  // The keycap has a darker bottom edge under a lighter top face.
  const keycap = await b.eval(`${TILE}
    tile('Keycap').click(); await frame();
    const l = current(), c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true });
    l.shadow.enabled = false; drawLayer(x, l, 1);
    const px = (a, y) => [...x.getImageData(Math.round(a), Math.round(y), 1, 1).data].slice(0, 3);
    const top = px(l.x - l.w / 2 + 20, l.y - l.h / 2 + 8), bottom = px(l.x - l.w / 2 + 20, l.y + l.h / 2 - 5);
    const shown = el => !!el && !el.closest('[hidden]');
    return { label: l.label, darker: bottom[0] < top[0] - 30, kinds: $$('[data-shape-kind]').filter(x => !x.hidden).map(x => x.textContent),
      labelField: shown($('[data-prop="label"]')), color: shown($('[data-prop="labelColor"]')), radius: shown($('[data-prop="radius"]')), title: $('#layer-title').textContent };
  `);
  t.equal(keycap, { label: 'Ctrl', darker: true, kinds: ['Step', 'Key'], labelField: true, color: true, radius: true, title: 'Key' },
    'a keycap reads Ctrl with a darker bottom edge; the inspector offers Step or Key, the label, its color and corner radius');

  // The label field and in-place editing both change the label; Enter finishes a label edit.
  const field = await b.eval(`${TILE}
    const input = $('[data-prop="label"]'); input.value = 'Shift'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
    await frame();
    return { label: current().label, name: $$('#layer-list .name').map(n => n.textContent).includes('Key Shift') };
  `);
  t.equal(field, { label: 'Shift', name: true }, 'the Label field renames the key and its layer');
  await b.eval(`const s = state.design.layers.find(l => l.shape === 'step' && l.label === '1'); s.x = 200; s.y = 200; select(s.id); commit(); renderNow();`);
  const p = await screenPoint(b, 'current()');
  await b.doubleClick(p[0], p[1]);
  const opened = await b.eval(`return { open: !inlineEdit.hidden, value: inlineEdit.value, rows: inlineEdit.rows };`);
  await b.send('Input.insertText', { text: '7' });
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  const edited = await b.eval(`await new Promise(r => setTimeout(r, 100)); return { label: current().label, closed: inlineEdit.hidden, undo: (undo(), current().label) };`);
  t.equal(opened, { open: true, value: '1', rows: 1 }, 'double-clicking a step opens a one-line editor with its label');
  t.equal(edited, { label: '7', closed: true, undo: '1' }, 'typing replaces the label, Enter finishes, and undo brings the old label back');

  // Callout: text on a bubble whose pointer reaches out from one side, in one piece.
  const callout = await b.eval(`${TILE}
    tile('Callout').click(); await frame();
    const l = current(); Object.assign(l, { x: 640, y: 300, rotation: 0 }); l.bg.color = '#00ff00';
    const pixelAt = (layer, a, y) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, layer, 1); return [...x.getImageData(Math.round(a), Math.round(y), 1, 1).data]; };
    const L = layoutOf(l), p = l.bg.padding, boxBottom = l.y + L.lines.at(-1).inkTop + L.lines[0].inkH + p, boxLeft = l.x + L.minX - p, boxW = L.maxX - L.minX + p * 2;
    const tipX = boxLeft + boxW * 0.25;   // pointer at 25% along the bottom
    const below = pixelAt(l, tipX, boxBottom + l.bg.tailSize * 0.4);
    const noTail = pixelAt({ ...l, id: 'c2', bg: { ...l.bg, tail: 'none' } }, tipX, boxBottom + l.bg.tailSize * 0.4);
    const right = pixelAt({ ...l, id: 'c3', bg: { ...l.bg, tail: 'right', tailPos: 50 } }, boxLeft + boxW + l.bg.tailSize * 0.3, l.y + L.lines[0].inkTop - p + (L.lines.at(-1).inkTop + L.lines[0].inkH - L.lines[0].inkTop + p * 2) * 0.5);
    // A see-through bubble: the pointer and the box are one shape, so where they meet is no darker than the box.
    const glass = { ...l, id: 'c4', bg: { ...l.bg, opacity: 0.5 } };
    const seam = pixelAt(glass, tipX, boxBottom - 1)[3], body = pixelAt(glass, tipX, boxBottom - 8)[3];
    const shown = el => !!el && !el.closest('[hidden]');
    const ui = { pointer: shown($('[data-prop="bg.tail"]')), pos: shown($('[data-prop="bg.tailPos"]')) };
    l.bg.mode = 'lines'; syncInspector();
    ui.lines = shown($('[data-prop="bg.tail"]'));
    l.bg.mode = 'box'; l.bg.tail = 'none'; syncInspector();
    ui.noneHidesPos = !shown($('[data-prop="bg.tailPos"]'));
    l.bg.tail = 'bottom';
    const size0 = l.bg.tailSize; scaleLayer(l, 2); const scaled = l.bg.tailSize / size0; scaleLayer(l, 0.5);
    return { type: l.type, tail: l.bg.tail, below: below.slice(0, 3), noTail: noTail[3], right: right.slice(0, 3), seam, body, ui, scaled };
  `);
  t.equal({ type: callout.type, tail: callout.tail }, { type: 'text', tail: 'bottom' }, 'Callout adds editable text on a bubble with a pointer at the bottom');
  t.equal({ below: callout.below, noTail: callout.noTail }, { below: [0, 255, 0], noTail: 0 }, 'the pointer paints below the bubble, and is gone with Pointer set to None');
  t.equal(callout.right, [0, 255, 0], 'a pointer on the right reaches out to the right');
  t.equal(callout.seam, callout.body, 'a see-through bubble does not darken where the pointer joins the box');
  t.equal(callout.ui, { pointer: true, pos: true, lines: false, noneHidesPos: true }, 'pointer controls show for a block background only, and its position hides with no pointer');
  t.equal(callout.scaled, 2, 'scaling the text scales the pointer with it');

  // The pointer is part of the callout: a click on it picks the layer, a click beside it does not.
  const tailHit = await b.eval(`
    const l = current(); l.bg.tail = 'bottom'; l.bg.tailPos = 25; renderNow();
    const tri = tailTriangle(l, layoutOf(l)), s = l.bg.tailSize;
    const tip = toWorld(l, { x: tri[1][0], y: tri[1][1] - 3 });
    const base = toWorld(l, { x: (tri[0][0] + tri[2][0]) / 2, y: tri[0][1] + s * 0.4 });
    const beside = toWorld(l, { x: tri[2][0] + s, y: tri[0][1] + s * 0.4 });
    const hits = { tip: hitTest(tip) === l, base: hitTest(base) === l, beside: hitTest(beside) === l };
    l.bg.tail = 'none'; hits.none = hitTest(base) === l; l.bg.tail = 'bottom';
    return hits;
  `);
  t.equal(tailHit, { tip: true, base: true, beside: false, none: false }, 'clicking the pointer selects the callout, while a spot next to it, or the same spot with no pointer, does not');

  // Steps and keys survive a reload and other sizes.
  const kept = await b.eval(`persist(); return state.design.layers.filter(isLabeled).map(l => l.label);`);
  await b.goto(`${t.url}/index.html`);
  const back = await b.eval(`return { labels: state.design.layers.filter(isLabeled).map(l => l.label), adapted: adaptDesign(state.design, 1080, 1920, 'shorts').layers.filter(isLabeled).length };`);
  t.equal(back, { labels: kept, adapted: kept.length }, 'steps and keys survive a reload and come along to other sizes');
}
