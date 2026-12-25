// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_CLIP, seek } from '../lib/page.mjs';

// Behind subject through the life of a design: where a picture goes when it arrives, what happens to the
// subject each time the frame is replaced, and what the status says meanwhile. A stand-in model calls
// every white pixel "the person", and each test photo has its white block in another quarter of its
// width, so a mask left over from an earlier frame shows as the wrong quarter.
const HELPERS = `
  window.wait = ms => new Promise(r => setTimeout(r, ms));
  window.until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(30)) if (f()) return true; return false; };
  window.photo = async (slot, name, w = 1600, h = 900) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = 'hsl(' + (slot + 1) * 70 + ',60%,30%)'; x.fillRect(0, 0, w, h); if (slot >= 0) { x.fillStyle = '#fff'; x.fillRect(slot * w / 4, 0, w / 4, h); } return new File([await new Promise(r => c.toBlob(r, 'image/png'))], name || 'photo' + slot + '.png', { type: 'image/png' }); };
  window.transfer = f => { const d = new DataTransfer(); d.items.add(f); return d; };
  window.dropOn = (el, f) => el.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer(f), bubbles: true, cancelable: true }));
  window.pasteFile = f => document.body.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: transfer(f) }));   // Firefox empties the data of a made-up ClipboardEvent
  window.put = (sel, f) => { $(sel).files = transfer(f).files; $(sel).dispatchEvent(new Event('change', { bubbles: true })); };
  window.modelRuns = 0; window.forceSlot = null;
  window.fake = () => { segmenterPromise = Promise.resolve({ segment: src => {
    modelRuns++;
    const w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data, data = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) data[i] = forceSlot !== null ? (Math.floor((i % w) * 4 / w) === forceSlot ? 1 : 0) : px[i * 4] > 240 && px[i * 4 + 1] > 240 && px[i * 4 + 2] > 240 ? 1 : 0;
    return { confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }], close() {} };
  } }); };
  // Which quarters of the frame the subject covers, read from the mask itself; null without a subject.
  window.maskSlot = () => { const m = subjectMask(state.design, state.bgImage); if (!m) return null; const c = document.createElement('canvas'); c.width = 4; c.height = 1; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0, 4, 1); const d = x.getImageData(0, 0, 4, 1).data; return [0, 1, 2, 3].filter(i => d[i * 4 + 3] > 128).join(''); };
  window.idle = () => until(() => !$('#subject-person').disabled && subjectNote()?.kind !== 'working');
  window.says = () => $('#behind-status').textContent;
  window.images = () => state.design.layers.filter(l => l.type === 'image').length;
  // Everything in the design but its subject: layers with their effects, and how the frame is placed and toned.
  window.rest = () => JSON.stringify({ ...state.design, subject: null });
  window.pixels = (over = {}) => { const D = Object.assign(clone(state.design), over), c = document.createElement('canvas'); c.width = D.width; c.height = D.height; drawDesign(c.getContext('2d', { willReadFrequently: true }), 1, { design: D }); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return (x, y) => [...d.subarray((Math.round(y) * c.width + Math.round(x)) * 4).subarray(0, 4)]; };
  window.alike = (a, b, by = 3) => a.every((v, i) => Math.abs(v - b[i]) <= by);
  // The middle of each quarter of the frame, on the canvas.
  window.quarters = () => { const r = backgroundRect(); return [0, 1, 2, 3].map(q => [r.x + (q + 0.5) / 4 * r.w, 360]); };
  // In the subject's quarter the frame shows untouched; in the other three the text and what belongs to it cover it.
  window.cut = () => { const s = maskSlot(), p = pixels(), bare = pixels({ layers: [] }); return s !== null && quarters().every((at, q) => alike(p(...at), bare(...at)) === (String(q) === s)); };
  // A text layer that covers the whole canvas, with every kind of dressing a subject has to be cut out of.
  window.dressed = () => makeLayer({ text: 'BEHIND', x: 640, y: 360, w: 1200, fontSize: 240, fontFamily: BIG, behind: true, fill: { color: '#00ff00' }, stroke: { width: 12, color: '#ff00ff' },
    shadow: { enabled: true, color: '#0000ff', opacity: 1, blur: 18, distance: 26, angle: 45 }, bg: { enabled: true, mode: 'box', color: '#00ff00', opacity: 1, padding: 1400, radius: 0 }, effect: { type: 'neon', color: '#ff8800', intensity: 60 } });
  // Replaces the frame by way of how() and says what became of the subject and of everything else.
  window.swap = async how => { const was = state.frameId, runs = modelRuns, before = rest(); await how(); await until(() => state.frameId !== was); await idle(); await wait(60);
    return { slot: maskSlot(), ran: modelRuns - runs, kept: rest() === before, own: !state.design.subject || state.design.subject.frame === frameKeys.get(state.bgImage), says: says().slice(0, 17) }; };
`;
const FOUND = 'Behind the person';

