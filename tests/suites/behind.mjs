// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint } from '../lib/page.mjs';

// Text behind the subject. A stand-in model says "the subject is the left half of the image" (or
// the right half, or nobody), so every pixel's expected value is known.
const FAKE = side => `
  window.modelRuns = 0;
  segmenterPromise = Promise.resolve({ segment: src => {
    window.modelRuns++;
    const w = src.width, h = src.height, data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = ${side === 'left' ? 'x < w / 2 ? 1 : 0' : side === 'right' ? 'x >= w / 2 ? 1 : 0' : '0'};
    return { confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }], close() {} };
  } });
`;
const FAKE_OBJECT = `
  objectSegmenterPromise = Promise.resolve({ segment: (src, roi, done) => {
    const w = src.width, h = src.height, data = new Float32Array(w * h), cx = roi.keypoint.x * w, cy = roi.keypoint.y * h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(x - cx) < w / 10 && Math.abs(y - cy) < h / 10) data[y * w + x] = 1;
    done({ confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }] });
  } });
`;
// Page helpers: pixels of a render, and a text layer whose background covers the whole canvas, so
// "is the text here" can be read off any pixel.
const HELPERS = `
  window.pixels = (over = {}, opts = {}, k = 1) => { const D = Object.assign(clone(state.design), over), c = document.createElement('canvas'); c.width = Math.round(D.width * k); c.height = Math.round(D.height * k); drawDesign(c.getContext('2d', { willReadFrequently: true }), k, { design: D, ...opts }); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return (x, y) => [...d.subarray((Math.round(y * k) * c.width + Math.round(x * k)) * 4).subarray(0, 4)]; };
  window.cover = over => makeLayer({ text: 'X', x: 640, y: 360, w: 1200, fontSize: 60, fontFamily: BIG, fill: { color: '#00ff00' }, bg: { enabled: true, mode: 'box', color: '#00ff00', opacity: 1, padding: 1400, radius: 0 }, ...over });
  window.settle = () => new Promise(r => setTimeout(r, 60));
  window.until = async f => { for (let i = 0; i < 100 && !f(); i++) await new Promise(r => setTimeout(r, 50)); return !!f(); };
  window.imageBlob = async (color, w = 800, h = 450) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); return new Promise(r => c.toBlob(r, 'image/png')); };
  window.green = p => p[0] < 40 && p[1] > 215 && p[2] < 40;
  window.found = () => !!subjectMask(state.design, state.bgImage);
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} ${HELPERS} ${FAKE('left')}
    const real = segmenterPromise; segmenterPromise = null; window.stand = real;
    state.design.layers = [cover()]; select(state.design.layers[0].id); commit();`);

  // Asking first: ticking the box loads nothing and leaves the text where it was.
  const asked = await b.eval(`$('#behind-toggle').click(); await settle();
    const l = current(), first = { behind: l.behind, loaded: segmenterPromise !== null, front: green(pixels()(200, 360)), options: !$('#behind-options').hidden, status: $('#behind-status').textContent.startsWith('Still in front') };
    $('#subject-person').click(); await settle();
    return { ...first, label: $('#subject-person').textContent, stillNothing: segmenterPromise === null && !state.prefs.cutoutOk };`);
  t.equal(asked, { behind: true, loaded: false, front: true, options: true, status: true, label: 'Download the 12 MB person model and go ahead', stillNothing: true },
    'ticking Behind subject and the first click on Find the person load nothing; the text stays in front and the button explains the download');

  const found = await b.eval(`segmenterPromise = stand; $('#subject-person').click(); await until(found);
    const p = pixels(), photo = pixels({ layers: [] });
    return { subject: { kind: state.design.subject.kind, keys: Object.keys(state.design.subject).sort() }, left: JSON.stringify(p(200, 360)) === JSON.stringify(photo(200, 360)), right: green(p(1080, 360)), layers: state.design.layers.length, label: $('#subject-person').textContent, status: $('#behind-status').textContent.startsWith('Behind the person') };`);
  t.equal(found, { subject: { kind: 'person', keys: ['asset', 'frame', 'kind'] }, left: true, right: true, layers: 1, label: 'Find the person', status: true },
    'with the subject found, the photo itself shows over the text on the subject and the text shows beside it, without any extra layer');

  // Each layer has its own switch; one subject serves them all without running the model again.
  const mixed = await b.eval(`const runs = modelRuns;
    const front = cover({ y: 100, text: 'F', bg: { enabled: true, mode: 'box', color: '#0000ff', opacity: 1, padding: 20, radius: 0 }, w: 1200, align: 'left', x: 640 });
    state.design.layers.push(front); select(front.id); renderNow();
    const L = layoutOf(front), at = [front.x + L.minX - 10, 100], blue = q => q[2] > 215 && q[0] < 40 && q[1] < 40;
    const inFront = blue(pixels()(...at));
    $('#behind-toggle').click(); await until(() => timeline.stack.at(-1).includes(front.id));
    const behind = !blue(pixels()(...at)) && !green(pixels()(...at)), first = state.design.layers[0].behind;
    $('#behind-toggle').click(); await settle();
    const back = blue(pixels()(...at)); const reran = modelRuns - runs;
    removeLayer(front.id);
    return { onSubject: at[0] < 600, inFront, behind, first, back, reran };`);
  t.equal(mixed, { onSubject: true, inFront: true, behind: true, first: true, back: true, reran: 0 }, 'a second text layer goes behind or in front on its own, sharing the subject without another model run');

  // A layer under the text shows through the gap, it is not wiped out with it.
  t.check(await b.eval(`const under = makeLayer({ type: 'shape', shape: 'rect', x: 200, y: 360, w: 200, h: 200, radius: 0, fill: { color: '#ff0000' } });
    const p = pixels({ layers: [under, state.design.layers[0]] })(200, 360); return p[0] > 240 && p[1] < 80;`), 'a layer below the text stays visible where the subject is cut out of it');

  // The mask follows the frame through everything that places or paints it.
  const looks = await b.eval(`
    const cases = {
      plain: {}, 'zoom and pan': { bgZoom: 1.7, bgX: 0.6, bgY: -0.4 }, tone: { bgBright: 130, bgContrast: 80, bgSat: 40 }, 'darken and vignette': { bgDim: 45, vignette: 70 }, blur: { bgBlur: 12 },
      'zoom with blur': { bgZoom: 1.4, bgX: -0.8, bgBlur: 8 }, 'fit inside a square': { width: 720, height: 720, fit: 'contain' }, 'vertical canvas': { width: 720, height: 1280 },
      window: { win: { ...state.design.win, enabled: true, chrome: 'mac', padding: 9 } },
    };
    const out = {};
    for (const [name, over] of Object.entries(cases)) {
      const D = { ...state.design, ...over }, r = backgroundRect(D), A = frameArea(D, state.bgImage), mid = r.x + r.w / 2, gap = 6 + (D.bgBlur || 0) * 4;
      const text = clone(state.design.layers[0]); Object.assign(text, { x: D.width / 2, y: D.height / 2 }); text.bg.padding = 2000;
      const p = pixels({ ...over, layers: [text] }), photo = pixels({ ...over, layers: [] }), bad = [];
      for (let x = 3; x < D.width; x += 7) for (let y = 3; y < D.height; y += 41) {
        const inFrame = x > Math.max(r.x, A.x) + gap && x < Math.min(r.x + r.w, A.x + A.w) - gap && y > Math.max(r.y, A.y) + gap && y < Math.min(r.y + r.h, A.y + A.h) - gap;
        // Rounded corners of the window are outside this check.
        const out = x < Math.max(r.x, A.x) - gap || x > Math.min(r.x + r.w, A.x + A.w) + gap || y < Math.max(r.y, A.y) - gap || y > Math.min(r.y + r.h, A.y + A.h) + gap;
        const corner = D.win.enabled && y > A.y + A.h - 30;
        const got = p(x, y), was = photo(x, y);
        if (inFrame && !corner && x < mid - gap && got.some((v, i) => Math.abs(v - was[i]) > 2)) bad.push(['subject', x, y]);
        else if (((inFrame && x > mid + gap) || out) && !green(got)) bad.push(['text', x, y]);
      }
      if (bad.length || mid < 10 || mid > D.width - 10) out[name] = { n: bad.length, first: bad[0], mid };
    }
    return out;`);
  t.equal(looks, {}, 'the subject stays lined up through zoom, pan, tone, darken, vignette, blur, fit, a vertical canvas and a screenshot window');

  // A blurred subject has a blurred edge: just beside the middle the text is neither fully there nor fully gone.
  t.equal(await b.eval(`const part = (x, D) => { const q = pixels(D)(x, 360), was = pixels({ ...D, layers: [] })(x, 360); return !green(q) && q.some((v, i) => Math.abs(v - was[i]) > 12); };
    return { sharp: [part(632, {}), part(648, {})], blurred: [part(632, { bgBlur: 16 }), part(648, { bgBlur: 16 })] };`), { sharp: [false, false], blurred: [true, true] }, 'blurring the frame softens the edge where the text goes behind');

  t.equal(await b.eval(`const lens = x => makeLayer({ type: 'shape', shape: 'magnify-box', x: 640, y: 360, w: 200, h: 200, zoom: 2, src: { x, y: 360 }, showSource: false, stroke: { width: 0 } });
    const at = x => green(pixels({ layers: [state.design.layers[0], lens(x)] })(640, 360)); return [at(200), at(1080)];`), [false, true], 'a magnifier shows the text behind the subject too');

  t.check(await b.eval(`Object.assign(state.design, { bgZoom: 1.3, bgDim: 20 }); renderNow();
    const k = state.view.k, main = $('#view') || $$('canvas').find(c => c !== overlay && Math.abs(c.width - Math.round(1280 * k)) <= 1), big = await renderForExport();
    const small = document.createElement('canvas'); small.width = main.width; small.height = main.height; small.getContext('2d').drawImage(big, 0, 0, main.width, main.height);
    const a = main.getContext('2d').getImageData(0, 0, main.width, main.height).data, c = small.getContext('2d').getImageData(0, 0, main.width, main.height).data;
    const rows = Math.floor(main.height / 2) * main.width * 4; let off = 0, n = 0;
    for (let x = 0; x < main.width; x++) { if (Math.abs(x - main.width / 2) < 4) continue; const g = d => { const q = [...d.subarray(rows + x * 4, rows + x * 4 + 3)]; return q[1] > 215 && q[0] < 40 && q[2] < 40; }; n++; if (g(a) !== g(c)) off++; }
    Object.assign(state.design, { bgZoom: 1, bgDim: 0 }); renderNow(); return n > 100 && off === 0;`), 'the preview and the export cut the text at the same place');

  t.equal(await b.eval(`const p = pixels({}, { transparent: true }); return [p(200, 360)[3], p(1080, 360)[3]];`), [0, 255], 'a text-only export leaves the subject\'s shape out of the text, so it fits back over the photo');

  // Interaction: the text is picked and dragged by its box, on the subject as well.
  await b.eval(`const l = state.design.layers[0]; Object.assign(l, { text: 'PICK ME', fontSize: 200, x: 500, y: 360, w: 900, autoWidth: false }); l.bg.enabled = false; select(null); renderNow(); await settle();`);
  const from = await screenPoint(b, `({ x: 300, y: 360 })`), to = await screenPoint(b, `({ x: 340, y: 470 })`);
  await b.drag(from, to);
  t.check(await b.eval(`const l = state.design.layers[0]; return state.selected === l.id && Math.abs(l.x - 540) < 14 && Math.abs(l.y - 470) < 14;`), 'text hidden by the subject is still selected and dragged with the mouse', await b.eval(`const l = state.design.layers[0]; return [state.selected, l.x, l.y];`));
  await b.doubleClick(...to);
  t.check(await b.eval(`const on = editing === state.design.layers[0].id; closeInlineEdit(); undo(); return on;`), 'and double-click edits it in place');

  // Undo, redo, duplicate, delete.
  const history = await b.eval(`const l = state.design.layers[0]; select(l.id); commit(); const at = timeline.index;
    $('#behind-toggle').click(); await until(() => timeline.index > at); const off = current().behind; undo(); const undone = current().behind; redo(); const redone = current().behind; undo();
    duplicateLayer(); const copy = current(), both = copy.id !== l.id && copy.behind; removeLayer(copy.id);
    return { off, undone, redone, both, left: state.design.layers.length, found: found() };`);
  t.equal(history, { off: false, undone: true, redone: false, both: true, left: 1, found: true }, 'the switch undoes and redoes, a duplicate keeps it, and deleting the duplicate leaves the subject alone');

  // A different frame: the old mask must not touch it. The person is looked for again, once agreed to.
  const swap = await b.eval(`${FAKE('right')}
    const l = state.design.layers[0], old = state.design.subject.asset; Object.assign(l, cover({ id: l.id, behind: true })); layoutCache.clear(); commit();
    await setBackgroundBlob(await imageBlob('#808080'), {});
    const during = green(pixels()(200, 360)) && green(pixels()(1080, 360));
    await until(found);
    const now = { left: green(pixels()(200, 360)), right: green(pixels()(1080, 360)), fresh: state.design.subject.asset !== old };
    undo(); const noMask = !found(); undo(); const back = { same: state.design.subject?.asset === old, found: found(), left: green(pixels()(200, 360)) };
    return { during, now, noMask, back };`);
  t.equal(swap, { during: true, now: { left: true, right: false, fresh: true }, noMask: true, back: { same: true, found: true, left: false } },
    'a new frame drops the old subject and finds the person again; undo brings back the old frame with its own subject');
  t.check(await b.eval(`const other = await createImageBitmap(await imageBlob('#404040', 1600, 900)); const p = pixels({}, { bgImage: other }); return green(p(200, 360)) && green(p(1080, 360));`), 'rendering the design on another frame (try on shots) never uses this frame\'s mask');
  t.equal(await b.eval(`$('#clear-frame').click(); const out = { subject: state.design.subject, status: $('#behind-status').textContent.startsWith('Load a photo'), front: green(pixels()(200, 360)) }; undo(); out.back = found(); return out;`),
    { subject: null, status: true, front: true, back: true }, 'removing the frame puts the text in front and says why; undo restores both');

  // The model answers for a frame that is no longer there.
  t.equal(await b.eval(`const fast = segmenterPromise; let go; segmenterPromise = new Promise(r => { go = r; });
    const before = state.design.subject.asset, run = findSubjectPerson(); await settle();
    const kind = state.design.subject; state.prefs.cutoutOk = false; await setBackgroundBlob(await imageBlob('#202020', 640, 360), {}); state.prefs.cutoutOk = true;
    go(await fast); await run; const late = state.design.subject; segmenterPromise = fast; undo(); return { late, back: state.design.subject.asset === before };`), { late: null, back: true }, 'an answer that arrives after the frame changed is thrown away');

  // No person, no model.
  t.equal(await b.eval(`${FAKE('none')} const was = state.design.subject.asset; await findSubjectPerson(); const none = [$('#toast').textContent, state.design.subject.asset === was];
    segmenterPromise = Promise.reject(new Error('offline')); segmenterPromise.catch(() => {}); await findSubjectPerson();
    return { none, fail: [$('#toast').textContent.startsWith('Could not run the person model'), $('#subject-person').disabled, found()] };`),
    { none: ['No person found in this image.', true], fail: [true, false, true] }, 'with nobody in the photo, or the model unavailable, it says so and keeps the subject it had');

  // Picking an object as the subject.
  await b.eval(`${FAKE_OBJECT} state.prefs.objectCutoutOk = true; select(state.design.layers[0].id); await settle(); $('#subject-object').click();`);
  t.check(await b.eval(`return state.pick?.target === 'subject';`), 'Click an object waits for a click on the photo');
  const [px, py] = await screenPoint(b, `({ x: 900, y: 300 })`);
  await b.mouse('mousePressed', px, py); await b.mouse('mouseReleased', px, py);
  t.equal(await b.eval(`await until(() => state.design.subject?.kind === 'object'); const p = pixels(); return { kind: state.design.subject.kind, object: green(p(900, 300)), beside: green(p(200, 360)), layers: state.design.layers.length, label: $('#subject-object').textContent, picked: state.selected === state.design.layers[0].id };`),
    { kind: 'object', object: false, beside: true, layers: 1, label: 'Click an object', picked: true }, 'the clicked object becomes the subject, adds no layer and leaves the text selected');

  // Finding the subject over and over keeps memory bounded and undo working.
  const many = await b.eval(`${FAKE('left')} for (let i = 0; i < 20; i++) await findSubjectPerson();
    const masks = maskIds.size, inAssets = [...maskIds].every(id => assets.has(id)); undo(); const ok = found(); redo(); return { bounded: masks <= 13, inAssets, ok, live: found() };`);
  t.equal(many, { bounded: true, inAssets: true, ok: true, live: true }, 'finding the subject twenty times keeps at most a dozen old masks for undo');

  // Files, reload, library, variants, sizes.
  const file = await b.eval(`const data = await buildDesignFile(), id = state.design.subject.asset, before = pixels();
    const probe = [[200, 360], [1080, 360], [600, 100], [660, 700]], want = JSON.stringify(probe.map(p => before(...p)));
    await newDesign(); const gone = state.design.subject === null && !assets.has(id);
    await openDesignFile(new File([JSON.stringify(data)], 'd.fastframe.json')); const p = pixels();
    return { inFile: id in data.assets, gone, found: found(), behind: state.design.layers[0].behind, same: JSON.stringify(probe.map(q => p(...q))) === want, steps: timeline.stack.length };`);
  t.equal(file, { inFile: true, gone: true, found: true, behind: true, same: true, steps: 1 }, 'a saved design file carries the subject and opens to the same picture');

  t.equal(await b.eval(`await openDesignFile(new File([JSON.stringify({ app: 'FastFrame', version: 2, design: { layers: [{ text: 'OLD', x: 640, y: 360, w: 600 }] }, frame: null, assets: {} })], 'old.fastframe.json'));
    const l = state.design.layers[0]; const out = { subject: state.design.subject, behind: l.behind, text: l.text }; await saveToLibraryNow(); const recs = await library.list(); await openDesignById(recs.find(r => r.design.subject).id); out.found = found(); return out;`),
    { subject: null, behind: false, text: 'OLD', found: true }, 'a design from before this feature opens as it was, and the library brings the subject back with its design');

  await b.eval(`persist(); await saveToLibraryNow(); await new Promise(r => setTimeout(r, 300));`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`${HELPERS} const p = pixels(); return { found: found(), left: green(p(200, 360)), right: green(p(1080, 360)) };`), { found: true, left: false, right: true }, 'the subject survives a reload');

  const variants = await b.eval(`${FAKE('right')} state.prefs.cutoutOk = false; await addVariant(); const copied = found(); await setBackgroundBlob(await imageBlob('#606060'), {}); state.prefs.cutoutOk = true; await findSubjectPerson();
    const B = [green(pixels()(200, 360)), green(pixels()(1080, 360))]; await switchVariant(0); const A = [green(pixels()(200, 360)), green(pixels()(1080, 360))];
    const shots = []; for (const item of (syncActiveVariant(), state.variants.list)) shots.push(!!subjectMask(item.design, item.bitmap)); state.design.subject = null; const other = !!subjectMask(state.variants.list[1].design, state.variants.list[1].bitmap);
    await switchVariant(1); return { copied, A, B, shots, other, still: found() };`);
  t.equal(variants, { copied: true, A: [false, true], B: [true, false], shots: [true, true], other: true, still: true }, 'each variant keeps its own subject for its own frame, and changing one leaves the other alone');

  t.equal(await b.eval(`const D = adaptDesign(state.design, 1080, 1920, 'shorts'), r = backgroundRect(D); D.layers = [cover({ x: 540, y: 960, behind: true })]; D.layers[0].bg.padding = 2500; const p = pixels(D); return { behind: adaptDesign(state.design, 1080, 1920, 'shorts').layers[0].behind, on: green(p(r.x + r.w / 2 + 60, 900)), off: green(p(r.x + r.w / 2 - 60, 900)) };`),
    { behind: true, on: false, off: true }, 'other sizes keep the text behind the subject');

  // A photo larger than the models can use is scaled down before they see it.
  t.equal(await b.eval(`let seen; const c = document.createElement('canvas'); c.width = 6000; c.height = 3000; c.getContext('2d').fillRect(0, 0, 9, 9); segmenterPromise = Promise.resolve({ segment: s => { seen = [s.width, s.height]; return { confidenceMasks: [{ width: 2, height: 1, getAsFloat32Array: () => new Float32Array(2) }], close() {} }; } }); await personMask(c); return seen;`), [2048, 1024], 'a very large photo is scaled down for the model');
}
