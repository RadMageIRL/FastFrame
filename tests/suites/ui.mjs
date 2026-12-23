// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME, handlePoint } from '../lib/page.mjs';

export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);

  // Long layer names are cut to a preview instead of widening the panel.
  const names = await b.eval(`
    adoptLayers([{ text: 'THIS IS A VERY LONG LAYER NAME THAT GOES ON AND ON AND SHOULD BE CUT SHORT IN THE LIST', fontSize: 40 }]);
    adoptLayers([{ text: 'Supercalifragilisticexpialidociousnospacesatallinthislongword', fontSize: 40 }]);
    select(null); await new Promise(r => setTimeout(r, 100));
    const list = $('#layer-list'), right = list.getBoundingClientRect().right;
    return { fits: $$('.layer-item').every(li => li.getBoundingClientRect().right <= right + 0.5), panelScrolls: $('#inspector').scrollWidth > $('#inspector').clientWidth, lockVisible: $$('.layer-item .icon-btn').every(btn => btn.getBoundingClientRect().right <= right + 0.5) };
  `);
  t.equal(names, { fits: true, panelScrolls: false, lockVisible: true }, 'long layer names stay inside the list with their buttons visible');

  // Toolbar groups never overflow and each group stays on one row at this width.
  const bar = await b.eval(`const tb = $('.toolbar'); return { overflow: tb.scrollWidth > tb.clientWidth, groups: $$('.tool-group').map(g => new Set([...g.children].map(c => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))).size) };`);
  t.equal(bar.overflow, false, 'the toolbar does not overflow sideways');
  t.equal(bar.groups, [1, 1, 1], 'each toolbar group sits on a single row at 1500 px');

  // Hug text: + Heading's box is exactly its text; it grows as the text grows.
  const hug = await b.eval(`
    $('#default-preset').value = ''; $('#default-preset').dispatchEvent(new Event('change'));
    $('#add-heading').click(); const l = current(); const L = layoutOf(l);
    const w1 = L.selW, content = L.contentW;
    l.text = 'Add a much longer heading than before'; const w2 = layoutOf(l).selW;
    return { autoWidth: l.autoWidth, hugs: Math.abs(w1 - content) < 0.01, grows: w2 > w1, lines: layoutOf(l).lines.length };
  `);
  t.equal(hug, { autoWidth: true, hugs: true, grows: true, lines: 1 }, '+ Heading hugs its text and grows on one line as it gets longer');
  const unhug = await b.eval(`
    const l = current(); const before = layoutOf(l).selW;
    const box = $('[data-prop="autoWidth"]'); box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
    return { autoWidth: l.autoWidth, sameWidth: Math.abs(layoutOf(l).selW - before) < 2 };
  `);
  t.equal(unhug, { autoWidth: false, sameWidth: true }, 'turning off Hug text keeps the box where it was');

  // The Text styles gallery fills every row at any width: 4 columns on desktop, 2 on phones.
  // Measured at a wide window too, where a width-driven grid would fit 7 columns.
  const galleryRows = async (width, height) => {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    return b.eval(`
      await new Promise(r => setTimeout(r, 250));
      if ($('#gallery').hidden) $('#toggle-gallery').click();
      renderGallery(); await new Promise(r => setTimeout(r, 150));
      const tops = $$('#gallery-grid .tile').map(t => Math.round(t.getBoundingClientRect().top));
      return [...new Set(tops)].map(top => tops.filter(x => x === top).length);
    `);
  };
  const wide = await galleryRows(1920, 1080), phone = await galleryRows(480, 900);
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
  await b.eval(`await new Promise(r => setTimeout(r, 250)); if (!$('#gallery').hidden) $('#toggle-gallery').click();`);
  t.equal(wide, [4, 4, 4, 4], 'at 1920 px the 16 gallery styles fill four rows of four');
  t.equal(phone, [2, 2, 2, 2, 2, 2, 2, 2], 'at phone width the 16 gallery styles fill eight rows of two');

  // Curve lives in the Effect section as a Straight / Curve shape choice, visible without digging.
  const shape = await b.eval(`
    const l = current(); l.curve = 0; syncInspector();
    const slider = $('[data-prop="curve"]'), section = slider.closest('details');
    const before = { open: section.open, sliderShown: !slider.closest('[data-curve-only]').hidden };
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    $('[data-shape="curve"]').click(); await frame();
    const curved = { curve: l.curve, sliderShown: !slider.closest('[data-curve-only]').hidden, active: $('[data-shape="curve"]').classList.contains('active') };
    $('[data-shape="straight"]').click(); await frame();
    return { before, curved, straight: l.curve, section: section.querySelector('summary').textContent };
  `);
  t.equal(shape.section, 'Effect', 'the curve control sits in the Effect section');
  t.equal(shape.before, { open: true, sliderShown: false }, 'the Effect section is open and the curve slider hides while text is straight');
  t.equal(shape.curved, { curve: 25, sliderShown: true, active: true }, 'Shape > Curve bends the text to 25 and shows the slider');
  t.equal(shape.straight, 0, 'Shape > Straight flattens it again');

  // Text styles come in other colors: a dot on the tile recolors its preview and the layer it adds.
  const tints = await b.eval(`
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    if ($('#gallery').hidden) $('#toggle-gallery').click();
    renderGallery(); await frame();
    const tile = $$('#gallery-grid .tile').find(el => $('span', el).textContent === 'Highlight bar');
    const dots = $$('.tile-colors .swatch', tile), dot = name => dots.find(d => d.title === name);
    const before = $('canvas', tile).toDataURL();
    dot('Blue').click(); await frame();
    const repainted = $('canvas', tile).toDataURL() !== before, pressed = dots.filter(d => d.getAttribute('aria-pressed') === 'true').map(d => d.title);
    $('.tile-add', tile).click();
    const blue = current(), added = { bar: blue.bg.color, ink: blue.fill.color, accent: blue.accentColor };
    dot('As designed').click(); $('.tile-add', tile).click();
    const yellow = current().bg.color;
    // The inspector's bar color offers the standard colors too.
    syncInspector(); await frame();
    const barSwatches = $$('[data-swatch="bg.color"] .swatch'), purple = barSwatches.find(s => s.title === '#8a4dff');
    purple?.click();
    const styled = TEMPLATES.filter(t => templateColors(t).length);
    const changes = styled.every(t => templateColors(t).every(c => JSON.stringify(templateLayers(t, c)) !== JSON.stringify(t.layers)));
    // Letters and glows skip the bar-only colors; bars take every color but the style's own.
    const glowOnly = templateColors(TEMPLATES.find(t => t.name === 'Neon')).map(c => c.name), rdm = templateColors(TEMPLATES.find(t => t.name === 'RDM TXT Default'));
    const rdmBlue = templateLayers(TEMPLATES.find(t => t.name === 'RDM TXT Default'), rdm.find(c => c.name === 'Blue'))[0];
    $('#toggle-gallery').click();
    return { titles: dots.map(d => d.title), repainted, pressed, added, yellow, purple: current().bg.color, barSwatches: barSwatches.length >= 10,
      tintsNamed: Object.keys(TEMPLATE_TINTS).every(n => TEMPLATES.some(t => t.name === n)), styled: styled.length, changes,
      glowSkips: ['Navy', 'Gray', 'White', 'Black'].filter(n => glowOnly.includes(n)), rdmKeepsPeach: !rdm.some(c => c.name === 'Peach'), rdmBlue: [rdmBlue.effect.color, rdmBlue.fill.color] };
  `);
  t.equal({ glowSkips: tints.glowSkips, rdmKeepsPeach: tints.rdmKeepsPeach }, { glowSkips: [], rdmKeepsPeach: true }, 'glow styles skip the bar-only colors, and RDM TXT Default does not offer its own peach again');
  t.equal(tints.rdmBlue, ['#2251bf', '#c0d3ff'], 'RDM TXT Default in blue glows blue with pale blue letters');
  t.equal(tints.titles, ['As designed', 'Lime', 'Green', 'Teal', 'Cyan', 'Sky', 'Blue', 'Navy', 'Purple', 'Lavender', 'Pink', 'Red', 'Coral', 'Orange', 'Peach', 'White', 'Gray', 'Black'], 'Highlight bar offers seventeen more bar colors besides its yellow');
  t.equal({ repainted: tints.repainted, pressed: tints.pressed }, { repainted: true, pressed: ['Blue'] }, 'picking a color repaints the tile and marks the dot');
  t.equal(tints.added, { bar: '#2d6cff', ink: '#ffffff', accent: '#ffd400' }, 'the added layer has the blue bar with readable text and accent');
  t.equal(tints.yellow, '#ffd400', 'As designed adds the original yellow bar again');
  t.check(tints.barSwatches && tints.purple === '#8a4dff', 'the bar color in the inspector offers the standard colors', tints);
  t.check(tints.tintsNamed && tints.styled === 16 && tints.changes, 'all 16 text styles have colors and every color changes the style', tints);

  // Dragging a row in the layer list restacks the layers (top row is the front); a short move is a click.
  const rowsOf = `return { names: $$('#layer-list .name').map(n => n.textContent), stack: state.design.layers.map(l => l.text), selected: current()?.text || null,
    rects: Object.fromEntries($$('#layer-list .layer-item').map(li => { const r = $('.name', li).getBoundingClientRect(); return [$('.name', li).textContent, [r.left + r.width / 2, r.top + r.height / 2, r.height]]; })) };`;
  const before = await b.eval(`
    window.savedLayers = state.design.layers; state.design.layers = [];
    for (const text of ['ONE', 'TWO', 'THREE']) adoptLayers([{ text, fontSize: 60 }]);
    select(null); refreshAll(); $('#layer-list').scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 100));
    ${rowsOf}`);
  const [tx, ty] = before.rects.THREE, [, oy, oh] = before.rects.ONE;
  await b.drag([tx, ty], [tx, oy + oh * 0.6 + 6]);
  const dropped = await b.eval(rowsOf);
  await b.eval(`undo(); await new Promise(r => setTimeout(r, 50));`);
  const undone = await b.eval(rowsOf);
  const [wx, wy] = undone.rects.TWO;
  await b.drag([wx, wy], [wx + 1, wy + 2], { steps: 2 });
  const clicked = await b.eval(`const r = (() => { ${rowsOf} })(); state.design.layers = window.savedLayers; select(null); refreshAll(); return r;`);
  t.equal(before.names, ['THREE', 'TWO', 'ONE'], 'the layer list shows the front layer on top');
  t.equal({ names: dropped.names, stack: dropped.stack, selected: dropped.selected }, { names: ['TWO', 'ONE', 'THREE'], stack: ['THREE', 'ONE', 'TWO'], selected: null },
    'dragging the top row to the bottom sends that layer to the back without selecting anything');
  t.equal(undone.stack, ['ONE', 'TWO', 'THREE'], 'undo puts the old stacking back');
  t.equal({ stack: clicked.stack, selected: clicked.selected }, { stack: ['ONE', 'TWO', 'THREE'], selected: 'TWO' }, 'a tiny drag on a row is still a click that selects it');

  // Readability warnings: tiny text and anything under the duration badge, clickable, counted.
  const read = await b.eval(`
    const wait = () => new Promise(r => setTimeout(r, 400));
    state.design.layers = state.design.layers.filter(l => l.text === 'TERMINAL MUSIC PLAYER');
    const title = state.design.layers[0]; title.x = 640; title.y = 590; title.rotation = 0; title.hidden = false;
    renderNow(); await wait();
    const low = $$('#feed-warnings li .link').map(b => b.textContent);   // its last word is under the badge on small cards
    title.y = 440; renderNow(); await wait();
    const clean = { count: $('#feed-count').textContent, ok: $('#feed-warnings .ok') !== null };
    adoptLayers([{ text: 'tiny print nobody reads', fontFamily: SANS, fontSize: 22, autoWidth: true, x: 400, y: 200 }], false);
    const tiny = current();
    adoptLayers([{ type: 'shape', shape: 'rect', x: 1220, y: 690, w: 80, h: 40 }], false);
    const corner = current();
    renderNow(); await wait();
    const texts = $$('#feed-warnings li .link').map(b => b.textContent);
    const count = $('#feed-count').textContent;
    $$('#feed-warnings li .link')[0].click();
    const selected = state.selected === tiny.id;
    return { low, clean, count, tinyFlagged: texts.some(t => t.startsWith('"tiny print nobody reads" is about') && t.includes('in phone lists')), cornerFlagged: texts.some(t => t.startsWith('The duration badge covers "Box" at every size')), titleFlagged: $$('#feed-warnings li:not(.note) .link').some(b => b.textContent.includes('TERMINAL')), selected };
  `);
  t.check(read.low.length === 1 && read.low[0].startsWith('The duration badge covers part of') && read.low[0].includes('"TERMINAL MUSIC PLAYER"') && read.low[0].includes('phone channel and playlist lists'), 'a title low on the canvas is flagged for the small cards where the badge covers its end', read.low);
  t.equal(read.clean, { count: '', ok: true }, 'moved up, it raises no warnings');
  t.equal({ count: read.count, tiny: read.tinyFlagged, corner: read.cornerFlagged, title: read.titleFlagged }, { count: '2 warnings', tiny: true, corner: true, title: false },
    'tiny text and a layer under the duration badge are both flagged and counted on the panel header');
  t.equal(read.selected, true, 'clicking a warning selects the layer it is about');

  // Small-size check: five 16:9 cards with the clip duration badge, three tall ones for Shorts.
  const feed = await b.eval(`
    $('#feed-preview').open = true; await new Promise(r => setTimeout(r, 300));
    const cards = $$('#feed .feed-card canvas').map(c => c.style.width + ' x ' + c.style.height);
    const badges = $$('#feed .feed-badge').map(x => x.textContent);
    $('#feed-light').checked = true; $('#feed-light').dispatchEvent(new Event('change'));
    const light = $('#feed').classList.contains('light');
    setDesignSize('shorts'); await new Promise(r => setTimeout(r, 400));
    const tall = $$('#feed .feed-card canvas').map(c => c.style.width + ' x ' + c.style.height);
    const painted = (() => { const c = $('#feed canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })();
    setDesignSize('yt');
    return { cards, badges, light, tall, painted };
  `);
  t.equal(feed.cards, ['347px x 195px', '230px x 129px', '100px x 56px', '390px x 219px', '160px x 90px'], 'the small-size check shows the desktop and phone sizes');
  t.equal(feed.badges, ['12:34', '12:34', '12:34', '12:34', '12:34'], 'without a video the duration badge shows a placeholder');
  t.equal(feed.light, true, 'Light mode switches the preview surroundings');
  t.equal(feed.tall, ['209px x 314px', '195px x 293px', '110px x 165px'], 'a vertical canvas switches to the Shorts shelf, which shows 2:3');
  t.check(feed.painted > 1000, 'the feed preview canvases are painted', feed.painted);

  // Eyedropper: stub the browser API, then pick into the fill color.
  await b.eval(`persist();`);
  const { identifier } = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.EyeDropper = class { async open() { return { sRGBHex: "#123456" }; } };' });
  await b.goto(`${t.url}/index.html`);
  const picked = await b.eval(`
    select(state.design.layers[0].id);
    const buttons = $$('.eyedrop').length;
    const fill = $('[data-prop="fill.color"]').closest('.color-row').querySelector('.eyedrop');
    fill.click(); await new Promise(r => setTimeout(r, 200));
    return { buttons, fill: current().fill.color, undoable: timeline.index > 0 };
  `);
  await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  t.check(picked.buttons >= 8, 'every color picker gets an eyedropper button', picked.buttons);
  t.equal(picked.fill, '#123456', 'the eyedropper result becomes the fill color');
  t.equal(picked.undoable, true, 'an eyedropper pick is an undo step');

  // The side handle stays reachable when text is pushed past the canvas edge.
  await b.eval(`const l = current(); l.autoWidth = false; l.w = 1200; l.x = 760; renderNow();`);
  const e = await handlePoint(b, 'e');
  await b.drag(e, [e[0] - 200, e[1]]);
  t.check(await b.eval(`return current().w < 1200;`), 'a side handle that sits past the canvas edge can still be dragged');

  // One version, everywhere it is written.
  const version = await b.eval(`
    const text = async f => (await fetch(f)).text(), shown = $('#app-version').textContent;
    return { shown, changelog: /^## (\\S+)/m.exec(await text('CHANGELOG.md'))[1], notes: /^# FastFrame (\\S+)/m.exec(await text('RELEASE_NOTES.md'))[1] };
  `);
  t.check(/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(version.shown) && version.changelog === version.shown && version.notes === version.shown, 'Help, the changelog and the release notes name the same version', version);
}
