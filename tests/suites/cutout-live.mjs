// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// Runs the real MediaPipe library, person model and object model from assets/models, once each.
export default async function (t) {
  const b = t.browser;
  await b.eval(LOAD_FRAME);
  const live = await b.eval(`
    const started = Date.now();
    const { canvas, coverage } = await personMask(state.bgImage);
    return { mask: [canvas.width, canvas.height], coverage, seconds: Math.round((Date.now() - started) / 1000) };
  `, 180000);
  t.check(live.mask[0] > 0 && live.mask[1] > 0, 'the real person model loads from assets/models and returns a mask', live);
  t.check(live.coverage >= 0 && live.coverage < 0.05, 'on a frame with no person in it the mask is essentially empty', live);
  // The object model: a red disc on gray, clicked in its middle.
  const object = await b.eval(`
    const c = document.createElement('canvas'); c.width = 640; c.height = 400; const x = c.getContext('2d');
    x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 640, 400); x.fillStyle = '#d02020'; x.beginPath(); x.arc(200, 200, 90, 0, Math.PI * 2); x.fill();
    const m = await objectMask(c, { x: 200 / 640, y: 200 / 400 });
    return { box: m.box && [m.box.x, m.box.y, m.box.w, m.box.h], coverage: m.coverage };
  `, 180000);
  const disc = Math.PI * 90 * 90 / (640 * 400);
  t.check(object.box && Math.abs(object.box[0] - 110) < 12 && Math.abs(object.box[2] - 180) < 24 && Math.abs(object.coverage - disc) < disc * 0.25, 'the real object model finds the clicked disc and nothing else', { object, disc });
  // Those were the pinned files, byte for byte; a new session runs them from the browser's own storage.
  const net = `performance.getEntriesByType('resource').map(e => e.name).filter(u => /^http/.test(u) && !/\\/assets\\/(fonts\\/|fastframe-)/.test(u))`;
  const asked = await b.eval(`return { asked: [...new Set(${net})].sort(), pinned: Object.values(MODEL_FILES).map(f => new URL(f.url, document.baseURI).href).sort() };`);
  t.equal(asked.asked, asked.pinned, 'only the five files in assets/models were asked for, and no other site');
  await b.eval(`for (let i = 0; i < 100 && (await idb.keys()).filter(k => /^model:/.test(k)).length < 5; i++) await new Promise(r => setTimeout(r, 50));`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`const { coverage } = await personMask(state.bgImage); return [coverage < 0.05, ${net}.length];`, 60000), [true, 0], 'after a reload the real model runs from the kept copies without any request');
  // MediaPipe logs one informational line through console.error; that alone is not a failure.
  const info = /^INFO: Created TensorFlow Lite XNNPACK delegate/;
  b.errors.splice(0, b.errors.length, ...b.errors.filter(e => !info.test(e)));
}
