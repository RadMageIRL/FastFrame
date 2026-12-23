// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// Canvas filters: what the app paints itself where the browser cannot has to look the same, and a
// browser that only pretends (takes the value, hands it back, draws unfiltered) must not undo a Blur.
const HELPERS = `
  window.shot = async () => { const c = await renderForExport(); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
  window.apart = (a, b) => { let sum = 0, worst = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; worst = Math.max(worst, d); } return { mean: sum / a.length, worst }; };
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} ${HELPERS} state.design.layers = []; commit();`);
  const cases = {
    'brightness, contrast and saturation': `Object.assign(state.design, { bgBright: 120, bgContrast: 130, bgSat: 40 });`,
    'a blurred frame': `Object.assign(state.design, { bgBlur: 12 });`,
    'a blurred frame in a window, with more color': `Object.assign(state.design, { bgBlur: 4, bgSat: 150 }); state.design.win.enabled = true;`,
    'a Blur element': `adoptLayers([clone(ELEMENTS.find(e => e.name === 'Blur').layer)]);`,
    'a soft spotlight': `const l = clone(ELEMENTS.find(e => e.name === 'Spotlight').layer); l.amount = 60; adoptLayers([l]);`,
  };
  for (const [name, setUp] of Object.entries(cases)) {
    const seen = await b.eval(`await newDesignKeepingFrame(); ${setUp} const can = CANVAS_FILTERS, plain = CANVAS_FILTERS; CANVAS_FILTERS = can; const real = await shot(); CANVAS_FILTERS = false; const own = await shot(); CANVAS_FILTERS = plain; const bare = filtered; return { ...apart(real, own), can };
      async function newDesignKeepingFrame() { state.design.layers = []; state.design.win.enabled = false; Object.assign(state.design, { bgBright: 100, bgContrast: 100, bgSat: 100, bgBlur: 0 }); }`, 60000);
    t.check(seen.mean < 1.6, `without canvas filters ${name} looks the same`, seen);
  }

  // See-through pixels count for as much as they show: a faint red next to blue must not turn the edge red.
  const edge = await b.eval(`const can = CANVAS_FILTERS, run = own => { CANVAS_FILTERS = !own && can; const s = document.createElement('canvas'); s.width = s.height = 60; const q = s.getContext('2d'); q.fillStyle = '#0000ff'; q.fillRect(0, 0, 30, 60); q.fillStyle = 'rgba(255, 0, 0, 0.2)'; q.fillRect(30, 0, 20, 60);
      const c = document.createElement('canvas'); c.width = c.height = 60; const x = c.getContext('2d'); filtered(x, 'blur(3px)', y => y.drawImage(s, 0, 0)); return [...x.getImageData(30, 30, 1, 1).data]; };
    try { return [run(false), run(true)]; } finally { CANVAS_FILTERS = can; }`);
  t.close(edge[1], edge[0], 14, 'and see-through edges mix the same way', edge);

  // Text under a Blur, in a browser whose filter property does nothing.
  const { identifier } = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', { get() { return this.kept || 'none'; }, set(v) { this.kept = v; }, configurable: true });` });
  await b.goto(`${t.url}/index.html`);
  const hidden = await b.eval(`${HELPERS} state.design.bgColor = '#000000'; state.design.layers = [makeLayer({ text: '555 0199', fontFamily: SANS, fontWeight: 900, fontSize: 90, x: 640, y: 360, fill: { color: '#ffffff' } })]; clearFrame();
    const sharp = d => { let n = 0; for (let y = 300; y < 420; y++) for (let x = 400; x < 880; x++) { const i = (y * 1280 + x) * 4; if (Math.abs(d[i] - d[i + 4]) > 60) n++; } return n; };
    await document.fonts.ready; const before = sharp(await shot()); adoptLayers([{ ...clone(ELEMENTS.find(e => e.name === 'Blur').layer), x: 640, y: 360, w: 700, h: 220 }]); return { works: CANVAS_FILTERS, before, after: sharp(await shot()) };
    function clearFrame() { state.bgImage = null; }`);
  await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  t.check(hidden.works === false && hidden.before > 500 && hidden.after === 0, 'a filter property that does nothing is noticed, and text under a Blur stays hidden in the export', hidden);
  await b.goto(`${t.url}/index.html`);
}