export default async function (t) {
  const b = t.browser;
  await b.eval(`${HELPERS} fake(); await document.fonts.ready;`);

  // Where a picture goes. Text first and then the photo is an ordinary order to work in.
  t.equal(await b.eval(`$('#add-heading').click(); await wait(80); const heading = state.design.layers[0].id; select(null);
    pasteFile(await photo(1, 'pasted.png')); await until(() => state.bgImage || state.design.layers.length > 1); await wait(150);
    return { frame: state.bgImage?.width, layers: state.design.layers.map(l => l.type), kept: state.design.layers[0].id === heading, toast: $('#toast').textContent.startsWith('Set as the frame, behind your layers') };`),
    { frame: 1600, layers: ['text'], kept: true, toast: true }, 'with text on the canvas and no frame yet, a pasted photo becomes the frame and not a layer');
  t.equal(await b.eval(`const was = state.bgImage; pasteFile(await photo(2, 'again.png')); await until(() => images()); await wait(100);
    return { same: state.bgImage === was, layers: state.design.layers.map(l => l.type), toast: $('#toast').textContent.startsWith('Added as an image layer') };`),
    { same: true, layers: ['text', 'image'], toast: true }, 'once there is a frame, a pasted picture is an image layer, as before');
  t.equal(await b.eval(`startBlankDesign(); await wait(50); await applyTemplate(LAYOUTS.find(x => x.id === 'guest-spot')); const n = state.design.layers.length, before = says();
    dropOn($('#overlay'), await photo(3, 'dropped.png')); await until(() => state.bgImage || images()); await wait(150);
    const out = { before, frame: !!state.bgImage, layers: state.design.layers.length === n, images: images(), behind: state.design.layers.find(l => l.role === 'title').behind, says: says().slice(0, 14) };
    select(null); $('#clear-frame').click(); await wait(50); pasteFile(await photo(0, 'after.png')); await until(() => state.bgImage || images()); await wait(150);
    return { ...out, afterRemove: { frame: !!state.bgImage, images: images() } };`),
    { before: 'Load a photo or capture a frame first; until then the text is in front.', frame: true, layers: true, images: 0, behind: true, says: 'Still in front', afterRemove: { frame: true, images: 0 } },
    'a photo dropped on a template, or pasted after Remove frame, becomes the frame too, and the title keeps its Behind subject switch');

  // A picture that is a layer is not the frame, and the status says which of the two is missing.
  t.equal(await b.eval(`startBlankDesign(); await wait(50); $('#add-heading').click(); await wait(80); const text = state.design.layers[0]; select(text.id); await wait(30); $('#behind-toggle').click(); await wait(80);
    const empty = { says: says(), options: !$('#behind-options').hidden, offer: !$('#behind-noframe').hidden };
    put('#add-image-file', await photo(2, 'logo.png', 800, 450)); await until(() => images()); put('#add-image-file', await photo(1, 'small.png', 200, 100)); await until(() => images() === 2); await wait(100); select(text.id); await wait(50);
    return { empty, layer: { says: says().slice(0, 44), front: says().endsWith('until then the text is in front.'), options: !$('#behind-options').hidden, offer: !$('#behind-noframe').hidden, names: $('#image-to-frame').title.includes('"logo"') } };`),
    { empty: { says: 'Load a photo or capture a frame first; until then the text is in front.', options: false, offer: false }, layer: { says: 'The picture on the canvas is an image layer,', front: true, options: false, offer: true, names: true } },
    'with no picture at all Behind subject asks for one; with pictures that are image layers it says so and offers to make the biggest one the frame');
  t.equal(await b.eval(`const text = state.design.layers.find(isText), pic = state.design.layers.find(l => l.type === 'image'), at = timeline.index;
    $('#image-to-frame').focus(); $('#image-to-frame').click(); await until(() => state.bgImage); await wait(150);
    const now = { frame: [state.bgImage.width, state.bgImage.height], layers: state.design.layers.map(l => l.type), selected: state.selected === text.id, behind: state.design.layers[0].behind, says: says().slice(0, 14), offer: !$('#behind-noframe').hidden, options: !$('#behind-options').hidden, steps: timeline.index - at, focus: document.activeElement.id };
    undo(); await wait(50); const back = { frame: !!state.bgImage, layers: state.design.layers.map(l => l.type), same: state.design.layers[1].id === pic.id, offer: !$('#behind-noframe').hidden };
    redo(); await wait(50); return { now, back, again: !!state.bgImage && state.design.layers.length === 2 };`),
    { now: { frame: [800, 450], layers: ['text', 'image'], selected: true, behind: true, says: 'Still in front', offer: false, options: true, steps: 1, focus: 'subject-person' }, back: { frame: false, layers: ['text', 'image', 'image'], same: true, offer: true }, again: true },
    'Use the image as the frame turns that layer into the frame in one step and leaves the other one alone, keeps the text selected and the keyboard in the section; undo puts the layer back');
  t.equal(await b.eval(`undo(); await wait(50); const pic = state.design.layers.find(l => l.type === 'image'); Object.assign(pic, { crop: { l: 0.25, t: 0, r: 0, b: 0 }, flipX: true }); commit(); select(state.design.layers.find(isText).id); await wait(50);
    $('#image-to-frame').click(); await until(() => state.bgImage); await wait(100);
    const c = document.createElement('canvas'); c.width = state.bgImage.width; c.height = state.bgImage.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(state.bgImage, 0, 0);
    const white = n => [...x.getImageData(n, 200, 1, 1).data.subarray(0, 3)].every(v => v > 240);
    return { size: [c.width, c.height], white: [white(100), white(300)] };`),
    { size: [600, 450], white: [true, false] }, 'a cropped and flipped image layer becomes the frame as it was seen');

  // What the status says while the model works, and what it came to.
  const words = await b.eval(`startBlankDesign(); await wait(50); state.prefs.cutoutOk = true; put('#source-file', await photo(-1, 'nobody.png')); await until(() => state.bgImage); await wait(100);
    select(state.design.layers[0].id); await wait(30);
    const real = segmenterPromise; let go; segmenterPromise = new Promise(r => { go = r; });
    $('#behind-toggle').click(); await wait(150);
    const working = { says: says(), busy: $('#subject-person').disabled };
    go(await real); await idle(); await wait(50); segmenterPromise = real;
    const nobody = says();
    segmenterPromise = Promise.reject(new Error('offline')); segmenterPromise.catch(() => {}); $('#subject-person').click(); await idle(); await wait(50);
    const failed = says(); fake();
    objectSegmenterPromise = Promise.resolve({ segment: (src, roi, done) => done({ confidenceMasks: [{ width: 4, height: 4, getAsFloat32Array: () => new Float32Array(16) }] }) }); state.prefs.objectCutoutOk = true;
    state.pick = { button: $('#subject-object'), target: 'subject', label: 'Click an object' }; await pickObjectAt({ x: 640, y: 360 }); await wait(50);
    return { working, nobody, failed: [failed.startsWith('Could not run the person model.'), failed.endsWith(' The text is still in front.')], nothing: says(), front: !state.design.subject && state.design.layers[0].behind };`);
  t.equal(words, { working: { says: 'Finding the person...', busy: true }, nobody: 'No person was found in this frame, so the text is still in front. Click an object instead, or try another frame.', failed: [true, true],
    nothing: 'Nothing was found where you clicked, so the text is still in front. Click nearer the middle of the object, or find the person.', front: true },
    'the status tells looking, nobody found, a model that could not run and an empty click apart, and stays up after the toast is gone');

  // One miss must not end it: the next frame is looked at again.
  t.equal(await b.eval(`const r = await swap(async () => put('#source-file', await photo(1))); return r;`), { slot: '1', ran: 1, kept: true, own: true, says: FOUND },
    'after a frame with nobody in it, the next frame is searched again by itself and the text goes behind the person');

  // An object has to be clicked again, and that is said for as long as it is so.
  const object = await b.eval(`objectSegmenterPromise = Promise.resolve({ segment: (src, roi, done) => { const w = src.width, h = src.height, data = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = Math.floor(w / 2); x < Math.floor(w * 3 / 4); x++) data[y * w + x] = 1; done({ confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }] }); } });
    state.pick = { button: $('#subject-object'), target: 'subject', label: 'Click an object' }; await pickObjectAt({ x: 800, y: 360 }); await until(() => state.design.subject?.kind === 'object'); await wait(50);
    const picked = { slot: maskSlot(), says: says().slice(0, 17) };
    const one = await swap(async () => put('#source-file', await photo(3))), first = says();
    const two = await swap(async () => put('#source-file', await photo(0)));
    const runs = modelRuns; $('#subject-person').click(); await until(() => maskSlot() !== null); await idle(); await wait(50);
    const asked = { slot: maskSlot(), ran: modelRuns - runs, says: says().slice(0, 17) };
    const three = await swap(async () => put('#source-file', await photo(2)));
    return { picked, one, first, two, asked, three };`);
  t.equal(object, { picked: { slot: '2', says: 'Behind the object' }, one: { slot: null, ran: 0, kept: true, own: true, says: 'This is a new fra' }, first: 'This is a new frame, and the object you clicked was in the last one. Click it again here, or find the person.',
    two: { slot: null, ran: 0, kept: true, own: true, says: 'This is a new fra' }, asked: { slot: '0', ran: 1, says: FOUND }, three: { slot: '2', ran: 1, kept: true, own: true, says: FOUND } },
    'a clicked object is asked for again in each new frame, without the person model running; once the person is asked for, later frames find the person again');
  t.equal(await b.eval(`state.prefs.cutoutOk = false; const r = await swap(async () => put('#source-file', await photo(1))), full = says(); state.prefs.cutoutOk = true; return { ...r, full };`),
    { slot: null, ran: 0, kept: true, own: true, says: 'This is a new fra', full: 'This is a new frame, and the subject was found in the last one. Find the person again, or click an object in the photo.' },
    'without the go-ahead for the model, a new frame says that its subject has to be found again');

  // News of a frame that is gone must not wipe out what is known about the one that is up.
  t.equal(await b.eval(`let done; objectSegmenterPromise = new Promise(r => { done = r; });
    state.pick = { button: $('#subject-object'), target: 'subject', label: 'Click an object' }; const pick = pickObjectAt({ x: 640, y: 360 }); await wait(60); const during = says();
    const r = await swap(async () => put('#source-file', await photo(-1, 'empty.png')));
    done({ segment: (src, roi, cb) => cb({ confidenceMasks: [{ width: 4, height: 4, getAsFloat32Array: () => new Float32Array(16) }] }) }); await pick; await wait(60);
    return { during, says: r.says, after: says().slice(0, 17) };`), { during: 'Finding the object...', says: 'No person was fou', after: 'No person was fou' },
    'an answer about a frame that has been replaced does not change what the status says about the new one');

  // Again and again in one design: every frame gets its own subject, and nothing else in the design moves.
  const round = await b.eval(`startBlankDesign(); await wait(50);
    const front = makeLayer({ text: 'FRONT', x: 640, y: 80, w: 500, fontSize: 60, effect: { type: 'echo', color: '#ff5fa2', distance: 8, angle: 45 } });
    state.design.layers = [dressed(), front]; Object.assign(state.design, { bgZoom: 1.1, bgX: 0.2, bgDim: 20, bgSat: 120, vignette: 30, bgType: 'gradient', bgColor: '#102030', bgColor2: '#405060' });
    select(state.design.layers[0].id); layoutCache.clear(); commit();
    const out = [await swap(async () => dropOn($('#overlay'), await photo(0)))], seen = [cut()];
    for (const [how, slot] of [['field', 1], ['panel', 2], ['field', 3], ['panel', 0], ['field', -1], ['panel', 2]]) {
      out.push(await swap(async () => how === 'field' ? put('#source-file', await photo(slot)) : dropOn($('#drop'), await photo(slot))));
      seen.push(cut());
    }
    return { out, seen, layers: state.design.layers.map(l => [l.type, l.behind, l.effect.type]), images: images() };`);
  t.equal(round.out.map(r => r.slot), ['0', '1', '2', '3', '0', null, '2'], 'replacing the frame seven times in one design gives each frame the subject found in it, never the one before');
  t.equal(round.out.map(r => r.ran), [1, 1, 1, 1, 1, 1, 1], 'each new frame is searched once');
  t.check(round.out.every(r => r.kept && r.own), 'the text layers, their effects and the frame settings are the same after every replacement, and the subject belongs to the frame that is up', round.out);
  t.equal(round.out.map(r => r.says), [FOUND, FOUND, FOUND, FOUND, FOUND, 'No person was fou', FOUND], 'the status follows each frame');
  t.equal(round.seen, [true, true, true, true, true, false, true], 'text with an outline, a shadow, a glow and a background is cut out whole where the subject is, and nowhere else');
  t.equal({ layers: round.layers, images: round.images }, { layers: [['text', true, 'neon'], ['text', false, 'echo']], images: 0 }, 'no layer is added or lost on the way');

  // The exported file is the same picture.
  t.equal(await b.eval(`$('#export-format').value = 'png'; const { blob } = await exportBlob(), bmp = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); const file = (px, py) => [...x.getImageData(Math.round(px), Math.round(py), 1, 1).data];
    const p = pixels(), bare = pixels({ layers: [] }), s = +maskSlot();
    return { size: [bmp.width, bmp.height], type: blob.type, same: quarters().every(at => alike(file(...at), p(...at), 1)), frame: alike(file(...quarters()[s]), bare(...quarters()[s]), 1), text: quarters().filter((at, q) => q !== s).every(at => !alike(file(...at), bare(...at))) };`),
    { size: [1280, 720], type: 'image/png', same: true, frame: true, text: true }, 'the exported PNG shows the frame where the subject is and the text everywhere else, as the preview does');

  // Undo goes back through the frames, each with the subject that was found in it.
  t.equal(await b.eval(`const at = []; for (let i = 0; i < 3; i++) { undo(); await wait(40); at.push(maskSlot()); } for (let i = 0; i < 3; i++) redo(); await wait(40); return { at, end: maskSlot(), says: says().slice(0, 17) };`),
    { at: [null, null, '0'], end: '2', says: FOUND }, 'undo walks back through the frames with their own subjects, and redo returns to the last one');

  // Photos and frames from a video, turn and turn about.
  const clip = b.supports.videoFiles && await b.eval(`return (await fetch('/__fixtures/clip.mp4', { method: 'HEAD' })).ok;`);
  if (clip) {
    const mixed = await b.eval(`${LOAD_CLIP} await until(() => video.readyState >= 2, 15000);
      const capture = async (time, slot) => { video.currentTime = time; await new Promise(r => video.addEventListener('seeked', r, { once: true })); forceSlot = slot; const r = await swap(async () => $('#capture').click()); forceSlot = null; return { ...r, size: state.bgImage.width, time: state.frameMeta.time }; };
      const out = [await capture(3, 3)];
      out.push(await swap(async () => put('#source-file', await photo(1))));
      out.push(await capture(7, 0));
      out.push(await capture(11, 2));
      out.push(await swap(async () => dropOn($('#drop'), await photo(3))));
      return { out, cut: cut(), layers: state.design.layers.map(l => [l.type, l.behind, l.effect.type]) };`, 90000);
    t.equal(mixed.out.map(r => r.slot), ['3', '1', '0', '2', '3'], 'switching between photos and frames captured from a video, each one gets its own subject');
    t.check(mixed.out.every(r => r.ran === 1 && r.kept && r.own && r.says === FOUND), 'each of them is searched once, and the design is otherwise untouched', mixed.out);
    t.equal([mixed.out[0].size, mixed.out[2].size, Math.round(mixed.out[2].time), Math.round(mixed.out[3].time)], [640, 640, 7, 11], 'the captured frames are the video\'s own, at the times they were taken');
    t.equal({ cut: mixed.cut, layers: mixed.layers }, { cut: true, layers: [['text', true, 'neon'], ['text', false, 'echo']] }, 'and the dressed text is still cut by the last subject');
  } else t.skip('switching between photos and captured video frames (no test clip, or this browser cannot be handed a video file)');

  // Two pictures at nearly the same time: the one asked for last is the frame, however long the first takes to read.
  t.equal(await b.eval(`const real = decodeImage, slow = await photo(1, 'slow.png'), quick = await photo(2, 'quick.png');
    decodeImage = async blob => { const img = await real(blob); if (blob === slow) await wait(500); return img; };
    put('#source-file', slow); await wait(30); put('#source-file', quick); await until(() => state.frameBlob === quick); await wait(900); await idle(); await wait(60);
    const late = { last: state.frameBlob === quick, slot: maskSlot(), says: says().slice(0, 17) };
    // A picture that cannot be read does not take the turn of the one before it.
    put('#source-file', slow); await wait(30); put('#source-file', new File(['not a picture'], 'broken.png', { type: 'image/png' })); await until(() => state.frameBlob === slow, 4000); await idle(); await wait(60);
    decodeImage = real;
    return { late, broken: { first: state.frameBlob === slow, slot: maskSlot() } };`),
    { late: { last: true, slot: '2', says: FOUND }, broken: { first: true, slot: '1' } }, 'of two pictures loaded one right after the other, the later one is the frame even when the earlier one takes longer to read; a broken file does not stop the one before it');

  // The model is still looking at one frame when the next arrives, and again.
  t.equal(await b.eval(`const real = await segmenterPromise; segmenterPromise = new Promise(r => setTimeout(() => r(real), 700));
    const runs = modelRuns, was = state.frameId; put('#source-file', await photo(3)); await until(() => state.frameId !== was); await wait(100); const then = state.frameId, during = says();
    put('#source-file', await photo(0)); await until(() => state.frameId !== then); await idle(); await wait(80); fake();
    return { during, slot: maskSlot(), ran: modelRuns - runs, says: says().slice(0, 17) };`),
    { during: 'Finding the person...', slot: '0', ran: 2, says: FOUND }, 'when the frame changes while the model is still looking at the last one, the late answer is dropped and the new frame is searched all the same');

  // Reopened: from a file, and after a reload.
  t.equal(await b.eval(`const data = JSON.stringify(await buildDesignFile()), before = rest(), runs = modelRuns; await newDesign(); await wait(100); const blank = maskSlot();
    await openDesignFile(new File([data], 'kept.fastframe.json')); await wait(200); select(state.design.layers[0].id); await wait(50);
    const opened = { slot: maskSlot(), ran: modelRuns - runs, says: says().slice(0, 17), cut: cut() };
    const next = await swap(async () => put('#source-file', await photo(1)));
    return { blank, opened, next, cut: cut() };`),
    { blank: null, opened: { slot: '0', ran: 0, says: FOUND, cut: true }, next: { slot: '1', ran: 1, kept: true, own: true, says: FOUND }, cut: true },
    'a design opened from its file comes with its subject, and a new picture loaded into it is searched like any other');
  await b.eval(`persist(); await saveToLibraryNow(); await wait(300);`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`${HELPERS} fake(); select(state.design.layers[0].id); await wait(60);
    const restored = { slot: maskSlot(), says: says().slice(0, 17), cut: cut() };
    const next = await swap(async () => put('#source-file', await photo(3)));
    const again = await swap(async () => dropOn($('#drop'), await photo(2)));
    return { restored, next, again, cut: cut(), layers: state.design.layers.map(l => [l.type, l.behind, l.effect.type]) };`),
    { restored: { slot: '1', says: FOUND, cut: true }, next: { slot: '3', ran: 1, kept: true, own: true, says: FOUND }, again: { slot: '2', ran: 1, kept: true, own: true, says: FOUND }, cut: true, layers: [['text', true, 'neon'], ['text', false, 'echo']] },
    'after a reload the design still has its subject, and new pictures loaded into it go on getting theirs');
}
