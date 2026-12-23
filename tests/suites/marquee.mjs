// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint } from '../lib/page.mjs';

const SHIFT = 8;

// Dragging a box on an empty spot of the canvas selects the layers it touches.
export default async function (t) {
  const b = t.browser;
  // Four small layers in the corners of a box, plus the title at the bottom. The frame fills the
  // canvas exactly, so it cannot pan and a plain drag draws a box.
  await b.eval(`${LOAD_FRAME}
    const title = current(); title.x = 640; title.y = 640;
    const box = (x, y, over = {}) => adoptLayers([{ type: 'shape', shape: 'rect', x, y, w: 80, h: 60, ...over }], false)[0];
    box(300, 150); box(500, 150); box(300, 350); box(1000, 150);
    box(500, 350, { locked: true });
    select(null); renderNow();
  `);
  const pt = (x, y) => screenPoint(b, `({ x: ${x}, y: ${y} })`);
  const ids = `selectedLayers().map(l => [l.x, l.y].join()).sort()`;

  // A box around the three unlocked squares on the left picks them (not the locked one, not the far one).
  const from = await pt(220, 90), to = await pt(560, 420);
  await b.drag(from, to);
  const boxed = await b.eval(`return { picked: ${ids}, multi: !$('#multi-inspector').hidden, box: state.marquee, undoable: timeline.index };`);
  t.equal(boxed.picked, ['300,150', '300,350', '500,150'], 'dragging a box on an empty spot selects the unlocked layers it touches');
  t.equal({ multi: boxed.multi, box: boxed.box }, { multi: true, box: null }, 'the multi-select panel opens and the box goes away on release');

  // Shift+drag adds the far square to the selection; a plain click on an empty spot clears it.
  const far1 = await pt(950, 100), far2 = await pt(1060, 200);
  await b.drag(far1, far2, { modifiers: SHIFT });
  const added = await b.eval(`return ${ids};`);
  t.equal(added, ['1000,150', '300,150', '300,350', '500,150'], 'Shift+drag adds the layers in the box to the selection');
  const empty = await pt(800, 400);
  await b.drag(empty, [empty[0] + 1, empty[1]], { steps: 1 });
  t.equal(await b.eval(`return selectedLayers().length;`), 0, 'a click on an empty spot clears the selection');

  // The box shows on the overlay while dragging.
  const mid = await b.eval(`
    const r = overlay.getBoundingClientRect(), s = state.view.s;
    const at = (x, y) => [r.left + OVERLAY_PAD + x * s, r.top + OVERLAY_PAD + y * s];
    return { a: at(700, 450), b: at(900, 520) };
  `);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mid.a[0], y: mid.a[1] });
  await b.mouse('mousePressed', mid.a[0], mid.a[1]);
  await b.mouse('mouseMoved', mid.b[0], mid.b[1]);
  const during = await b.eval(`return state.marquee && [state.marquee.l, state.marquee.t, state.marquee.r, state.marquee.b].map(Math.round);`);
  await b.mouse('mouseReleased', mid.b[0], mid.b[1]);
  t.close(during, [700, 450, 900, 520], 1, 'the selection box follows the pointer while dragging');

  // On a zoomed frame a plain drag pans it; Shift+drag still draws a box.
  await b.eval(`state.design.bgZoom = 1.5; select(null); renderNow();`);
  const p1 = await pt(800, 400), p2 = await pt(860, 430);
  await b.drag(p1, p2);
  const panned = await b.eval(`return { x: state.design.bgX !== 0, picked: selectedLayers().length };`);
  const q1 = await pt(220, 90), q2 = await pt(400, 200);
  await b.drag(q1, q2, { modifiers: SHIFT });
  const shiftBox = await b.eval(`return ${ids};`);
  t.equal(panned, { x: true, picked: 0 }, 'on a zoomed frame a plain drag on an empty spot pans the frame');
  t.equal(shiftBox, ['300,150'], 'and Shift+drag draws a selection box instead');
}
