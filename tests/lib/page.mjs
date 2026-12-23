// SPDX-License-Identifier: AGPL-3.0-only
// Snippets and helpers shared by the suites. Everything here runs inside the app page.

// Paints a busy 1600 x 900 frame and sets it as the background (adds the first title too).
export const LOAD_FRAME = `
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1600, 900); g.addColorStop(0, '#203040'); g.addColorStop(1, '#d08040');
  x.fillStyle = g; x.fillRect(0, 0, 1600, 900);
  for (let i = 0; i < 40; i++) { x.fillStyle = 'hsl(' + (i * 9) + ',70%,50%)'; x.fillRect((i * 97) % 1600, (i * 53) % 900, 120, 80); }
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  await setBackgroundBlob(blob, { name: 'frame.png' });
  await document.fonts.ready;
  renderNow();
`;

// Loads the ffmpeg-made test clip and waits for its metadata.
export const LOAD_CLIP = `
  const blob = await (await fetch('/__fixtures/clip.mp4')).blob();
  await loadSourceFile(new File([blob], 'clip "one".mp4', { type: 'video/mp4' }));
  await new Promise(r => video.readyState >= 1 ? r() : video.addEventListener('loadedmetadata', r, { once: true }));
`;

export const seek = t => `video.currentTime = ${t}; await new Promise(r => video.addEventListener('seeked', r, { once: true }));`;
export const key = (k, mods = '') => `document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true, cancelable: true ${mods ? ', ' + mods : ''} }));`;

// Screen position of a design-space point given as a JS expression evaluated in the page.
export function screenPoint(browser, expr) {
  return browser.eval(`const p = (${expr}), y = overlay.getBoundingClientRect().top + OVERLAY_PAD + p.y * state.view.s;
    if (y < 5 || y > innerHeight - 5) scrollBy(0, y - innerHeight / 2);   // a pointer cannot reach outside the window
    const r = overlay.getBoundingClientRect(); return [r.left + OVERLAY_PAD + p.x * state.view.s, r.top + OVERLAY_PAD + p.y * state.view.s];`);
}
export const handlePoint = (browser, kind) => screenPoint(browser, `toWorld(current(), handlesOf(current()).find(h => h.kind === '${kind}'))`);
