// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// The previews at YouTube's sizes and the five readability measurements: what they catch, what they
// leave alone, and that the badge the preview draws is the badge the warnings measure.
const HELPERS = `
  window.put = layers => { state.design.layers = layers.map(l => makeLayer({ fontFamily: BIG, fontWeight: 800, ...l })); layoutCache.clear(); };
  window.kinds = (...only) => readabilityWarnings().filter(w => !only.length || only.includes(w.kind)).map(w => w.kind + (w.note ? ' note' : ''));
  window.settle = () => new Promise(r => setTimeout(r, 350));
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${HELPERS} await Promise.all([800, 900].map(w => document.fonts.load(w + ' 40px ' + BIG))); $('#feed-preview').open = true;`);

  // The defect: the badge is one size on every card, so it hides far more of a small one. A zone that
  // fits the big cards (the right 15%, the bottom 13.5%) misses text that small cards cover.
  const old = await b.eval(`put([{ text: 'PLAYER', x: 960, y: 576, fontSize: 96, autoWidth: true }]); await settle();
    const l = state.design.layers[0], ink = inkBox(l), was = Math.min(ink.b, 720) - 720 * 0.865 > 720 * 0.015 && Math.min(ink.r, 1280) - 1280 * 0.85 > 1280 * 0.01;
    const w = readabilityWarnings().filter(x => x.kind === 'badge');
    return { was, found: w.map(x => x.text) };`);
  t.equal(old.was, false, 'the old fixed corner did not reach this word');
  t.check(old.found.length === 1 && /on small cards \(desktop up next sidebar and phone channel and playlist lists\)/.test(old.found[0]), 'the word is reported for exactly the cards that cover it', old.found);

  // What is measured is what is drawn: read the badge from the page, card by card.
  const same = await b.eval(`return $$('#feed .feed-thumb').map((el, i) => { const a = el.getBoundingClientRect(), q = $('.feed-badge', el).getBoundingClientRect(), m = badgeBox(CARDS[i], '12:34');
    return Math.max(Math.abs(q.left - a.left - m.l), Math.abs(q.top - a.top - m.t), Math.abs(q.right - a.left - m.r), Math.abs(q.bottom - a.top - m.b)); });`);
  t.check(same.length === 5 && same.every(d => d < 0.6), 'on every card the drawn badge and the measured one are the same box', same);
  t.equal(await b.eval(`return ['7:23', '11:46', '2:04:42'].map(d => Math.round(badgeBox(CARDS[0], d).w * 10) / 10);`), [31.6, 38.5, 48.3], 'the badge is as wide as the ones measured on YouTube for short, medium and long videos');
  t.equal(await b.eval(`put([{ text: 'AB', x: 870, y: 620, fontSize: 90, autoWidth: true }]); const short = shownDuration(); const a = kinds('badge'); const real = window.shownDuration; shownDuration = () => '12:34:56'; const c = kinds('badge'); shownDuration = real; return [short, a, c];`), ['12:34', ['badge note'], ['badge']], 'a longer duration has a wider badge, and the warning follows');

  // Pixels decide: paint one word white on black, and compare with what the badge covers on the card.
  const pixels = await b.eval(`const out = []; Object.assign(state.design, { bgType: 'solid', bgColor: '#000000' });
    const spots = [[1010, 590, 0], [1010, 500, 0], [1010, 540, 0], [1120, 640, -20], [1120, 470, 30], [900, 560, 45], [860, 650, 0], [1100, 560, 90], [960, 470, -35], [940, 600, 12]];
    for (const [x, y, rotation] of spots) { put([{ text: 'LILY', x, y, rotation, fontSize: 90, autoWidth: true }]); const said = new Set();
      const full = fullRender(state.design, null), l = state.design.layers[0], shape = inkShapes(l);
      for (const card of CARDS) { const v = cardView(state.design, card), q = badgeBox(card, '12:34'), B = { x: q.l / v.s, y: q.t / v.s, w: q.w / v.s, h: 20 / v.s };
        const d = full.getContext('2d').getImageData(Math.round(B.x), Math.round(B.y), Math.round(B.w), Math.round(B.h)).data; let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) lit++;
        const o = overlap(shape[0].pts.map(p => ({ x: v.x + p.x * v.s, y: v.y + p.y * v.s })), q); out.push({ x, y, rotation, w: card.w, lit: lit * v.s * v.s, says: o.w > 1.5 && o.h > 1.5 }); } }
    return { missed: out.filter(o => o.lit > 6 && !o.says), invented: out.filter(o => o.lit === 0 && o.says).length, covered: out.filter(o => o.lit > 6).length, n: out.length };`);
  t.equal(pixels.missed, [], 'no covered letters go unreported: ten positions and turns on five cards, checked against the pixels');
  t.check(pixels.covered >= 10 && pixels.invented <= 4, 'and hardly any are reported where the badge covers no letter at all', pixels);

  // Several lines, turned text and curves are judged by the words that are really there.
  t.equal(await b.eval(`const out = {}; const say = () => readabilityWarnings().filter(w => w.kind === 'badge' && !w.note).map(w => w.text.split(' on small')[0].split(' at every')[0]);
    put([{ text: 'A VERY LONG LINE UP HERE\\nOK', x: 700, y: 510, w: 1100, align: 'left', fontSize: 100 }]); out.shortLast = say();
    put([{ text: 'TOP\\nA LINE THAT ENDS LOW', x: 700, y: 510, w: 1100, align: 'right', fontSize: 100 }]); out.longLast = say();
    put([{ text: 'TURNED', x: 1120, y: 380, rotation: 90, fontSize: 130, autoWidth: true }]); out.turned = say();
    put([{ text: 'TURNED', x: 1060, y: 380, fontSize: 130, autoWidth: true }]); out.level = say();
    put([{ text: 'CURVED TEXT HERE', x: 900, y: 560, curve: -60, fontSize: 90, autoWidth: true }]); out.curved = say().length;
    put([{ text: 'HI', x: 640, y: 620, w: 1200, fontSize: 90 }]); out.wideBox = say(); return out;`), {
    shortLast: [], longLast: ['The duration badge covers part of "ENDS LOW" in "TOP A LINE THAT ENDS LOW"'], turned: ['The duration badge covers part of "TURNED"'], level: [], curved: 1, wideBox: [] },
  'line by line: a long line above the badge is fine, a line that ends under it is named, a turned or curved word is followed, and an empty box width counts for nothing');

  // Shapes and pictures count when a real part of them is covered; bars, spotlights and hidden layers do not.
  t.equal(await b.eval(`const one = l => { put([l]); return kinds('badge'); }; return [one({ type: 'shape', shape: 'step', label: '3', x: 1200, y: 640, w: 120, h: 120 }), one({ type: 'shape', shape: 'rect', x: 640, y: 660, w: 1300, h: 140 }), one({ type: 'shape', shape: 'rect', x: 640, y: 420, w: 1200, h: 500 }), one({ type: 'shape', shape: 'spotlight', x: 1200, y: 640, w: 120, h: 120 }), one({ text: 'GONE', x: 1150, y: 650, fontSize: 90, hidden: true }), one({ text: 'GONE', x: 1150, y: 650, fontSize: 90, opacity: 0 })];`),
    [['badge'], [], [], [], [], []], 'a mark under the badge is flagged; a bar off the canvas, a big panel, a spotlight and hidden layers are not');

  // Past the edge, and past what the Shorts shelf leaves of a cover.
  t.equal(await b.eval(`const say = l => { put([l]); return readabilityWarnings().filter(w => ['edge', 'crop'].includes(w.kind)).map(w => w.kind + ' ' + (w.text.match(/\\((.+?)\\)|at the (.+?) in/) || []).slice(1).filter(Boolean)); };
    const out = [say({ text: 'WIDE TITLE THAT RUNS', x: 640, y: 300, fontSize: 300, autoWidth: true }), say({ text: 'FITS', x: 640, y: 300, fontSize: 300, autoWidth: true }), say({ text: 'TOP', x: 640, y: 20, fontSize: 120, autoWidth: true }), say({ text: 'SIDE', x: 1200, y: 300, rotation: 90, fontSize: 120, autoWidth: true })];
    setDesignSize('shorts'); out.push(say({ text: 'HIGH', x: 540, y: 120, fontSize: 160, autoWidth: true }), say({ text: 'MIDDLE', x: 540, y: 900, fontSize: 160, autoWidth: true })); setDesignSize('square'); out.push(say({ text: 'HIGH', x: 540, y: 100, fontSize: 100, autoWidth: true })); setDesignSize('yt'); return out;`),
    [['edge left, right'], [], ['edge top'], [], ['crop top'], [], []], 'letters off the canvas are flagged with the side, and on a Short the ones the shelf cuts off');

  // Contrast: brightness of the letters against what is really around them.
  const contrast = await b.eval(`const at = (l, bg) => { Object.assign(state.design, { bgType: 'solid', bgColor: bg }); put([{ text: 'READ ME', x: 640, y: 300, fontSize: 150, autoWidth: true, shadow: { enabled: false }, ...l }]); return kinds('contrast').length; };
    const out = { white: at({ fill: { color: '#ffffff' } }, '#101010'), gray: at({ fill: { color: '#777777' } }, '#8a8a8a'), hue: at({ fill: { color: '#e02020' } }, '#107a10'), outlined: at({ fill: { color: '#ffffff' }, stroke: { width: 12, color: '#000000' } }, '#ffffff'), bare: at({ fill: { color: '#ffffff' } }, '#ffffff'), box: at({ fill: { color: '#ffffff' }, bg: { enabled: true, color: '#000000', opacity: 1, padding: 20 } }, '#ffffff'), faint: at({ fill: { color: '#ffffff' }, opacity: 0.15 }, '#101010'), hollow: at({ fill: { color: '#777777' }, effect: { type: 'hollow' } }, '#8a8a8a') };
    // Half of a photo is bright: white letters across it are only partly readable.
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); x.fillStyle = '#111111'; x.fillRect(0, 0, 640, 720); x.fillStyle = '#f4f4f4'; x.fillRect(640, 0, 640, 720);
    await setBackgroundBlob(await new Promise(r => c.toBlob(r)), {}); put([{ text: 'READ THIS LINE', x: 640, y: 300, fontSize: 150, autoWidth: true, fill: { color: '#ffffff' }, shadow: { enabled: false } }]);
    out.half = readabilityWarnings().filter(w => w.kind === 'contrast').map(w => +w.text.match(/about (\\d+)%/)?.[1]); $('#auto-contrast') && select(state.design.layers[0].id); autoContrast(); out.fixed = kinds('contrast').length; return out;`);
  t.equal({ ...contrast, half: null }, { white: 0, gray: 1, hue: 1, outlined: 0, bare: 1, box: 0, faint: 1, hollow: 0, half: null, fixed: 0 }, 'letters close in brightness to their surroundings are flagged; an outline or a box that sets them off is not, and Make it readable clears it');
  t.check(contrast.half.length === 1 && contrast.half[0] >= 40 && contrast.half[0] <= 60, 'over a half bright photo about half of the letters are reported', contrast.half);

  // Advice only: nothing about it reaches the design, its history or a file.
  await b.eval(`${LOAD_FRAME}`);
  const quiet = await b.eval(`const px = async () => { const { blob } = await exportBlob(); const m = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const x = c.getContext('2d'); x.drawImage(m, 0, 0); return [...x.getImageData(0, 0, c.width, c.height).data].reduce((a, v) => (a * 31 + v) >>> 0, 7); };
    state.design.layers[0].y = 640; commit(); const before = JSON.stringify(state.design), step = timeline.index; $('#feed-preview').open = false; $('#show-safe').checked = false; $('#show-safe').dispatchEvent(new Event('change')); const plain = await px();
    $('#feed-preview').open = true; $('#show-safe').checked = true; $('#show-safe').dispatchEvent(new Event('change')); renderFeed(); renderReadability(); await settle(); const shown = await px();
    const pink = (() => { const d = overlayCtx.getImageData(0, 0, overlay.width, overlay.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > 200 && d[i + 1] < 140 && d[i + 2] > 150) n++; return n; })();
    $('#show-safe').click(); return { same: plain === shown, design: before === JSON.stringify(state.design), steps: timeline.index - step, guide: pink > 500 };`, 60000);
  t.equal(quiet, { same: true, design: true, steps: 0, guide: true }, 'with previews, warnings and Safe zones showing, the export is the same file to the pixel and the design and undo are untouched');

  // Safe zones mark the corner the warnings mean.
  t.equal(await b.eval(`const small = badgeZone(state.design, CARDS[4]), big = badgeZone(state.design, CARDS[3]); return [small, big].map(z => [z.l, z.t, z.r, z.b].map(Math.round));`), [[932, 520, 1240, 680], [1127, 627, 1254, 693]], 'the guide shows the badge as the smallest and the largest browsing card do');

  // The title in the preview is the listing's, and a trim sets the duration.
  t.equal(await b.eval(`state.design.publish.title = 'My listing title'; renderFeed(); const all = $$('#feed figcaption b').every(x => x.textContent === 'My listing title'); state.design.publish.title = ''; renderFeed(); return [all, $$('#feed canvas').every(c => c.getAttribute('role') === 'img' && c.getAttribute('aria-label').includes('thumbnail')), $$('#feed section').map(s => s.getAttribute('aria-label'))];`), [true, true, ['Desktop', 'Phone']], 'the previews use the title from Publish and are named for screen readers');
}
