// SPDX-License-Identifier: AGPL-3.0-only
// Screenshot mode: gradient backdrops, the window around the frame, and custom canvas sizes.
// A flat 1400 x 800 test screenshot: mid gray (#808080) everywhere, so the frame is easy to spot.
const SHOT = `
  const c = document.createElement('canvas'); c.width = 1400; c.height = 800;
  const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 1400, 800);
  await setBackgroundBlob(await new Promise(r => c.toBlob(r, 'image/png')), { name: 'shot.png' });
  state.design.layers = []; refreshAll();
`;
const PIXELS = `
  const render = () => { const c = document.createElement('canvas'); c.width = state.design.width; c.height = state.design.height; const x = c.getContext('2d', { willReadFrequently: true }); drawDesign(x, 1); return (a, b) => [...x.getImageData(Math.round(a), Math.round(b), 1, 1).data].slice(0, 3); };
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
`;

export default async function (t) {
  const b = t.browser;
  await b.eval(SHOT);

  // A gradient backdrop runs from the first color to the second along its angle.
  const grad = await b.eval(`${PIXELS}
    select(null); await frame();
    state.bgImage = null;
    const type = $('[data-d="bgType"]'); type.value = 'gradient'; type.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    Object.assign(state.design, { bgColor: '#ff0000', bgColor2: '#0000ff', bgAngle: 0 });
    const px = render();
    const shown = { color2: !$('[data-d="bgColor2"]').closest('[hidden]'), angle: !$('[data-d="bgAngle"]').closest('[hidden]') };
    const chips = $$('#backdrop-gradients .gradient-chip');
    chips.find(c => c.title === 'Ocean').click(); await frame();
    return { left: px(2, 360), right: px(1277, 360), shown, chips: chips.length, ocean: [state.design.bgColor, state.design.bgColor2] };
  `);
  t.check(grad.left[0] > 245 && grad.left[2] < 10 && grad.right[2] > 245 && grad.right[0] < 10, 'a gradient backdrop at 0 degrees runs from the first color on the left to the second on the right', grad);
  t.equal(grad.shown, { color2: true, angle: true }, 'Color 2 and the angle show for a gradient backdrop');
  t.equal({ chips: grad.chips, ocean: grad.ocean }, { chips: 10, ocean: ['#00c6ff', '#0052d4'] }, 'ten gradient presets; clicking one sets both colors');

  // Screenshot look: the frame sits in a window with a title bar on the gradient.
  await b.eval(SHOT);
  const win = await b.eval(`${PIXELS}
    $('#screenshot-look').click(); await frame();
    const D = state.design, L = windowLayout(D, state.bgImage), px = render();
    const f = L.frame, ct = L.content, u = L.u;
    return {
      win: { ...D.win }, bgType: D.bgType,
      corner: px(3, 3), content: px(ct.x + ct.w / 2, ct.y + ct.h / 2), bar: px(f.x + f.w / 2, f.y + L.bar / 2), red: px(f.x + 20 * u, f.y + L.bar / 2),
      below: px(f.x + f.w / 2, f.y + f.h + 12 * u), unshaded: (D.win.shadow = 0, render()(f.x + f.w / 2, f.y + f.h + 12 * u)), shadowBack: (D.win.shadow = 60),
      aspect: Math.abs(ct.w / ct.h - 1400 / 800) < 0.01, padded: f.x >= 0.07 * 720 - 1 && f.y >= 0.07 * 720 - 1,
      rect: (() => { const r = backgroundRect(); return [r.x, r.y, r.w, r.h].map(Math.round).join() === [ct.x, ct.y, ct.w, ct.h].map(Math.round).join(); })(),
      fitDisabled: $('[data-d="fit"]').disabled, pannable: canPan(),
    };
  `);
  t.equal({ enabled: win.win.enabled, chrome: win.win.chrome, bgType: win.bgType }, { enabled: true, chrome: 'mac', bgType: 'gradient' }, 'Screenshot look turns on a macOS window on a gradient backdrop');
  t.equal(win.content, [128, 128, 128], 'the frame fills the window content area');
  t.equal(win.bar, [43, 46, 52], 'the dark title bar sits above the frame');
  t.check(win.red[0] > 240 && win.red[1] < 110, 'the macOS title bar has its red light on the left', win.red);
  t.check(win.aspect && win.padded && win.rect, 'the window keeps the frame shape, inside the padding, and the frame rect matches its content area', win);
  t.check(win.below.reduce((a, v) => a + v, 0) < win.unshaded.reduce((a, v) => a + v, 0) - 30, 'the window casts a shadow onto the backdrop below it', win);
  t.equal({ fit: win.fitDisabled, pan: win.pannable }, { fit: true, pan: false }, 'in a window, Frame fit has nothing to choose and an unzoomed frame does not pan');

  // Other window styles, no title bar, light theme, and the inspector controls.
  const styles = await b.eval(`${PIXELS}
    const set = (key, value) => { const el = $('[data-d="' + key + '"]'); if (el.type === 'checkbox') el.checked = value; else el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const D = state.design, out = {};
    for (const chrome of ['windows', 'browser', 'terminal']) { set('win.chrome', chrome); await frame(); const L = windowLayout(D, state.bgImage); out[chrome] = render()(L.frame.x + L.frame.w / 2, L.frame.y + L.bar / 2); }
    set('win.theme', 'light'); set('win.chrome', 'mac'); await frame();
    let L = windowLayout(D, state.bgImage); out.light = render()(L.frame.x + L.frame.w / 2, L.frame.y + L.bar / 2);
    set('win.chrome', 'none'); await frame();
    L = windowLayout(D, state.bgImage);
    out.none = { bar: L.bar, titleHidden: !!$('[data-d="win.title"]').closest('[hidden]'), top: render()(L.frame.x + L.frame.w / 2, L.frame.y + 2) };
    set('win.padding', 20); await frame();
    out.padding = Math.round(windowLayout(D, state.bgImage).frame.y);
    const title = $('[data-d="win.title"]'); set('win.chrome', 'mac'); title.value = 'My app'; title.dispatchEvent(new Event('input', { bubbles: true }));
    out.title = D.win.title;
    set('win.enabled', false); await frame();
    const r = backgroundRect();
    out.off = { full: r.x <= 0 && r.y <= 0 && r.x + r.w >= D.width && r.y + r.h >= D.height && render()(3, 3).join() === '128,128,128', controlsHidden: !!$('[data-d="win.chrome"]').closest('[hidden]') };
    undo(); await frame();
    out.undo = state.design.win.enabled;
    return out;
  `);
  t.equal(styles.windows, [43, 46, 52], 'the Windows style has a title bar too');
  t.equal(styles.terminal, [31, 33, 37], 'the Terminal style has a darker bar');
  t.equal(styles.light, [232, 233, 237], 'the light theme has a light title bar');
  t.equal({ bar: styles.none.bar, titleHidden: styles.none.titleHidden, top: styles.none.top }, { bar: 0, titleHidden: true, top: [128, 128, 128] }, 'No title bar puts the frame right at the top of the window and hides the title field');
  t.check(styles.padding >= 0.2 * 720 - 1, 'Padding moves the window in from the edges', styles.padding);
  t.equal(styles.title, 'My app', 'the title field sets the window title');
  t.equal(styles.off, { full: true, controlsHidden: true }, 'turning the window off puts the frame back across the canvas and hides the window controls');
  t.equal(styles.undo, true, 'window changes are undoable');

  // Custom and social sizes.
  const sizes = await b.eval(`${PIXELS}
    const sel = $('#design-size'), keys = [...sel.options].map(o => o.value);
    sel.value = 'custom'; sel.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const shown = !$('#custom-size').hidden;
    $('#custom-w').value = 1500; $('#custom-w').dispatchEvent(new Event('change', { bubbles: true }));
    $('#custom-h').value = 500; $('#custom-h').dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const custom = [state.design.size, state.design.width, state.design.height];
    $('#custom-h').value = 5; $('#custom-h').dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const refused = [state.design.height, $('#custom-h').value, $('#toast').textContent];
    sel.value = 'github'; sel.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const github = [state.design.width, state.design.height, $('#custom-size').hidden];
    $('#other-sizes').click(); await new Promise(r => setTimeout(r, 300));
    const cards = $$('#size-grid .size-card').map(c => c.dataset.size); $('#sizes').close();
    sel.value = 'custom'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    $('#custom-w').value = 1600; $('#custom-w').dispatchEvent(new Event('change', { bubbles: true })); await frame();
    persist();
    return { keys, shown, custom, refused, github, cards };
  `);
  t.equal(sizes.keys, ['yt', 'hd', 'shorts', 'square', 'portrait', 'og', 'github', 'frame', 'custom'], 'the size list adds a link preview, GitHub social and a custom size');
  t.equal({ shown: sizes.shown, custom: sizes.custom }, { shown: true, custom: ['custom', 1500, 500] }, 'Custom size shows width and height fields that resize the canvas');
  t.equal(sizes.refused, [500, '500', 'Width and height run from 16 to 8192 pixels.'], 'a size out of range is refused and the field goes back');
  t.equal(sizes.github, [1280, 640, true], 'GitHub social is 1280 x 640 and hides the custom fields');
  t.equal(sizes.cards, ['yt', 'hd', 'shorts', 'square', 'portrait', 'og'], 'Other sizes offers the other presets, never custom or the frame size');
  await b.goto(`${t.url}/index.html`);
  const back = await b.eval(`return { size: [state.design.size, state.design.width, state.design.height], custom: !$('#custom-size').hidden };`);
  t.equal(back, { size: ['custom', 1600, 640], custom: true }, 'a custom size survives a reload');
}
