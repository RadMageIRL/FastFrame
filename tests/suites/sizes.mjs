// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  // A title plus a burst with text on it, near the top-right corner.
  await b.eval(`${LOAD_FRAME}
    adoptLayers([{ ...ELEMENTS.find(e => e.name === 'Burst').layer, x: 1130, y: 120, w: 190, h: 190 }], false);
    adoptLayers([{ text: 'NEW', fontFamily: BIG, fontWeight: 900, fontSize: 56, autoWidth: true, fill: { color: '#111111' }, x: 1130, y: 120 }], false);
    await saveToLibraryNow();
  `);

  const cards = await b.eval(`$('#other-sizes').click(); await new Promise(r => setTimeout(r, 300)); return $$('#size-grid .size-card').map(c => c.dataset.size);`);
  t.equal(cards, ['hd', 'shorts', 'square', 'portrait', 'og', 'github'], 'Other sizes offers every size except the current one');

  const shorts = await b.eval(`
    const D = adaptDesign(state.design, 1080, 1920, 'shorts');
    const inside = D.layers.every(l => { const b = aabb(l); return b.l >= -0.5 && b.t >= -0.5 && b.r <= 1080.5 && b.b <= 1920.5; });
    const title = D.layers.find(l => l.text === 'TERMINAL MUSIC PLAYER'), orig = state.design.layers.find(l => l.text === 'TERMINAL MUSIC PLAYER');
    const burst = D.layers.find(l => l.type === 'shape'), label = D.layers.find(l => l.text === 'NEW');
    return { inside, lines: layoutOf(title).lines.length, grew: title.fontSize > orig.fontSize, badgeAligned: Math.hypot(burst.x - label.x, burst.y - label.y) < 1, size: [D.width, D.height], liveUntouched: state.design.width === 1280 };
  `);
  t.equal(shorts.inside, true, 'on a vertical canvas every layer ends up inside the frame');
  t.check(shorts.lines >= 2 && shorts.grew, 'the title grows and rewraps onto more lines on the tall canvas', { lines: shorts.lines, grew: shorts.grew });
  t.equal(shorts.badgeAligned, true, 'text sitting on a badge stays centered on it');
  t.equal({ size: shorts.size, liveUntouched: shorts.liveUntouched }, { size: [1080, 1920], liveUntouched: true }, 'the adapted copy has the new size and the open design is untouched');

  const exported = await b.eval(`
    const names = []; const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { names.push(this.download); };
    try { await exportSizes(); } finally { HTMLAnchorElement.prototype.click = orig; }
    return names;
  `);
  t.equal(exported, ['terminal-music-player-1080x1920.png', 'terminal-music-player-1080x1080.png'], 'Export ticked sizes writes one file per ticked size (Shorts and square by default)');

  const opened = await b.eval(`
    const before = (await library.list()).length, oldId = state.designId;
    [...$$('.size-card')].find(c => c.dataset.size === 'shorts').querySelector('button').click();
    for (let i = 0; i < 80 && $('#sizes').open; i++) await new Promise(r => setTimeout(r, 50));
    await saveToLibraryNow();
    const recs = await library.list();
    return { size: [state.design.width, state.design.height], newDesign: state.designId !== oldId, added: recs.length - before, oldKept: recs.some(r => r.id === oldId && r.design.width === 1280) };
  `);
  t.equal(opened, { size: [1080, 1920], newDesign: true, added: 1, oldKept: true }, 'Open as new design switches to the Shorts version as its own design and keeps the original');
}
