// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(`${LOAD_FRAME} select(state.design.layers[0].id); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));`);
  const frame = `const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));`;
  const fillRow = `const row = $('[data-prop="fill.color"]').closest('.color-row'), hex = $('.hex', row), input = $('input[type="color"]', row);`;

  // Every color input has a hex field that shows its value.
  const fields = await b.eval(`${fillRow}
    const all = $$('#inspector input[type="color"]');
    return { every: all.every(i => i.closest('.color-row')?.querySelector('.hex')), shows: hex.value === current().fill.color, count: all.length };
  `);
  t.check(fields.every && fields.count >= 12, 'every color input has a hex field beside it', fields);
  t.equal(fields.shows, true, "the fill's hex field shows the fill color");

  // Typing a hex applies it; short hex and rgb() work; a bad value goes back and changes nothing.
  const typed = await b.eval(`${frame} ${fillRow}
    const i0 = timeline.index;
    hex.focus(); hex.value = '#3a7'; hex.dispatchEvent(new Event('change', { bubbles: true })); hex.blur(); await frame();
    const short = { fill: current().fill.color, field: hex.value, step: timeline.index - i0 };
    hex.value = 'rgb(18, 52, 86)'; hex.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const rgb = current().fill.color;
    hex.value = 'not a color'; hex.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const bad = { fill: current().fill.color, field: hex.value, toast: $('#toast').textContent.startsWith('Use a hex color') };
    hex.value = 'C0FFEE'; hex.dispatchEvent(new Event('input', { bubbles: true })); await frame();
    const live = current().fill.color;
    undo(); await frame();
    return { short, rgb, bad, live, undone: current().fill.color };
  `);
  t.equal(typed.short, { fill: '#33aa77', field: '#33aa77', step: 1 }, 'typing #3a7 sets the fill to #33aa77 as one undo step');
  t.equal(typed.rgb, '#123456', 'rgb(18, 52, 86) is accepted too');
  t.equal(typed.bad, { fill: '#123456', field: '#123456', toast: true }, 'an invalid color changes nothing, puts the field back and says why');
  t.equal(typed.live, '#c0ffee', 'a full six-digit hex applies while typing, # optional');

  // Clicking the color square opens the palette, not the system picker.
  const pop = await b.eval(`${frame} ${fillRow}
    input.click(); await frame();
    const open = !colorPop.hidden, groups = $$('.pop-group .eyebrow', colorPop).map(e => e.firstChild.textContent);
    const grid = $$('.pop-grid .swatch', colorPop).length;
    const blue = $$('.pop-grid .swatch', colorPop).find(s => s.title.startsWith('Blue'));
    blue.click(); await frame();
    const picked = current().fill.color, still = !colorPop.hidden, pressed = $('.pop-grid .swatch[aria-pressed="true"]', colorPop)?.title;
    const recent = state.prefs.recentColors[0];
    $('.swatch.add', colorPop).click(); await frame();
    const brand = brandColors();
    const inline = $$('[data-swatch="fill.color"] .swatch').map(s => s.title)[0];
    return { open, groups, grid, picked, blueHex: blue.title.split(' ')[1], still, pressed, recent, brand, inline };
  `);
  t.equal(pop.open, true, 'clicking the color square opens the palette');
  t.equal(pop.groups, ['Your colors', 'Recent', 'From the frame', 'In this design', 'Thumbnail colors', 'All colors'], 'the palette has your colors, recent, frame, design, thumbnail and standard colors');
  t.equal(pop.grid, 84, 'the standard grid has 12 hues in 6 shades plus 12 grays');
  t.check(pop.picked === pop.blueHex && pop.still && pop.pressed === `Blue ${pop.blueHex}`, 'a palette swatch sets the color and stays open, marking the current color', pop);
  t.equal(pop.recent, pop.blueHex, 'the picked color goes to the front of Recent');
  t.equal(pop.brand, [pop.blueHex], '+ saves the current color to your colors');
  t.equal(pop.inline, pop.blueHex, 'your colors come first in the inline swatches');

  // Escape and outside clicks close it; right-click removes a saved color; Custom opens the system picker.
  const close = await b.eval(`${frame} ${fillRow}
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await frame();
    const escaped = colorPop.hidden, stillSelected = !!current();
    input.click(); await frame();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await frame();
    const outside = colorPop.hidden;
    input.click(); await frame();
    $('.pop-swatches .swatch', colorPop).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await frame();
    const removed = brandColors().length;
    let shown = 0; input.showPicker = () => { shown++; };
    $$('button', colorPop).find(x => x.textContent === 'Custom...').click(); await frame();
    return { escaped, stillSelected, outside, removed, shown, closed: colorPop.hidden };
  `);
  t.equal(close, { escaped: true, stillSelected: true, outside: true, removed: 0, shown: 1, closed: true },
    'Escape closes the palette without deselecting, a click outside closes it, right-click removes a saved color, Custom opens the system picker');

  // Your colors and recent colors survive a reload.
  await b.eval(`state.prefs.brandColors = ['#ba5c1e']; persist();`);
  await b.goto(`${t.url}/index.html`);
  const kept = await b.eval(`return { brand: brandColors(), recent: (state.prefs.recentColors || []).length > 0 };`);
  t.equal(kept, { brand: ['#ba5c1e'], recent: true }, 'your colors and recent colors are remembered');

  // The canvas backdrop has the same controls.
  const backdrop = await b.eval(`${frame}
    select(null); await frame();
    const row = $('[data-d="bgColor"]').closest('.color-row'), hex = $('.hex', row);
    hex.value = '#224466'; hex.dispatchEvent(new Event('change', { bubbles: true })); await frame();
    return state.design.bgColor;
  `);
  t.equal(backdrop, '#224466', 'the canvas backdrop color takes a typed hex too');
}
