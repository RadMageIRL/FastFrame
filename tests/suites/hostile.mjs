// SPDX-License-Identifier: AGPL-3.0-only
// Design files come from other people too. Opening one must never contact a server, reach outside
// the design, or stop the editor; and turning local saving off must leave nothing behind.
export default async function (t) {
  const b = t.browser;
  await b.eval(`
    window.openText = async text => { await openDesignFile(new File([text], 'x.fastframe.json')); renderNow(); };
    window.png = async () => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; return new Promise(r => c.toBlob(r, 'image/png')); };
    const real = window.realFetch = window.fetch.bind(window); window.asked = []; window.fetch = (u, ...rest) => { asked.push(String(u).slice(0, 40)); return real(u, ...rest); };`);

  const remote = await b.eval(`const id = state.designId;
    await openText(JSON.stringify({ app: 'FastFrame', design: { layers: [] }, frame: location.origin + '/frame.png', assets: { a: location.origin + '/a.png', b: '//example.invalid/b.png', c: 5 } }));
    const frameRefused = { toast: $('#toast').textContent, same: state.designId === id };
    await openText(JSON.stringify({ app: 'FastFrame', design: { layers: [{ text: 'HI' }] }, assets: { a: location.origin + '/a.png', b: ' https://example.invalid/b.png' } }));
    return { frameRefused, opened: state.design.layers[0].text, network: asked.filter(u => !u.startsWith('data:')) };`);
  t.equal(remote, { frameRefused: { toast: 'That file is not a FastFrame design.', same: true }, opened: 'HI', network: [] }, 'web addresses in a design file are never fetched; a file with one as its frame is refused and the open design stays');

  t.equal(await b.eval(`const id = state.designId; await openText(JSON.stringify({ app: 'FastFrame', design: { layers: [] }, frame: 'data:image/png;base64,AAAA' })); return [state.designId === id, state.design.layers[0].text, $('#toast').textContent];`),
    [true, 'HI', 'That file is not a FastFrame design.'], 'a file with a damaged frame leaves the open design as it was');

  t.equal(await b.eval(`await openText('{"app":"FastFrame","design":{"__proto__":{"polluted":1},"win":{"__proto__":{"polluted":1}},"layers":[{"text":"P","fill":{"__proto__":{"polluted":1}}}]}}'); const r = ({}).polluted === undefined; delete Object.prototype.polluted; return [r, state.design.layers[0].text];`), [true, 'P'], 'a design file cannot change Object.prototype');

  const bad = {
    'numbers for text': { text: 5 }, 'null text': { text: null }, 'words for a position': { text: 'A', x: 'abc', y: {} }, 'null fill': { text: 'A', fill: null }, 'a string for an effect': { text: 'A', effect: 'x' },
    'bad gradient colors': { text: 'A', fill: { type: 'gradient', color: 'nope', color2: 7 } }, 'null source': { type: 'shape', shape: 'magnify', src: null }, 'negative size': { type: 'shape', shape: 'ellipse', w: -50, h: -50 },
    'null crop': { type: 'image', crop: null }, 'an unknown layer': { type: 'zzz' }, nothing: null, 'a list': [1, 2],
  };
  const broken = await b.eval(`const out = {}; for (const [name, layer] of Object.entries(${JSON.stringify(bad)})) { try { await openText(JSON.stringify({ app: 'FastFrame', design: { subject: 7, win: null, layers: [layer, { text: 'AFTER' }] } })); if (state.design.layers.at(-1).text !== 'AFTER' || !$('#toast').textContent.startsWith('Opened')) out[name] = $('#toast').textContent; for (const l of state.design.layers) select(l.id); } catch (e) { out[name] = e.message; } } return out;`);
  t.equal(broken, {}, 'damaged layers are repaired or dropped, and the rest of the design opens and draws');

  t.equal(await b.eval(`await openText(JSON.stringify({ app: 'FastFrame', design: { layers: [{ text: 'KEEP', x: 12.5, fontWeight: '900', fill: { type: 'gradient', color: 'rgb(1, 2, 3)', color2: '#abc' }, bg: { tail: 'left' } }] } })); const l = state.design.layers[0]; return [l.x, l.fontWeight, l.fill.color, l.fill.color2, l.bg.tail];`),
    [12.5, 900, 'rgb(1, 2, 3)', '#abc', 'left'], 'values that are merely written differently are kept');

  // The page's own policy: the browser refuses every other site, the usage reports of the MediaPipe
  // library and the places its files first came from included.
  t.equal(await b.eval(`const blocked = []; document.addEventListener('securitypolicyviolation', e => blocked.push(new URL(e.blockedURI).host));
    for (const u of ['https://odml.pa.googleapis.com/v1/log', 'https://example.com/x', 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/vision_bundle.mjs', 'https://storage.googleapis.com/mediapipe-models/x']) { try { await realFetch(u, { method: 'POST', body: 'x' }); } catch {} }
    navigator.sendBeacon('https://example.org/x', 'x'); await new Promise(r => setTimeout(r, 200)); return blocked;`), ['odml.pa.googleapis.com', 'example.com', 'cdn.jsdelivr.net', 'storage.googleapis.com', 'example.org'], 'the browser blocks every other site, library usage reports included');

  const off = await b.eval(`await setBackgroundBlob(await png(), {}); await addImageLayer(await png(), 'i'); await addVariant(); persist(); await saveToLibraryNow(); await new Promise(r => setTimeout(r, 400)); const before = (await idb.keys()).map(k => String(k).split(':')[0]);
    $('#save-settings').click(); await new Promise(r => setTimeout(r, 1800)); return { had: ['asset', 'design', 'frame', 'variants'].every(k => before.includes(k)), left: await idb.keys(), stored: Object.keys(JSON.parse(localStorage.getItem(LS_KEY))) };`);
  t.equal(off, { had: true, left: [], stored: ['version', 'saveSettings'] }, 'turning Save locally off removes everything that was stored, A/B variants and their frames included');
}
