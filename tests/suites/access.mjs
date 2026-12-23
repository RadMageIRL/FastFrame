// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// Working without a mouse or without seeing the screen: names, focus, the layer list, dialogs, motion.
const HELPERS = `
  window.settle = (ms = 60) => new Promise(r => setTimeout(r, ms));
  window.words = () => state.design.layers.map(l => l.text);
  window.at = () => document.activeElement === document.body ? 'body' : document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 30);
`;

export default async function (t) {
  const b = t.browser;
  const KEYS = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowUp: 38, ArrowDown: 40, ArrowRight: 39, Delete: 46 };
  const key = async (k, modifiers = 0) => {
    const base = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: KEYS[k], modifiers };
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : k === ' ' ? { text: ' ' } : {}) });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await b.eval(`await settle(40);`);
  };
  await b.eval(`${LOAD_FRAME} ${HELPERS} state.design.layers = ['ONE', 'TWO', 'THREE'].map((text, i) => makeLayer({ text, x: 640, y: 200 + i * 120, fontSize: 80 })); select(state.design.layers[1].id); commit(); await addVariant();
    for (const d of $$('details')) d.open = true; for (const id of ['toggle-templates', 'toggle-elements']) $('#' + id).click(); await settle(500);`);

  // Every control the browser exposes has a name, by the browser's own accessibility tree.
  if (b.supports.accessibilityTree) {
  await b.send('Accessibility.enable');
  const audit = async () => {
    const { nodes } = await b.send('Accessibility.getFullAXTree');
    const roles = new Set(['button', 'checkbox', 'combobox', 'link', 'radio', 'slider', 'spinbutton', 'textbox', 'ColorWell', 'DisclosureTriangle', 'image', 'dialog', 'listbox', 'menuitem', 'tab']);
    const found = nodes.filter(n => !n.ignored && roles.has(n.role?.value)), bare = found.filter(n => !n.name?.value?.trim());
    const about = [];
    for (const n of bare.slice(0, 12)) { const { node } = await b.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId }); about.push(`${n.role.value} ${node.nodeName} ${(node.attributes || []).join(' ').slice(0, 80)}`); }
    return { n: found.length, bare: about };
  };
  for (const [what, open] of [['with a text layer selected', ''], ['with a shape selected', `adoptLayers([{ type: 'shape', shape: 'step', label: '1', x: 300, y: 300, w: 100, h: 100 }]);`], ['with nothing selected', `undo(); select(null);`], ['in Compare', `$('#compare-variants').click();`], ['in Designs', `$('#compare').close(); $('#designs-button').click();`], ['in Other sizes', `$('#designs').close(); $('#other-sizes').click();`], ['in Help', `$('#sizes').close(); $('#help-button').click();`]]) {
    await b.eval(`${open} await settle(500);`);
    const seen = await audit();
    t.check(seen.bare.length === 0 && seen.n > 0, `every control has a name ${what}`, seen);
  }
  await b.eval(`$('#help').close(); select(state.design.layers[1].id);`);
  await b.send('Accessibility.disable');
  } else t.skip('names in the accessibility tree: this browser does not hand it out');

  // Focus can be seen: walk the page with Tab and look at what the browser draws.
  await b.eval(`persist(); await settle(300);`);
  await b.goto(`${t.url}/index.html`);
  await b.eval(`${HELPERS} for (const d of $$('details')) d.open = true; select(state.design.layers[1].id); await settle(400); $('#toast').textContent = '';`);
  await key('Tab');
  t.equal(await b.eval(`const r = document.activeElement.getBoundingClientRect(); return [at(), r.top >= 0];`), ['Skip to the thumbnail', true], 'the first Tab offers a way past the source panel');
  await key('Enter');
  t.equal(await b.eval(`return at();`), 'composer', 'and takes the keyboard there');

  // The layer list by keyboard: select, restack, hide, lock, delete, and never lose your place.
  await b.eval(`select(null); $$('#layer-list .name')[0].focus();`);
  await key('Enter');
  t.equal(await b.eval(`return [current().text, at(), $$('#layer-list .name').map(x => x.getAttribute('aria-pressed'))];`), ['THREE', 'THREE', ['true', 'false', 'false']], 'Enter selects a layer, says so, and stays on it');
  await key('ArrowDown', 1); await key('ArrowDown', 1); await key('ArrowDown', 1);
  t.equal(await b.eval(`return [words(), at(), $('#announce').textContent, $('#overlay').getAttribute('aria-label')];`), [['THREE', 'ONE', 'TWO'], 'THREE', 'THREE moved to 3 of 3 from the front.', 'Thumbnail canvas, 3 layers, selected: THREE'], 'Alt+Down restacks it, stops at the back, says where it went, and the canvas is described');
  await key('ArrowUp', 1);
  t.equal(await b.eval(`const moved = words(); undo(); return [moved, words()];`), [['ONE', 'THREE', 'TWO'], ['THREE', 'ONE', 'TWO']], 'Alt+Up brings it forward, one undo step at a time');
  await b.eval(`$$('#layer-list .icon-btn').find(x => x.getAttribute('aria-label') === 'Hide ONE').focus();`);
  await key(' ');
  t.equal(await b.eval(`return [at(), state.design.layers.find(l => l.text === 'ONE').hidden];`), ['Show ONE', true], 'hiding one keeps the keyboard on its button, which now says Show');
  await b.eval(`$$('#layer-list .icon-btn').find(x => x.getAttribute('aria-label') === 'Delete ONE').focus();`);
  await key('Enter');
  t.equal(await b.eval(`return [words(), at()];`), [['THREE', 'TWO'], 'Delete THREE'], 'after deleting one the keyboard is on the next row');
  await b.eval(`select(state.design.layers[1].id); $$('#layer-list .name')[0].focus();`);
  await key('ArrowRight');
  t.equal(await b.eval(`return state.design.layers[1].x;`), 641, 'the arrow keys still move the selected layer from there');

  // Dialogs keep the keyboard to themselves and give it back.
  for (const [button, dialog] of [['designs-button', 'designs'], ['compare-variants', 'compare'], ['other-sizes', 'sizes'], ['help-button', 'help']]) {
    await b.eval(`$('#${button}').focus();`);
    await key('Enter'); await b.eval(`await settle(250);`);
    const inside = await b.eval(`return $('#${dialog}').contains(document.activeElement);`);
    await b.eval(`document.activeElement.blur();`);
    await key('Delete');
    const kept = await b.eval(`return words();`);
    await key('Escape');
    t.equal([inside, kept, await b.eval(`return [$('#${dialog}').open, at(), current()?.text];`)], [true, ['THREE', 'TWO'], [false, button, 'TWO']], `${dialog}: the keyboard goes in, Delete does not reach the layers behind it, and Esc goes back to the button with the layer still selected`);
  }
  await b.eval(`$('[data-prop="fill.color"]').focus(); await settle(150);`);   // scrolling closes the panel
  await key('Enter');
  const colors = await b.eval(`return [!$('#color-pop').hidden, $('#color-pop').contains(document.activeElement)];`);
  await key('Tab'); await key('Enter');
  colors.push(await b.eval(`return $('#color-pop').contains(document.activeElement);`));
  await key('Escape');
  t.equal([...colors, await b.eval(`return [$('#color-pop').hidden, document.activeElement.dataset.prop];`)], [true, true, true, [true, 'fill.color']], 'the color panel takes the keyboard, keeps it while colors are picked, and Esc goes back to the color');

  // The panel hangs on its field: it goes when that field scrolls away, not when some other box scrolls inside.
  const scrolls = await b.eval(`
    $('[data-prop="fill.color"]').click(); $('#layer-list').dispatchEvent(new Event('scroll')); const kept = !$('#color-pop').hidden;
    document.dispatchEvent(new Event('scroll')); return [kept, $('#color-pop').hidden];
  `);
  t.equal(scrolls, [true, true], 'scrolling another box leaves the color panel open, scrolling the page closes it');
  const named = await b.eval(`const f = $('[data-prop="fill.color"]'), all = $$('#inspector input[type="color"]').map(i => i.getAttribute('aria-label')); return [f.getAttribute('aria-label'), f.parentElement.querySelector('.hex').getAttribute('aria-label'), all.filter(n => !/color/i.test(n || ""))];`);
  t.equal(named, ['Fill color', 'Fill color, hex', []], 'a color field is named after what it colors, and so is the hex field beside it');

  // What only shows on the canvas is also said.
  const told = await b.eval(`
    const say = () => $('#announce').textContent, out = [];
    $('#add-heading').click(); out.push(say());
    document.body.focus(); const press = k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    current().x = 300; current().y = 200; press('ArrowRight'); out.push(say());
    press('Delete'); out.push(say().endsWith(' deleted.')); undo(); out.push(say()); redo(); out.push(say());
    video.dispatchEvent(new Event('timeupdate')); out.push($('#scrub').getAttribute('aria-valuetext'), $('#next-frame').getAttribute('aria-label'));
    return out;
  `);
  t.check(told[0].startsWith('Layer added: '), 'adding a layer is announced', told[0]);
  t.equal(told.slice(1), ['301 across, 200 down.', true, 'Undone.', 'Redone.', '0:00.00', 'Next frame, 1f'], 'so are moving, deleting, undo and redo, and the player speaks in times, not seconds');

  // A file input does not hold on to the keyboard after a file is chosen: the shortcuts work again.
  t.equal(await b.eval(`$('#source-file').focus(); $('#source-file').dispatchEvent(new Event('cancel')); return at();`), 'body', 'after the file dialog the shortcuts have the keyboard back');

  // Less motion, and colors that can be read.
  if (b.supports.emulatedMedia) {
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  t.equal(await b.eval(`const s = getComputedStyle($('h1'), '::after'), q = getComputedStyle($('.button')); return [s.animationName, q.transitionProperty];`), ['none', 'none'], 'with reduced motion nothing blinks or fades');
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  } else t.skip('reduced motion: this browser cannot be told to ask for it');
  const contrast = await b.eval(`const lum = c => { const [r, g, bl] = c.match(/[\\d.]+/g).map(Number); return 0.2126 * LINEAR[Math.round(r)] + 0.7152 * LINEAR[Math.round(g)] + 0.0722 * LINEAR[Math.round(bl)]; }, probe = h => { const d = document.createElement('i'); d.style.color = h; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return lum(c); };
    const v = n => probe(getComputedStyle(document.documentElement).getPropertyValue(n)); const out = {}; for (const fg of ['--text', '--muted', '--accent', '--danger', '--amber']) for (const bg of ['--bg', '--surface', '--raised']) { const [p, q] = [v(fg), v(bg)]; const r = (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); if (r < 4.5) out[fg + ' on ' + bg] = r; } return out;`);
  t.equal(contrast, {}, 'every text color of the interface has at least 4.5:1 on every surface');

  // Last, because walking off the end of the page leaves the keyboard with the browser itself.
  await b.goto(`${t.url}/index.html`);
  await b.eval(`${HELPERS} for (const d of $$('details')) d.open = true; select(state.design.layers[1].id); await settle(400); $('#toast').textContent = '';`);
  const seen = [], dim = [];
  await b.eval(`$('.skip').focus();`);
  for (let i = 0; i < 260; i++) {
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const now = await b.eval(`const el = document.activeElement; if (el === document.body || el.matches('.skip')) return null;
      const host = el.matches('.seg input') ? el.nextElementSibling : el.matches('.file') ? el.closest('label') : el, s = getComputedStyle(host);
      return { id: at(), tag: el.outerHTML.slice(0, 160), file: el.matches('.file') && el.id, seen: el.tagName === 'VIDEO' || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) };`);
    if (!now) break;
    seen.push(now); if (!now.seen) dim.push(now);
  }
  t.check(seen.length > 60 && dim.length === 0, 'every stop on the way through the page shows a clear focus ring', { stops: seen.length, dim });
  t.equal(['source-file', 'open-design', 'add-image-file', 'font-file'].filter(id => !seen.some(s => s.file === id)), [], 'the buttons that open a file can be reached with Tab');
}
