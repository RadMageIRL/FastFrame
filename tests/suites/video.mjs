// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_CLIP, seek, key } from '../lib/page.mjs';

export const needsClip = true;
export const needs = 'videoFiles';   // plays files handed over by the page and draws their frames

export default async function (t) {
  const b = t.browser;
  const load = await b.eval(`${LOAD_CLIP}
    for (let i = 0; i < 80 && !document.querySelector('#shots .shot img'); i++) await new Promise(r => setTimeout(r, 250));
    return { duration: video.duration, trim: state.trim, shots: $$('#shots .shot img').length };
  `);
  t.equal(load.duration, 20, 'the test clip loads with its 20 s duration');
  t.equal(load.trim, { in: 0, out: 20 }, 'trim starts as the whole clip');
  t.equal(load.shots, 6, 'six suggested shots are offered');

  const trim = await b.eval(`
    ${seek(5.5)} ${key('i')} ${seek(12.25)} ${key('o')}
    const fast = $('#ffmpeg-cmd').textContent;
    $('#trim-mode').value = 'accurate'; $('#trim-mode').dispatchEvent(new Event('change'));
    $('#trim-normalize').checked = true; $('#trim-normalize').dispatchEvent(new Event('change'));
    const accurate = $('#ffmpeg-cmd').textContent;
    $('#trim-in').value = 'garbage'; $('#trim-in').dispatchEvent(new Event('change'));
    return { fast, accurate, inAfterGarbage: state.trim.in };
  `);
  t.check(/^ffmpeg -hide_banner -ss 5\.500 -to 12\.250 -i \S.* -c copy -avoid_negative_ts make_zero \S.*-trim\.mp4\S$/.test(trim.fast), 'I and O set the fast stream-copy command', trim.fast);
  t.check(trim.accurate.includes('-c:v libx264') && trim.accurate.includes('loudnorm=I=-14'), 'frame-accurate mode with loudness builds a re-encode command', trim.accurate);
  t.equal(trim.inAfterGarbage, 5.5, 'a garbage trim time is refused and the old value kept');

  // The names of downloaded files go into a command that is pasted into a shell, where $(...) and backticks would run.
  const names = await b.eval(`return ['a b.mp4', "it's.mp4", '-x.mp4', '$(calc).mp4', '\`calc\`.mp4', '\\u201d; calc; \\u201c.mp4', 'a "b" !c.mp4'].map(n => [shellName(n, true), shellName(n, false)]);`);
  t.equal(names, [['"a b.mp4"', '"a b.mp4"'], ['"it\'s.mp4"', '"it\'s.mp4"'], ['"./-x.mp4"', '"./-x.mp4"'], ['"`$(calc).mp4"', "'$(calc).mp4'"], ['"``calc``.mp4"', "'`calc`.mp4'"],
    ['"`\u201d; calc; `\u201c.mp4"', '"\u201d; calc; \u201c.mp4"'], ['"a `"b`" !c.mp4"', "'a \"b\" !c.mp4'"]], 'file names are quoted for PowerShell and for sh so that nothing in them runs');
  const used = await b.eval(`return ffmpegCommand().split(shellName(state.source.name)).length - 1;`);
  t.equal(used, 1, 'the trim command uses that quoting for the file it reads');

  const chapters = await b.eval(`
    state.trim = { in: 0, out: video.duration }; syncTrim();
    for (const [s, title] of [[3, 'Setup'], [12, 'Build'], [15, 'Too close']]) { ${seek('s')} $('#chapter-title').value = title; $('#add-chapter').click(); }
    const warnings = $$('#chapter-warnings li').map(li => li.firstChild.textContent);
    $('#chapter-warnings button').click();
    return { text: chaptersText(), warnings };
  `);
  t.equal(chapters.text, '0:00 Intro\n0:03 Setup\n0:12 Build\n0:15 Too close', 'chapters export in YouTube form, with the added 0:00 Intro');
  t.check(chapters.warnings.includes('YouTube needs the first chapter at 0:00.'), 'a missing 0:00 chapter is flagged', chapters.warnings);
  t.check(chapters.warnings.some(w => w.includes('"Build" is under 10 seconds')), 'a chapter under 10 seconds is flagged', chapters.warnings);
  t.check(chapters.warnings.some(w => w.includes('"Too close" is under 10 seconds')), 'so is a last chapter that starts under 10 seconds before the end', chapters.warnings);

  // Clearing chapters is undoable now.
  const undo = await b.eval(`$('#clear-chapters').click(); const cleared = state.chapters.length; undo(); return { cleared, restored: state.chapters.length, listed: $$('#chapter-list li input').length };`);
  t.equal(undo, { cleared: 0, restored: 4, listed: 4 }, 'Ctrl+Z after Clear brings all 4 chapters back into the list');

  // With a trim set, the chapters are the trimmed video's: the in point is 0:00, the chapter running
  // there opens the list, and chapters past the out point are left out. The option can be turned off.
  const full = '0:00 Intro\n0:03 Setup\n0:12 Build\n0:15 Too close';
  const follow = await b.eval(`
    state.trim = { in: 5.5, out: 12.25 }; syncTrim();
    const shown = !$('#chapter-trim').hidden, on = $('#chapters-follow-trim').checked, text = chaptersText();
    const note = $$('#chapter-warnings li').map(li => li.firstChild.textContent), problems = chapterWarnings().filter(w => !w.note).length;
    $('#chapters-follow-trim').checked = false; $('#chapters-follow-trim').dispatchEvent(new Event('change'));
    const off = chaptersText();
    $('#chapters-follow-trim').checked = true; $('#chapters-follow-trim').dispatchEvent(new Event('change'));
    state.trim = { in: 0, out: video.duration }; syncTrim();
    return { shown, on, text, note, problems, off, hidden: $('#chapter-trim').hidden, back: chaptersText() };
  `);
  t.equal({ shown: follow.shown, on: follow.on, text: follow.text }, { shown: true, on: true, text: '0:00 Setup\n0:06 Build' }, 'with a trim set, Setup (running at the in point) opens at 0:00, Build moves up, and Too close past the out point is left out');
  t.check(follow.note.some(w => w.startsWith('Times follow the trim: 2 chapters')) && follow.problems === 3, 'the list notes how many chapters the cut leaves out, and the note is not counted as a problem (too few chapters and the short Setup and Build are)', follow);
  t.equal(follow.off, full, 'with Times follow the trim off, the times are the full video\'s again');
  t.check(follow.hidden && follow.back === full, 'without a cut the option is hidden and the times are as marked', follow);

  // Try the design on every suggested shot, then use one of them.
  const tryOn = await b.eval(`
    ${seek(1)} await captureFrame();
    const before = state.bgImage;
    $('#try-shots').click();
    for (let i = 0; i < 80 && $$('#tryon-grid .tile:not(:disabled)').length < state.shotTimes.length; i++) await new Promise(r => setTimeout(r, 150));
    const tiles = $$('#tryon-grid .tile');
    const sig = cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 4000) s += d[i] + d[i + 1] * 3 + d[i + 2] * 7; return s; };
    const sigs = tiles.map(t => sig(t.querySelector('canvas')));
    const untouched = state.bgImage === before;
    const pick = state.shotTimes[2], frames = tryTiles.map(t => t.frame);
    tiles[2].click();
    for (let i = 0; i < 40 && state.frameMeta?.time !== pick; i++) await new Promise(r => setTimeout(r, 100));
    return { tiles: tiles.length, distinct: new Set(sigs).size, untouched, open: $('#tryon').open, used: state.frameMeta.time === pick, size: [state.bgImage.width, state.bgImage.height], held: frames.map(f => f.width) };
  `);
  t.equal(tryOn.tiles, 6, 'Try design on shots renders one tile per suggested shot');
  t.equal(tryOn.distinct, 6, 'each try-on tile shows a different frame');
  t.equal(tryOn.untouched, true, 'rendering the try-on grid leaves the current frame alone');
  t.equal({ open: tryOn.open, used: tryOn.used, size: tryOn.size }, { open: false, used: true, size: [640, 360] }, 'clicking a try-on tile closes the dialog and uses that shot as the frame');

  t.equal(tryOn.held, [0, 0, 0, 0, 0, 0], 'closing the dialog lets go of the six full-size frames');

  const capture = await b.eval(`${seek(7)} await captureFrame(); return { size: [state.bgImage.width, state.bgImage.height], time: state.frameMeta.time };`);
  t.equal(capture, { size: [640, 360], time: 7 }, 'Capture frame uses the video frame at the playhead');

  // A clip whose frames carry their number: what is on screen, what is captured and what a step does can be read off the picture.
  const counted = await b.eval(`
    const number = src => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.drawImage(src, 0, 0); let n = 0; for (let i = 0; i < 9; i++) if (x.getImageData(i * 20 + 10, 90, 1, 1).data[0] > 120) n |= 1 << i; return n; };
    const settled = async () => { for (let i = 0; i < 200 && video.seeking; i++) await new Promise(r => setTimeout(r, 20)); await new Promise(r => setTimeout(r, 80)); };
    window.blob60 = await (await fetch('/__fixtures/counted.mp4')).blob();
    await loadSourceFile(new File([blob60], 'counted.mp4', { type: 'video/mp4' }));
    const fresh = { shots: state.shotTimes.length, images: $$('#shots img').length, chapters: state.chapters.length, listed: $$('#chapter-list input').length };
    for (let i = 0; i < 100 && $$('#shots .shot img').length < 6; i++) await new Promise(r => setTimeout(r, 100));
    const steps = [number(video)];
    for (const id of ['next-frame', 'next-frame', 'next-frame', 'next-frame', 'next-frame', 'prev-frame', 'prev-frame']) { $('#' + id).click(); await settled(); steps.push(number(video)); }
    video.currentTime = 1; await settled();
    video.currentTime = 4.008; const early = captureFrame(); await early;
    return { fresh, steps, seeking: { shown: number(state.bgImage), time: state.frameMeta.time } };
  `);
  t.equal(counted.fresh, { shots: 0, images: 0, chapters: 0, listed: 0 }, 'a new video starts without the last one\'s shots and chapters');
  t.equal(counted.steps, [0, 1, 2, 3, 4, 5, 4, 3], 'the frame buttons go one frame at a time from the first press, at 60 frames a second too');
  t.equal(counted.seeking, { shown: 240, time: 4.008 }, 'a capture pressed while the video is still seeking waits for the frame it asked for');

  // Files that go wrong, in the order a person might meet them.
  const cut = await b.eval(`
    const waitFor = async f => { for (let i = 0; i < 150 && !f(); i++) await new Promise(r => setTimeout(r, 100)); };
    await loadSourceFile(new File([blob60.slice(0, blob60.size * 0.5)], 'cut.mp4', { type: 'video/mp4' }));
    await waitFor(() => /Only part|Best frame|Could not/.test($('#shots-status').textContent));
    const shots = $$('#shots .shot img').length, status = $('#shots-status').textContent, before = state.bgImage;
    video.currentTime = 5.5; await captureFrame();
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.drawImage(state.bgImage, 0, 0);
    let n = 0; for (let i = 0; i < 9; i++) if (x.getImageData(i * 20 + 10, 90, 1, 1).data[0] > 120) n |= 1 << i;
    return { shots, status, kept: state.bgImage === before, frame: n, time: state.frameMeta.time };
  `);
  t.check(cut.shots > 0 && cut.shots < 6 && cut.status.startsWith('Only part of this video could be read'), 'half a file still gives the shots it holds, and says that part of it is missing', cut);
  t.check(cut.kept || Math.abs(cut.frame / 60 - cut.time) < 0.05, 'a capture past the end of what is there is refused, or saved under the time of the frame it shows', cut);

  const broken = await b.eval(`
    await loadSourceFile(new File([blob60], 'counted.mp4', { type: 'video/mp4' })); await new Promise(r => video.addEventListener('loadeddata', r, { once: true }));
    ${seek(0.5)} $('#chapter-title').value = 'Kept'; $('#add-chapter').click();
    await loadSourceFile(new File(['not a video'], 'broken.mp4', { type: 'video/mp4' }));
    for (let i = 0; i < 100 && !/COULD NOT/.test($('#status').textContent); i++) await new Promise(r => setTimeout(r, 50));
    $('#chapter-title').value = 'Stray'; $('#add-chapter').click();
    return { status: $('#status').textContent, source: state.source, usable: hasVideo(), shots: $$('#shots img').length, chapters: state.chapters.length, stored: Object.values(state.chaptersByKey).flat().map(c => c.title).includes('Kept'), stray: JSON.stringify(state.chaptersByKey).includes('Stray'), cmd: $('#ffmpeg-cmd').textContent, empty: !$('#video-empty').hidden };
  `);
  t.equal(broken, { status: 'COULD NOT DECODE THIS VIDEO', source: null, usable: false, shots: 0, chapters: 0, stored: true, stray: false, cmd: 'Load a video to build the trim command.', empty: true },
    'a file that cannot be decoded leaves nothing of the last video behind, and that video keeps its chapters');

  // Sound without a picture is what a browser makes of a video whose picture it cannot decode.
  const sound = await b.eval(`
    const rate = 8000, n = rate * 2, buf = new DataView(new ArrayBuffer(44 + n)), str = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); buf.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, rate, true); buf.setUint32(28, rate, true); buf.setUint16(32, 1, true); buf.setUint16(34, 8, true); str(36, 'data'); buf.setUint32(40, n, true);
    for (let i = 0; i < n; i++) buf.setUint8(44 + i, 128);
    await loadSourceFile(new File([buf.buffer], 'quiet.mov', { type: 'video/quicktime' }));
    for (let i = 0; i < 100 && !/SOUND|COULD/.test($('#status').textContent); i++) await new Promise(r => setTimeout(r, 50));
    const said = $('#toast').textContent; $('#toast').textContent = ''; await captureFrame();
    return { status: $('#status').textContent, said: said.includes('only sound'), again: $('#toast').textContent === said, shots: $('#shots-status').textContent, trim: state.trim.out };
  `);
  t.equal(sound, { status: 'SOUND ONLY - QUIET.MOV (0:02)', said: true, again: true, shots: 'No shots: this browser cannot decode the picture.', trim: 2 }, 'a file with sound but no picture the browser can decode says so, and can still be trimmed');

  // A recording written as it was made, as browsers and capture tools do, carries no length.
  const recorded = await b.eval(`
    await loadSourceFile(new File([await (await fetch('/__fixtures/endless.webm')).blob()], 'recording.webm', { type: 'video/webm' }));
    for (let i = 0; i < 100 && !/^LOADED|COULD/.test($('#status').textContent); i++) await new Promise(r => setTimeout(r, 100));
    return { usable: hasVideo(), out: state.trim.out, at: video.currentTime, status: $('#status').textContent };
  `);
  t.check(recorded.usable && Math.abs(recorded.out - 8) < 0.1 && recorded.at === 0, 'a recording without a length loads, with its length worked out', recorded);

  // Loading again and again leaves one video address alive, not one per file.
  const urls = await b.eval(`
    const live = new Set(), make = URL.createObjectURL, drop = URL.revokeObjectURL;
    URL.createObjectURL = o => { const u = make.call(URL, o); live.add(u); return u; }; URL.revokeObjectURL = u => { live.delete(u); drop.call(URL, u); };
    for (let i = 0; i < 6; i++) { await loadSourceFile(new File([blob60], 'n' + i + '.mp4', { type: 'video/mp4' })); await new Promise(r => setTimeout(r, i % 2 ? 0 : 250)); }
    for (let i = 0; i < 100 && $$('#shots .shot img').length < 6; i++) await new Promise(r => setTimeout(r, 100));
    URL.createObjectURL = make; URL.revokeObjectURL = drop;
    return { live: live.size, name: state.source.name, shots: $$('#shots .shot img').length };
  `);
  t.equal(urls, { live: 1, name: 'n5.mp4', shots: 6 }, 'six loads in a row end with the last file, its shots, and one live object URL');

  const times = await b.eval(`return [fmtTime(59.997), fmtTime(119.6, 0), fmtTime(3599.999, 1), fmtTime(61.234), ytTime(119.6)];`);
  t.equal(times, ['1:00.00', '2:00', '1:00:00.0', '1:01.23', '1:59'], 'times round before they are split, so none reads 0:60');
}
