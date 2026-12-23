// SPDX-License-Identifier: AGPL-3.0-only
// Under 2 MB: exports that come out too big are encoded again until they fit.
export default async function (t) {
  const b = t.browser;
  // A 1920 x 1080 frame of random noise, which compresses badly in every format.
  await b.eval(`
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const x = c.getContext('2d');
    const img = x.createImageData(1920, 1080); let s = 7;
    for (let i = 0; i < img.data.length; i += 4) { s = Math.imul(s ^ (s >>> 13), 1103515245) + 12345; img.data[i] = s & 255; img.data[i + 1] = (s >>> 8) & 255; img.data[i + 2] = (s >>> 16) & 255; img.data[i + 3] = 255; }
    x.putImageData(img, 0, 0);
    await setBackgroundBlob(await new Promise(r => c.toBlob(r, 'image/png')), { name: 'noise.png' });
    setDesignSize('hd');
    window.saved = []; window.download = (blob, name) => saved.push({ name, size: blob.size, type: blob.type });
  `);
  const run = (format, quality, under, transparent = false) => b.eval(`
    const set = (id, v) => { const el = $('#' + id); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('export-format', '${format}'); set('export-quality', ${quality}); set('export-under', ${under}); set('export-transparent', ${transparent});
    saved.length = 0; $('#export').click();
    for (let i = 0; i < 200 && !saved.length; i++) await new Promise(r => setTimeout(r, 50));
    return { ...saved[0], info: $('#export-info').textContent, toast: $('#toast').textContent };
  `, 90000);

  const off = await run('png', 92, false);
  t.check(off.name.endsWith('.png') && off.size > 2 * 1048576 && off.info.endsWith('over 2 MB'), 'with Under 2 MB off, a big PNG is saved as it is and flagged', off);

  const png = await run('png', 92, true);
  t.check(png.name.endsWith('.jpg') && png.type === 'image/jpeg' && png.size <= 2 * 1048576, 'with it on, a PNG over 2 MB is saved as a JPEG that fits', png);
  t.check(/JPEG at \d+%/.test(png.info) && png.toast.includes('to stay under 2 MB'), 'the export line and the message say what was done', png);

  const jpeg = await run('jpeg', 100, true);
  const q = +(/JPEG at (\d+)%/.exec(jpeg.info) || [])[1];
  t.check(jpeg.size <= 2 * 1048576 && q < 100 && q >= 60, 'a JPEG at 100% over 2 MB is saved at a lower quality that fits', jpeg);

  // Text only leaves the frame out, so the noise goes on as an image layer for this one.
  await b.eval(`const l = await addImageLayer(state.frameBlob, 'noise.png'); Object.assign(l, { x: 960, y: 540, w: 1920, h: 1080 });`);
  const clear = await run('png', 92, true, true);
  t.check(clear.name.endsWith('.webp') && clear.type === 'image/webp', 'a transparent PNG that is too big becomes WebP, which keeps transparency', clear);

  // Small files are left alone, and the choice is remembered.
  await b.eval(`setDesignSize('yt'); state.bgImage = null; state.design.layers = []; adoptLayers([{ text: 'SMALL' }]);`);
  const small = await run('png', 92, true);
  t.check(small.name.endsWith('.png') && !/JPEG|WebP/.test(small.info), 'a file under 2 MB keeps its format', small);
  await b.eval(`persist();`);
  await b.goto(`${t.url}/index.html`);
  t.equal(await b.eval(`return $('#export-under').checked;`), true, 'Under 2 MB is remembered');
}
