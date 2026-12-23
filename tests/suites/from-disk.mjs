// SPDX-License-Identifier: AGPL-3.0-only
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// index.html opened straight from disk. The browser lets such a page read none of the files next to it,
// so the model files are chosen by hand and recognized by their contents alone. Real files, real models.
export const needs = 'fileChooser';

export default async function (t) {
  const b = t.browser, dir = join(t.root, 'assets/models');
  const file = name => join(dir, name);
  const PERSON = ['vision_bundle-1.0.1.mjs', 'vision_wasm_internal-1.0.1.js', 'vision_wasm_internal-1.0.1.wasm', 'selfie_segmenter-float16-1.tflite'].map(file), OBJECT = file('magic_touch-float32-1.tflite');
  // Answers the next file dialogs: a list of files each, or null for Cancel.
  const answers = [];
  let opened = 0;
  const choose = async e => {
    opened++;
    const files = answers.shift();
    if (files) await b.send('DOM.setFileInputFiles', { files, backendNodeId: e.backendNodeId });
    else await b.eval(`$('#model-files').dispatchEvent(new Event('cancel'));`);
  };
  const stop = b.on('Page.fileChooserOpened', e => choose(e).catch(err => b.errors.push(`file chooser: ${err.message}`)));
  await b.send('Page.setInterceptFileChooserDialog', { enabled: true });
  try {
    await b.goto(pathToFileURL(join(t.root, 'index.html')).href);
    const ready = `const until = async test => { for (let i = 0; i < 400 && !await test(); i++) await new Promise(r => setTimeout(r, 50)); }; const says = text => until(() => $('#toast').textContent.includes(text));`;
    const first = await b.eval(`
      const c = document.createElement('canvas'); c.width = 640; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 640, 400); x.fillStyle = '#d02020'; x.beginPath(); x.arc(200, 200, 90, 0, Math.PI * 2); x.fill();
      window.disc = c; const plain = document.createElement('canvas'); plain.width = 640; plain.height = 400;
      await setBackgroundBlob(await new Promise(r => plain.toBlob(r)), {}); select(null);
      await document.fonts.load("40px 'Big Shoulders Display'");
      $('#cutout-frame').click();
      return { label: $('#cutout-frame').textContent, toast: $('#toast').textContent.includes('choose all five files in assets/models') && $('#toast').textContent.includes('Nothing is downloaded'), font: document.fonts.check("40px 'Big Shoulders Display'") };`);
    t.equal({ ...first, opened }, { label: 'Choose the model files', toast: true, font: true, opened: 0 }, 'opened from disk, the first click explains which files to choose and opens nothing');

    answers.push(null);
    t.equal(await b.eval(`${ready} $('#cutout-frame').click(); await says('No files chosen'); return [$('#toast').textContent, $('#cutout-frame').disabled];`), ['No files chosen, so nothing was loaded.', false], 'closing the file dialog leaves everything as it was');
    answers.push([PERSON[0], join(t.root, 'LICENSE'), join(dir, 'NOTICES.txt')]);
    t.equal(await b.eval(`${ready} $('#cutout-frame').click(); await says('Those are not all'); return [$('#toast').textContent.slice(0, 60), pickedFiles.size, segmenterPromise];`), ['Those are not all the files the person model needs. Choose a', 1, null], 'with files missing, the ones that match are recognized, the rest ignored, and nothing runs');

    answers.push([...PERSON, OBJECT]);
    const run = await b.eval(`${ready} $('#cutout-frame').click(); await says('No person found'); const m = await objectMask(disc, { x: 200 / 640, y: 0.5 }); return { person: $('#toast').textContent, coverage: m.coverage, picked: pickedFiles.size };`, 60000);
    t.equal([run.person, run.picked], ['No person found in this image.', 5], 'choosing the five files runs the real person model');
    t.near(run.coverage, Math.PI * 90 * 90 / 256000, 0.025, 'and the object model needs no second dialog');
    t.equal(opened, 3, 'the dialog opened once for each try');

    await b.goto(pathToFileURL(join(t.root, 'index.html')).href);
    t.equal(await b.eval(`const { coverage } = await personMask(state.bgImage); return [coverage < 0.05, performance.getEntriesByType('resource').filter(e => /^http|models/.test(e.name)).length];`, 60000), [true, 0], 'after reopening the page the kept copies run without a dialog or a request');
    t.equal(opened, 3, 'no further dialog');
    await b.eval(`localStorage.clear(); for (const k of await idb.keys()) await idb.del(k);`);
  } finally { stop(); await b.send('Page.setInterceptFileChooserDialog', { enabled: false }); }
  const info = /^INFO: Created TensorFlow Lite XNNPACK delegate/;
  b.errors.splice(0, b.errors.length, ...b.errors.filter(e => !info.test(e)));
  await b.goto(`${t.url}/index.html`);
}
