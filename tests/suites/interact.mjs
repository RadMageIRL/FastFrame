// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, key, screenPoint, handlePoint } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);
  const start = await b.eval(`const l = current(); return { text: l.text, x: l.x, autoWidth: l.autoWidth, index: timeline.index };`);
  t.equal(start.text, 'TERMINAL MUSIC PLAYER', 'the first frame gets a title layer');

  // Dragging near the vertical center snaps exactly onto it.
  const c0 = await screenPoint(b, 'current()');
  await b.drag(c0, [c0[0] + 3, c0[1] - 120]);
  const moved = await b.eval(`return { x: current().x, index: timeline.index };`);
  t.equal(moved.x, 640, 'a drag that ends 3 px off center snaps to x = 640');
  t.equal(moved.index, start.index + 1, 'the drag is one undo step');

  // Alt disables snapping.
  const c1 = await screenPoint(b, 'current()');
  await b.drag(c1, [c1[0] + 3, c1[1]], { steps: 6, modifiers: 1 });
  t.check(await b.eval(`return current().x !== 640;`), 'an Alt-drag of 3 px does not snap back to center');

  // Corner handles scale the text and keep the opposite corner still.
  const before = await b.eval(`const l = current(); const w = toWorld(l, handlesOf(l).find(h => h.kind === 'nw')); return { size: l.fontSize, nw: [w.x, w.y] };`);
  const se = await handlePoint(b, 'se');
  await b.drag(se, [se[0] + 60, se[1] + 20]);
  const after = await b.eval(`const l = current(); const w = toWorld(l, handlesOf(l).find(h => h.kind === 'nw')); return { size: l.fontSize, nw: [w.x, w.y] };`);
  t.check(after.size > before.size, 'dragging the SE corner outward makes the text bigger', [before.size, after.size]);
  // One pixel on the screen is about two on the canvas here, and Firefox has only whole ones for the pointer.
  t.near(after.nw[0], before.nw[0], 2.2, 'the NW corner stays put horizontally while scaling');
  t.near(after.nw[1], before.nw[1], 1, 'the NW corner stays put vertically while scaling');

  // Side handles rewrap: width changes, font size does not. The handle may sit past the
  // canvas edge after scaling; it must still be reachable.
  const wrapBefore = await b.eval(`return { size: current().fontSize, lines: layoutOf(current()).lines.length };`);
  const e = await handlePoint(b, 'e');
  await b.drag(e, [e[0] - 260, e[1]]);
  const wrapAfter = await b.eval(`const l = current(); return { size: l.fontSize, lines: layoutOf(l).lines.length, autoWidth: l.autoWidth };`);
  t.equal(wrapAfter.size, wrapBefore.size, 'a side drag leaves the font size alone');
  t.check(wrapAfter.lines > wrapBefore.lines, 'a side drag inward wraps the text onto more lines', [wrapBefore.lines, wrapAfter.lines]);
  t.equal(wrapAfter.autoWidth, false, 'a side drag turns a hugging box into a fixed width');

  // Rotation knob: dragging it to the right of the center gives +90 degrees (snapped).
  const knob = await handlePoint(b, 'rot');
  const center = await screenPoint(b, 'current()');
  await b.drag(knob, [center[0] + 200, center[1] + 1]);
  t.equal(await b.eval(`return current().rotation;`), 90, 'the rotation knob dragged due right sets 90 degrees');

  // Undo walks back through rotation and the side drag; redo steps forward again.
  const undo = await b.eval(`
    undo(); const r1 = current().rotation; undo(); const lines = layoutOf(current()).lines.length;
    redo(); redo(); return { r1, lines, r2: current().rotation };
  `);
  t.equal(undo.r1, 0, 'one undo removes the rotation');
  t.equal(undo.lines, wrapBefore.lines, 'a second undo removes the rewrap');
  t.equal(undo.r2, 90, 'two redos bring the rotation back');

  // Double-click edits in place; *asterisks* become accent runs.
  const c2 = await screenPoint(b, 'current()');
  await b.doubleClick(c2[0], c2[1]);
  t.check(await b.eval(`return !inlineEdit.hidden && document.activeElement === inlineEdit;`), 'a double-click opens the inline editor with focus');
  await b.send('Input.insertText', { text: 'FAST *FRAME*' });
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  const edited = await b.eval(`return { text: current().text, hidden: inlineEdit.hidden, accent: layoutOf(current()).items.filter(i => i.accent).map(i => i.text) };`);
  t.equal(edited.text, 'FAST *FRAME*', 'typed text replaces the layer text');
  t.equal(edited.hidden, true, 'Escape closes the inline editor');
  t.equal(edited.accent, ['FRAME'], 'the typed *FRAME* is an accent run');

  // Keyboard: nudge, duplicate, delete.
  const keys = await b.eval(`
    const x0 = current().x; ${key('ArrowRight')} ${key('ArrowRight', 'shiftKey: true')}
    const nudged = current().x - x0;
    ${key('d', 'ctrlKey: true')} const dup = state.design.layers.length;
    ${key('Delete')} return { nudged, dup, del: state.design.layers.length };
  `);
  t.equal(keys.nudged, 11, 'ArrowRight then Shift+ArrowRight nudges 1 + 10 px');
  t.equal(keys.dup, 2, 'Ctrl+D duplicates the layer');
  t.equal(keys.del, 1, 'Delete removes the selected layer');

  // Make it readable picks light text on this dark, busy frame.
  // Make it readable: the frame's top-left is dark, its bottom-right is a light orange.
  const readable = await b.eval(`
    const l = current(); l.rotation = 0; l.fontSize = 40; l.x = 220; l.y = 60; autoContrast(); const dark = l.fill.color;
    state.design.bgColor = '#f4f4f4'; state.bgImage = null; autoContrast(); const light = l.fill.color;
    return { dark, light };
  `);
  t.equal(readable.dark, '#ffffff', 'Make it readable picks white text over the dark corner of the frame');
  t.equal(readable.light, '#111111', 'Make it readable picks near-black text over a light backdrop');
}
