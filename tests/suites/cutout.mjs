// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint } from '../lib/page.mjs';

// A stand-in for the person segmenter: "the person" is the left half of any image (or nobody).
const FAKE = (who) => `
  segmenterPromise = Promise.resolve({ segment: src => {
    const w = src.width, h = src.height, data = new Float32Array(w * h);
    ${who === 'left' ? 'for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) data[y * w + x] = 1;' : ''}
    return { confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }], close() {} };
  } });
`;

// A stand-in for the object segmenter: "the object" is a square a fifth of the image across,
// centered on the clicked point. It remembers the point it was given.
const FAKE_OBJECT = `
  objectSegmenterPromise = Promise.resolve({ segment: (src, roi, done) => {
    window.lastPoint = roi.keypoint;
    const w = src.width, h = src.height, data = new Float32Array(w * h), cx = roi.keypoint.x * w, cy = roi.keypoint.y * h;
    for (let y = Math.round(cy - h / 10); y < Math.round(cy + h / 10); y++) for (let x = Math.round(cx - w / 10); x < Math.round(cx + w / 10); x++) if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = 1;
    done({ confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }] });
  } });
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} select(null);`);

  // First use asks before downloading anything.
  const consent = await b.eval(`
    const n0 = state.design.layers.length, button = $('#cutout-frame');
    button.click(); await new Promise(r => setTimeout(r, 100));
    return { label: button.textContent, loaded: segmenterPromise !== null, added: state.design.layers.length - n0 };
  `);
  t.equal(consent, { label: 'Download the 12 MB person model and go ahead', loaded: false, added: 0 }, 'the first cutout click only explains the download and asks again; nothing loads');

  // With the model standing in: the person becomes a layer exactly over the frame, on top.
  const cut = await b.eval(`${FAKE('left')}
    const n0 = state.design.layers.length, r = backgroundRect();
    $('#cutout-frame').click();
    for (let i = 0; i < 60 && state.design.layers.length === n0; i++) await new Promise(r => setTimeout(r, 50));
    const l = state.design.layers.at(-1);
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1);
    const alphaAt = (px, py) => x.getImageData(px, py, 1, 1).data[3];
    return { name: l.name, type: l.type, top: state.design.layers.indexOf(l) === state.design.layers.length - 1, overFrame: [l.x, l.y, l.w, l.h].map(Math.round).join() === [r.x + r.w / 2, r.y + r.h / 2, r.w, r.h].map(Math.round).join(), left: alphaAt(200, 360), right: alphaAt(1080, 360), consented: state.prefs.cutoutOk, label: $('#cutout-frame').textContent };
  `);
  t.equal({ name: cut.name, type: cut.type, top: cut.top, overFrame: cut.overFrame }, { name: 'Person cutout', type: 'image', top: true, overFrame: true }, 'Cut out the person adds the cutout as the top layer, exactly over the frame');
  t.equal({ left: cut.left, right: cut.right }, { left: 255, right: 0 }, 'the cutout keeps the person and drops the background');
  t.equal({ consented: cut.consented, label: cut.label }, { consented: true, label: 'Cut out the person' }, 'the second click goes ahead, remembers the answer and restores the label');

  const nobody = await b.eval(`${FAKE('none')}
    const n0 = state.design.layers.length; select(null); $('#cutout-frame').click();
    await new Promise(r => setTimeout(r, 400));
    return { added: state.design.layers.length - n0, toast: $('#toast').textContent };
  `);
  t.equal(nobody, { added: 0, toast: 'No person found in this image.' }, 'with nobody in the frame, nothing is added and it says so');

  // Remove background on an image layer swaps in the cutout; undo brings the original back.
  const image = await b.eval(`${FAKE('left')}
    const c = document.createElement('canvas'); c.width = 200; c.height = 100; const x = c.getContext('2d'); x.fillStyle = '#00ff00'; x.fillRect(0, 0, 200, 100);
    const l = await addImageLayer(await new Promise(r => c.toBlob(r, 'image/png')), 'photo.png');
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const original = l.asset;
    $('#cutout-image').click();
    for (let i = 0; i < 60 && l.asset === original; i++) await new Promise(r => setTimeout(r, 50));
    const cutAsset = l.asset, name = l.name, bmp = assets.get(cutAsset).bitmap;
    const probe = document.createElement('canvas'); probe.width = 200; probe.height = 100; const px = probe.getContext('2d', { willReadFrequently: true }); px.drawImage(bmp, 0, 0);
    const halves = [px.getImageData(40, 50, 1, 1).data[3], px.getImageData(160, 50, 1, 1).data[3]];
    undo();
    return { changed: cutAsset !== original, name, halves, undone: current().asset === original };
  `);
  t.equal(image, { changed: true, name: 'photo cutout', halves: [255, 0], undone: true }, 'Remove background replaces the image with its cutout, and undo restores the original');

  // Object cutout from the frame: ask first, then the next click on the canvas picks the object.
  const click = async (expr, viaPad = false) => {
    let [x, y] = await screenPoint(b, expr);
    if (viaPad) x -= 15;   // just left of the canvas, on the interaction layer that overhangs it by 28 px
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await b.mouse('mousePressed', x, y); await b.mouse('mouseReleased', x, y);
    await new Promise(r => setTimeout(r, 300));
  };
  const asked = await b.eval(`select(null); await new Promise(r => setTimeout(r, 50));
    const button = $('#cutout-object-frame'); button.click();
    return { label: button.textContent, picking: !!state.pick, loaded: objectSegmenterPromise !== null };
  `);
  t.equal(asked, { label: 'Download the 6 MB object model and pick', picking: false, loaded: false }, 'the first object cutout click explains the download and asks again; nothing loads');
  const picking = await b.eval(`${FAKE_OBJECT}
    const button = $('#cutout-object-frame'); button.click();
    const on = { label: button.textContent, active: button.classList.contains('active'), picking: !!state.pick, ok: state.prefs.objectCutoutOk };
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const off = { label: button.textContent, picking: !!state.pick };
    button.click();
    return { on, off };
  `);
  t.equal(picking.on, { label: 'Click the object (Esc cancels)', active: true, picking: true, ok: true }, 'the second click remembers the answer and waits for a click on the object');
  t.equal(picking.off, { label: 'Cut out an object', picking: false }, 'Esc calls off picking and puts the label back');
  const n0 = await b.eval(`return state.design.layers.length;`);
  await click(`({ x: 400, y: 300 })`);
  const obj = await b.eval(`
    for (let i = 0; i < 40 && !state.design.layers.some(l => l.name === 'Object cutout'); i++) await new Promise(r => setTimeout(r, 50));
    const l = state.design.layers.at(-1), r = backgroundRect(), s = r.w / state.bgImage.width;
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d', { willReadFrequently: true }); drawLayer(x, l, 1);
    return { name: l.name, point: [lastPoint.x, lastPoint.y].map(v => Math.round(v * 1000) / 1000), center: [Math.round(l.x), Math.round(l.y)], w: Math.round(l.w), expectW: Math.round((state.bgImage.width / 5 + 8) * s),
      middle: x.getImageData(400, 300, 1, 1).data[3], edge: x.getImageData(Math.round(l.x - l.w / 2 + 1), Math.round(l.y - l.h / 2 + 1), 1, 1).data[3], picking: !!state.pick };
  `);
  t.equal({ name: obj.name, picking: obj.picking }, { name: 'Object cutout', picking: false }, 'the pick ends with an Object cutout layer');
  t.close(obj.point, [0.313, 0.417], 0.0015, 'clicking the canvas runs the model on that spot of the frame and adds an Object cutout layer');
  t.check(Math.abs(obj.center[0] - 400) <= 2 && Math.abs(obj.center[1] - 300) <= 2 && Math.abs(obj.w - obj.expectW) <= 2, 'the cutout is cropped to the object and sits exactly over it', obj);
  t.equal({ middle: obj.middle, edge: obj.edge }, { middle: 255, edge: 0 }, 'the object is kept and the room around it is clear');
  t.equal(await b.eval(`return state.design.layers.length;`), n0 + 1, 'one layer was added');

  // Outside the frame: nothing happens but a hint.
  await b.eval(`$('#cutout-object-frame').click();`);
  await click(`({ x: 0, y: 300 })`, true);
  t.check(await b.eval(`return $('#toast').textContent.startsWith('That is outside the frame') && !state.pick;`), 'a click beside the frame says so and stops picking', await b.eval(`return { toast: $('#toast').textContent, pick: !!state.pick };`));

  // Keep an object on an image layer that is flipped and cropped: the point maps through both.
  const kept = await b.eval(`
    const c = document.createElement('canvas'); c.width = 200; c.height = 100; const x = c.getContext('2d'); x.fillStyle = '#00ff00'; x.fillRect(0, 0, 200, 100);
    const l = await addImageLayer(await new Promise(r => c.toBlob(r, 'image/png')), 'flat.png');
    Object.assign(l, { x: 900, y: 400, w: 400, h: 200, flipX: true }); applyCrop(l, { l: 0.25, t: 0, r: 0, b: 0 }); commit();
    select(l.id); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    window.keptLayer = l.id; window.before = { asset: l.asset, x: l.x, y: l.y };
    $('#cutout-object-image').click();
    return { picking: state.pick?.target === l.id, center: [l.x, l.y] };
  `);
  await click(`state.design.layers.find(l => l.id === keptLayer)`);
  const after = await b.eval(`
    for (let i = 0; i < 40 && current().asset === before.asset; i++) await new Promise(r => setTimeout(r, 50));
    const l = current(), point = [lastPoint.x, lastPoint.y].map(v => Math.round(v * 1000) / 1000);
    const out = { point, moved: Math.hypot(l.x - before.x, l.y - before.y) < 1, crop: Object.values(l.crop), name: l.name, w: Math.round(l.w) };
    undo(); out.undone = current().asset === before.asset;
    return out;
  `);
  t.equal(kept.picking, true, 'Keep an object waits for a click on that image');
  t.close(after.point, [0.375, 0.5], 0.0015, 'the click maps through the crop and the flip to the right spot of the image');
  // The 40 px object and its 4 px margins, at 2 canvas units per image pixel.
  t.equal({ moved: after.moved, crop: after.crop, name: after.name, w: after.w }, { moved: true, crop: [0, 0, 0, 0], name: 'flat object', w: (40 + 8) * 2 },
    'the image is replaced by just the object, uncropped, where it was on the canvas');
  t.equal(after.undone, true, 'undo brings the whole image back');
}
