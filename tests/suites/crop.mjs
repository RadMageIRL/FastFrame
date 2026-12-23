// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, handlePoint } from '../lib/page.mjs';

// A 200 x 100 image, red on the left half and blue on the right, as a 400 x 200 layer at (640, 360).
const SPLIT = `
  const cc = document.createElement('canvas'); cc.width = 200; cc.height = 100; const cx = cc.getContext('2d');
  cx.fillStyle = '#ff0000'; cx.fillRect(0, 0, 100, 100); cx.fillStyle = '#0000ff'; cx.fillRect(100, 0, 100, 100);
  const l = await addImageLayer(await new Promise(r => cc.toBlob(r, 'image/png')), 'split.png');
  Object.assign(l, { x: 640, y: 360, w: 400, h: 200, rotation: 0 }); commit();
`;
const PX = `
  const px = (l, a, y) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1); return [...x.getImageData(Math.round(a), Math.round(y), 1, 1).data]; };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const slide = (side, pct) => { const s = $('[data-prop="crop.' + side + '"]'); s.value = pct; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); };
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} ${SPLIT}`);

  // Cropping the left half off leaves only blue, in the same place and at the same scale.
  const left = await b.eval(`${PX}
    const l = current(), right0 = l.x + l.w / 2;
    slide('l', 50); await frame();
    return { crop: l.crop.l, w: l.w, h: l.h, right: l.x + l.w / 2, left: px(l, l.x - l.w / 2 + 3, l.y).slice(0, 3), shown: $('[data-out="crop.l"]').textContent, right0 };
  `);
  t.equal({ crop: left.crop, w: left.w, h: left.h, shown: left.shown }, { crop: 0.5, w: 200, h: 200, shown: '50%' }, 'Crop left 50% halves the layer width and keeps its height');
  t.equal(left.right, left.right0, 'the right edge stays where it was');
  t.equal(left.left, [0, 0, 255], 'only the blue half is left');

  // Left and right together can never cut more than 95%.
  const limit = await b.eval(`${PX}
    slide('r', 80); await frame();
    const l = current();
    return { r: Math.round(l.crop.r * 100), visible: Math.round((1 - l.crop.l - l.crop.r) * 100) };
  `);
  t.equal(limit, { r: 45, visible: 5 }, 'crop stops with 5% of the image left');

  // Reset crop brings the whole image back where it was; undo steps back through crops.
  const reset = await b.eval(`${PX}
    $('#reset-crop').click(); await frame();
    const l = current();
    const back = { crop: Object.values(l.crop), box: [l.x, l.y, l.w, l.h] };
    undo(); await frame();
    return { back, undone: Math.round(current().crop.r * 100) };
  `);
  t.equal(reset.back, { crop: [0, 0, 0, 0], box: [640, 360, 400, 200] }, 'Reset crop restores the whole image in its place');
  t.equal(reset.undone, 45, 'undo brings the crop back');

  // A side handle crops instead of stretching: drag the right edge in and only the red half is left.
  await b.eval(`$('#reset-crop').click(); renderNow();`);
  const e = await handlePoint(b, 'e');
  const s = await b.eval(`return state.view.s;`);
  await b.drag(e, [e[0] - 200 * s, e[1]]);
  const dragged = await b.eval(`${PX}
    const l = current();
    return { r: Math.round(l.crop.r * 100), box: [l.x, l.y, l.w, l.h].map(Math.round), right: px(l, l.x + l.w / 2 - 3, l.y).slice(0, 3), kinds: handlesOf(l).map(h => h.kind) };
  `);
  t.equal({ r: dragged.r, box: dragged.box, right: dragged.right }, { r: 50, box: [540, 360, 200, 200], right: [255, 0, 0] }, 'dragging the right handle in crops the right half off; the left edge and the scale stay');
  t.equal(dragged.kinds, ['nw', 'ne', 'sw', 'se', 'w', 'e', 'n', 's', 'rot'], 'images scale from the corners and crop from the sides');
  const n = await handlePoint(b, 'n');
  await b.drag(n, [n[0], n[1] + 50 * s]);
  const top = await b.eval(`const l = current(); return { t: Math.round(l.crop.t * 100), h: Math.round(l.h), w: Math.round(l.w) };`);
  t.close([top.t, top.h, top.w], [25, 150, 200], 1, 'the top handle crops from the top');

  // Flip mirrors the cropped picture: the cut side moves to the other side, the same color stays.
  const flip = await b.eval(`${PX}
    const l = current();
    const before = px(l, l.x, l.y).slice(0, 3), crop0 = { ...l.crop };
    $('#flip-image').click(); await frame();
    return { before, after: px(current(), current().x, current().y).slice(0, 3), swapped: current().crop.l === crop0.r && current().crop.r === crop0.l };
  `);
  t.equal(flip, { before: [255, 0, 0], after: [255, 0, 0], swapped: true }, 'Flip mirrors the cropped image and keeps the same part showing');

  // A crop survives a reload.
  const kept = await b.eval(`persist(); return current().crop;`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`return state.design.layers.find(l => l.type === 'image').crop;`), kept, 'a crop survives a reload');
}
