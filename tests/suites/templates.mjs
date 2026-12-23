// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, screenPoint } from '../lib/page.mjs';

// A stand-in for the person model: "the person" is the middle third of any image.
const FAKE = `
  window.looked = 0;
  segmenterPromise = Promise.resolve({ segment: src => {
    looked++; const w = src.width, h = src.height, data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = Math.round(w / 3); x < w * 2 / 3; x++) data[y * w + x] = 1;
    return { confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => data }], close() {} };
  } });
`;
const HELPERS = `
  window.byId = id => LAYOUTS.find(t => t.id === id);
  window.until = async test => { for (let i = 0; i < 100 && !await test(); i++) await new Promise(r => setTimeout(r, 25)); return !!await test(); };
  window.texts = () => state.design.layers.filter(isText).map(l => l.text);
  window.pixels = (k, opts = {}) => { const D = opts.design || state.design, c = document.createElement('canvas'); c.width = Math.round(D.width * k); c.height = Math.round(D.height * k); const x = c.getContext('2d'); drawDesign(x, k, opts); return x.getImageData(0, 0, c.width, c.height).data; };
  window.differ = (a, b) => { let n = 0, sum = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > 2) n++; sum += d; } return { n, mean: sum / a.length }; };
  window.requests = []; const realFetch = window.fetch.bind(window); window.fetch = (u, o) => { if (/^https?:/.test(String(u)) && !String(u).startsWith(location.origin)) requests.push(String(u)); return realFetch(u, o); };
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${HELPERS} await Promise.all(LAYOUTS.flatMap(l => l.layers).filter(l => l.role).map(l => document.fonts.load(fontString(makeLayer(l)), l.text)));`);

  // The panel: one tile per template, drawn, with a name and a kind, before there is any photo.
  const panel = await b.eval(`$('#toggle-templates').click(); $('#toggle-elements').click(); $('#toggle-templates').click(); await new Promise(r => setTimeout(r, 250));
    const tiles = $$('#templates-grid .tile'), looks = new Set(tiles.map(el => { const c = $('canvas', el); return [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data].reduce((a, v) => (a * 31 + v) >>> 0, 7); }));
    return { n: tiles.length, distinct: looks.size, open: [!$('#templates').hidden, $('#elements').hidden, $('#toggle-templates').getAttribute('aria-expanded')], named: tiles.every(el => el.title && $('small', el).textContent), ids: new Set(LAYOUTS.map(l => l.id)).size, layers: state.design.layers.length, undo: $('#undo').disabled };`);
  t.equal(panel, { n: 11, distinct: 11, open: [true, true, 'true'], named: true, ids: 11, layers: 0, undo: true }, 'the Templates panel shows eleven different layouts, and only looking changes nothing');
  t.equal(await b.eval(`const kinds = new Set(LAYOUTS.map(l => l.kind)); return ['Gaming', 'Technology', 'Tutorial', 'Product review', 'Comparison', 'Podcast', 'Reaction', 'Educational', 'Cinematic'].filter(k => !kinds.has(k)).concat(LAYOUTS.filter(l => l.layers.some(x => x.behind)).length);`), [3], 'every planned kind of video has one, and three put the title behind the subject');

  // Readable where it counts, on every canvas they can land on.
  const read = await b.eval(`const bad = []; for (const [size, s] of Object.entries(SIZES)) { if (!s.w) continue; state.design = { ...defaultDesign(), size, width: s.w, height: s.h };
      for (const l of LAYOUTS) { state.design = templateDesign(l, { ...defaultDesign(), size, width: s.w, height: s.h }); for (const w of readabilityWarnings()) if (!w.note) bad.push(size + ' ' + l.id + ' ' + w.kind + ' ' + w.text);
        for (const x of state.design.layers) { const b = inkBox(x); if ((x.role === 'sub' || x.role === 'tag') && (b.l < s.w * 0.02 || b.r > s.w * 0.985)) bad.push(size + ' ' + l.id + ' at the edge: ' + x.text); if (isText(x) && (b.l < -s.w * 0.01 || b.r > s.w * 1.01 || b.t < -s.h * 0.01 || b.b > s.h * 1.01)) bad.push(size + ' ' + l.id + ' off canvas: ' + x.text); } } }
    state.design = defaultDesign(); layoutCache.clear(); refreshAll(); return bad;`);
  t.equal(read, [], 'on every canvas size all text is readable at the smallest feed size, on the canvas, and clear of the duration badge');

  // The badge takes up much more of a small card, so measure it where the app draws it in the smallest list.
  const hidden = await b.eval(`const was = $('#feed-preview').open; $('#feed-preview').open = true; await applyTemplate(LAYOUTS[0]); await until(() => $$('#feed .feed-badge').length === 5);
    const card = $$('#feed .feed-thumb').find(el => Math.round(el.getBoundingClientRect().width) === 160), a = card.getBoundingClientRect(), q = $('.feed-badge', card).getBoundingClientRect();
    const left = (q.left - a.left) / a.width * 1280, top = (q.top - a.top) / a.height * 720, bad = [];
    for (const t of LAYOUTS) for (const l of templateDesign(t, defaultDesign()).layers) if (isText(l) || l.shape === 'step') { const b = inkBox(l); if (b.r > left + 13 && b.b > top + 11) bad.push(t.id + ': ' + (l.text || l.label)); }
    $('#feed-preview').open = was; undo(); return { found: left > 700 && left < 1200, bad };`);
  t.equal(hidden, { found: true, bad: [] }, 'no words sit under the duration badge even in the lists on a phone');

  // Applying one: photo, its placement, canvas and listing stay; layers and look are the template's; one undo step.
  await b.eval(`${LOAD_FRAME} state.design.layers[0].text = 'MINE'; Object.assign(state.design, { bgZoom: 1.4, bgX: 0.3, bgBlur: 9 }); state.design.publish.title = 'Listing'; commit(); window.before = JSON.stringify(state.design); window.frame = state.frameId; window.step = timeline.index;`);
  const applied = await b.eval(`$('[data-layout="final-boss"]').click(); await new Promise(r => setTimeout(r, 50)); const D = state.design;
    return { frame: state.frameId === frame && !!state.bgImage, placed: [D.bgZoom, D.bgX], look: [D.bgBlur, D.bgSat], listing: D.publish.title, size: [D.size, D.width, D.height], texts: texts(), n: D.layers.length, selected: current().role, steps: timeline.index - step, asked: requests.length };`);
  t.equal(applied, { frame: true, placed: [1.4, 0.3], look: [0, 130], listing: 'Listing', size: ['yt', 1280, 720], texts: ['I BEAT THE\n*FINAL BOSS*', '100%'], n: 3, selected: 'title', steps: 1, asked: 0 }, 'a template replaces the layers and the look in one step and keeps the photo, its place, the canvas and the listing');
  t.equal(await b.eval(`const after = JSON.stringify(state.design); undo(); const back = JSON.stringify(state.design) === before; redo(); return [back, JSON.stringify(state.design) === after];`), [true, true], 'one undo brings back exactly what was there, and redo the template');

  // Everything it adds is an ordinary layer.
  const [x, y] = await screenPoint(b, `state.design.layers.find(l => l.role === 'tag')`);
  await b.drag([x, y], [x - 60, y + 40]);
  t.equal(await b.eval(`const l = current(); return [l.role, Math.round((l.x - 1110) * state.view.s), Math.round((l.y - 160) * state.view.s)];`).then(r => r[0] === 'tag' && Math.abs(r[1] + 60) < 12 && Math.abs(r[2] - 40) < 12), true, 'a template layer can be dragged on the canvas');
  t.equal(await b.eval(`const kinds = {}; for (const l of LAYOUTS) { await applyTemplate(l); const ids = new Set(state.design.layers.map(q => q.id)); if (ids.size !== l.layers.length || state.design.layers.some(q => q.locked || q.hidden || isRedact(q))) kinds[l.id] = 'not plain'; for (const q of state.design.layers) { select(q.id); if ($('#layer-inspector').hidden) kinds[l.id] = 'not editable'; } } return kinds;`), {}, 'every layer of every template is unlocked, has its own id and opens in the inspector');

  // Your words move along by role; the template's own do not.
  const words = await b.eval(`await applyTemplate(byId('legend')); const title = () => state.design.layers.find(l => l.role === 'title'), sub = () => state.design.layers.find(l => l.role === 'sub');
    title().text = 'WOLF'; commit(); await applyTemplate(byId('widescreen')); const first = [title().text, sub().text]; await applyTemplate(byId('verdict')); await applyTemplate(byId('guest-spot')); const later = [title().text, sub().text];
    title().text = 'An unreasonably long title that goes on and on'; commit(); const fits = []; for (const l of LAYOUTS) { await applyTemplate(l); const L = layoutOf(title()), room = computeLayout(makeLayer(l.layers.find(q => q.role === 'title'))); if (title().text.startsWith('An unr') && L.selH <= room.selH * 1.03 && L.contentW <= title().w + 1) fits.push(l.id); }
    return { first, later, fits: fits.length };`);
  t.equal(words, { first: ['WOLF', 'A film about *waiting*'], later: ['WOLF', 'GUEST NAME'], fits: 11 }, 'words you typed carry over to the next template and shrink to fit its room; placeholder words do not');

  // Behind subject: asks first; once agreed, the person is found within the same undo step.
  const ask = await b.eval(`await newDesign(); $('#designs').close(); ${LOAD_FRAME} state.prefs.cutoutOk = false; ${FAKE} segmenterPromise = null; await applyTemplate(byId('legend')); return { toast: $('#toast').textContent, subject: state.design.subject, loading: segmenterPromise !== null, asked: requests.length, behind: current().behind, offer: !$('#behind-options').hidden };`);
  t.equal(ask, { toast: 'Legend: to put the title behind the person, choose Find the person under Behind subject.', subject: null, loading: false, asked: 0, behind: true, offer: true }, 'without the model agreed to, a behind-subject template downloads nothing and says what to do');
  const found = await b.eval(`undo(); const start = timeline.index, was = JSON.stringify(state.design); ${FAKE} state.prefs.cutoutOk = true; await applyTemplate(byId('legend'));
    const steps = timeline.index - start, subject = state.design.subject?.kind, D = state.design, withMask = pixels(0.25), front = pixels(0.25, { design: { ...D, subject: null } });
    const covered = differ(withMask, front).n > 500; undo(); const back = JSON.stringify(state.design) === was; redo(); return { steps, subject, covered, back, again: !!subjectMask(state.design, state.bgImage) };`);
  t.equal(found, { steps: 1, subject: 'person', covered: true, back: true, again: true }, 'once agreed to, the title goes behind the person by itself, and one undo still goes all the way back');
  t.equal(await b.eval(`looked = 0; await applyTemplate(byId('guest-spot')); return [looked, state.design.subject.kind, !!subjectMask(state.design, state.bgImage)];`), [0, 'person', true], 'a subject already found is used again, not looked for');

  // Template first, photo later; and a video frame is a photo like any other.
  t.equal(await b.eval(`await newDesign(); $('#designs').close(); await applyTemplate(byId('widescreen')); const none = [state.bgImage, looked = 0]; const c = document.createElement('canvas'); c.width = 640; c.height = 360; c.getContext('2d').fillRect(0, 0, 640, 360); await setBackgroundBlob(await new Promise(r => c.toBlob(r)), {});
    await until(() => state.design.subject); return [none, texts()[0], state.design.subject.kind, looked];`), [[null, 0], 'SILENCE', 'person', 1], 'a template picked before the photo keeps its layers, and the first photo gets its person found');
  t.equal(await b.eval(`const file = await buildDesignFile(); file.design.subject = null; await newDesign(); $('#designs').close(); looked = 0; await openDesignFile(new File([JSON.stringify(file)], 'a.json')); await new Promise(r => setTimeout(r, 200)); return [looked, state.design.subject, state.design.template, state.design.layers[0].role];`), [0, null, 'widescreen', 'title'], 'a design file opens as it was saved: nothing is looked for behind its back');

  // What the tile shows is what the click gives, and what the export writes.
  const same = await b.eval(`await newDesign(); $('#designs').close(); ${LOAD_FRAME} await findSubjectPerson(); const out = [];
    if ($('#templates').hidden) $('#toggle-templates').click();
    for (const l of LAYOUTS) { renderTemplates(); const cv = $('[data-layout="' + l.id + '"] canvas'), tile = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; await applyTemplate(l); const got = differ(tile, pixels(cv.width / 1280));
      const { blob } = await exportBlob(), bmp = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(bmp, 0, 0); const file = differ(q.getImageData(0, 0, c.width, c.height).data, pixels(1));
      if (got.mean > 0.5 || file.n || c.width !== 1280) out.push([l.id, got, file]); } return out;`, 90000);
  t.equal(same, [], 'each tile matches what its click puts on the canvas, and the exported PNG matches the canvas pixel for pixel');

  // Variants stay apart, and a reload brings the template back whole.
  const apart = await b.eval(`await applyTemplate(byId('verdict')); await addVariant(); await applyTemplate(byId('no-way')); const b2 = texts(); await switchVariant(0); const a = [texts(), state.design.template]; await switchVariant(1); return { a, b: [texts(), state.design.template], b2 };`);
  t.equal(apart, { a: [['WORTH\nTHE\n*HYPE?*', '9/10'], 'verdict'], b: [['WAIT,\n*WHAT?!*'], 'no-way'], b2: ['WAIT,\n*WHAT?!*'] }, 'a template applied to one variant leaves the other alone');
  await b.eval(`await applyTemplate(byId('legend')); current().text = 'KEPT'; commit(); persist(); await saveToLibraryNow(); await new Promise(r => setTimeout(r, 400));`);
  const saved = await b.eval(`return JSON.stringify(state.design);`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`${HELPERS} const same = JSON.stringify(state.design) === ${JSON.stringify(saved)}; await until(() => subjectMask(state.design, state.bgImage)); const mask = !!subjectMask(state.design, state.bgImage); await switchVariant(0); const other = state.design.template; await switchVariant(1); await applyTemplate(byId('widescreen')); return { same, mask, other, words: texts()[0], asked: requests.length };`),
    { same: true, mask: true, other: 'verdict', words: 'KEPT', asked: 0 }, 'after a reload the design, its subject, the other variant and your words are all still there');

  // Designs from before templates open unchanged.
  t.equal(await b.eval(`await openDesignFile(new File([JSON.stringify({ app: 'FastFrame', version: 2, design: { layers: [{ text: 'OLD', x: 100, y: 90 }] } })], 'old.json')); const l = state.design.layers[0]; return [l.text, l.x, l.role, state.design.template];`), ['OLD', 100, '', ''], 'a design saved before templates existed opens as before');
}
