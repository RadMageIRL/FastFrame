// SPDX-License-Identifier: AGPL-3.0-only
import { LOAD_FRAME } from '../lib/page.mjs';

// The publish section: title, description with blocks and {chapters}, tags with limits and
// suggestions, the other form fields, copying, the listing file, and persistence.
export default async function (t) {
  const b = t.browser;
  const set = (sel, value) => `{ const f = $('${sel}'); f.value = ${JSON.stringify(value)}; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); }`;
  await b.eval(`${LOAD_FRAME}
    window.copied = []; Object.defineProperty(navigator.clipboard, 'writeText', { value: text => { copied.push(text); return Promise.resolve(); }, configurable: true });
    window.saved = []; window.download = (blob, name) => saved.push({ name, text: null, blob });
    $('#publish').open = true; await new Promise(r => setTimeout(r, 0));
  `);

  // Empty listing: no warnings, no count. The title can start from the thumbnail text, in Title Case.
  const start = await b.eval(`
    const empty = { warnings: $$('#publish-warnings li').length, count: $('#publish-count').textContent, listing: hasListing(), cats: $('[data-pub="category"]').options.length };
    $('#pub-title-from').click();
    return { empty, title: P().title, field: $('[data-pub="title"]').value, count: $('#pub-title-count').textContent, ok: $('#publish-warnings .ok')?.textContent || '' };
  `);
  t.equal(start.empty, { warnings: 0, count: '', listing: false, cats: 15 }, 'an empty listing shows no warnings and offers the YouTube categories');
  t.equal({ title: start.title, field: start.field, count: start.count }, { title: 'Terminal Music Player', field: 'Terminal Music Player', count: '21 / 100' }, 'From the thumbnail text fills the title in Title Case with its count');
  t.check(start.ok.includes('within'), 'a listing within the limits says so', start.ok);

  // A long title warns at about 70 characters and the count turns amber.
  const long = await b.eval(`${set('[data-pub="title"]', 'A very long title that goes on and on about the terminal music player and more besides')}
    return { len: P().title.length, warn: $$('#publish-warnings li').map(li => li.textContent), amber: $('#pub-title-count').style.color !== '', header: $('#publish-count').textContent };`);
  t.check(long.len === 86 && long.warn.some(w => w.includes('cut titles off at about 70')) && long.amber && long.header === '1 warning', 'a title past 70 characters warns and shows on the header', long);

  // Tags: commas and Enter add, duplicates are skipped whatever the case, the count follows YouTube's rule.
  const tags = await b.eval(`
    const input = $('#pub-tag-input');
    input.value = 'terminal, music player'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.value = 'Terminal'; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const after = [...P().tags];
    const chips = $$('#pub-tags .chip').map(c => c.firstChild.textContent);
    return { after, chips, count: $('#pub-tags-count').textContent, index: timeline.index };
  `);
  t.equal({ after: tags.after, chips: tags.chips, count: tags.count }, { after: ['terminal', 'music player'], chips: ['terminal', 'music player'], count: '2 tags, 23 / 500 characters' }, 'commas and Enter add tags, a repeat is skipped, and quoted spaces count');
  const removed = await b.eval(`$('#pub-tags .chip button').click(); const gone = [...P().tags]; undo(); return { gone, back: [...P().tags] };`);
  t.equal(removed, { gone: ['music player'], back: ['terminal', 'music player'] }, 'the chip\'s x removes a tag and undo brings it back');

  // Suggestions come from the title and thumbnail text, skip tags already there, and add on click.
  const suggested = await b.eval(`
    syncPublish();
    const words = $$('#pub-suggest .chip').map(c => c.textContent);
    $$('#pub-suggest .chip').find(c => c.textContent === 'player').click();
    return { words, tags: [...P().tags] };
  `);
  t.check(suggested.words.includes('player') && suggested.words.includes('music') && !suggested.words.includes('terminal'), 'suggestions come from the title and skip the tags already there', suggested.words);
  t.equal(suggested.tags, ['terminal', 'music player', 'player'], 'clicking a suggestion adds it');

  // The description: {chapters} and too many hashtags warn; with chapters in, the copy fills them in.
  const desc = await b.eval(`${set('[data-pub="description"]', 'Intro text\n{chapters}\n' + Array.from({ length: 16 }, (_, i) => '#tag' + i).join(' '))}
    const warn1 = $$('#publish-warnings li').map(li => li.textContent);
    state.chapters = [{ t: 0, title: 'Intro' }, { t: 65, title: 'Setup' }, { t: 130, title: 'Demo' }]; renderChapters(); syncPublish();
    const warn2 = $$('#publish-warnings li').map(li => li.textContent);
    $('[data-copy="description"]').click(); await new Promise(r => setTimeout(r, 0));
    return { warn1, warn2, copied: copied.at(-1), count: $('#pub-desc-count').textContent };
  `);
  t.check(desc.warn1.some(w => w.includes('no chapters yet')) && desc.warn1.some(w => w.startsWith('16 hashtags')), 'the description warns about {chapters} with no chapters and about more than 15 hashtags', desc.warn1);
  t.check(!desc.warn2.some(w => w.includes('no chapters yet')) && desc.copied.includes('Intro text\n0:00 Intro\n1:05 Setup\n2:10 Demo\n#tag0'), 'with chapters marked, the copied description has the chapter list in place of {chapters}', desc);
  t.check(desc.count.endsWith(', 16 hashtags'), 'the description count shows the hashtags', desc.count);

  // Saved blocks: the whole description or a selection, inserted at the cursor, deleted; kept in prefs.
  const blocks = await b.eval(`${set('[data-pub="description"]', 'Thanks for watching.\nLinks below.')}
    const ta = $('[data-pub="description"]');
    ta.focus(); ta.setSelectionRange(0, 20); ta.dispatchEvent(new Event('keyup'));
    $('#pub-block-name').value = 'Outro'; $('#pub-block-save').click();
    const saved = clone(state.prefs.descBlocks);
    ${set('[data-pub="description"]', 'New video.')}
    ta.focus(); ta.setSelectionRange(10, 10); ta.dispatchEvent(new Event('keyup'));
    $('#pub-block').value = '0'; $('#pub-block-insert').click();
    const inserted = P().description;
    $('#pub-block-delete').click();
    return { saved, inserted, left: (state.prefs.descBlocks || []).length, options: $('#pub-block').options.length };
  `);
  t.equal({ saved: blocks.saved, inserted: blocks.inserted }, { saved: [{ name: 'Outro', text: 'Thanks for watching.' }], inserted: 'New video.\nThanks for watching.' }, 'a block saves the selected text and inserts at the cursor on its own line');
  t.equal({ left: blocks.left, options: blocks.options }, { left: 0, options: 1 }, 'Delete removes the block');

  // Tag sets save, add (skipping repeats) and delete.
  const sets = await b.eval(`
    $('#pub-tagset-name').value = 'Channel'; $('#pub-tagset-save').click();
    const set = clone(state.prefs.tagSets);
    P().tags = ['player']; syncPublish();
    $('#pub-tagset').value = '0'; $('#pub-tagset-add').click();
    const added = [...P().tags];
    $('#pub-tagset-delete').click();
    return { set, added, left: state.prefs.tagSets.length };
  `);
  t.equal({ set: sets.set, added: sets.added, left: sets.left }, { set: [{ name: 'Channel', tags: ['terminal', 'music player', 'player'] }], added: ['player', 'terminal', 'music player'], left: 0 }, 'a tag set saves the tags, adds the missing ones back, and deletes');

  // The other fields, Copy everything and the listing file.
  const listing = await b.eval(`${set('[data-pub="title"]', 'Terminal Music Player')} ${set('[data-pub="pinned"]', 'Source in the description.')} ${set('[data-pub="playlists"]', 'Terminal apps')}
    $('[data-pub="kids"]').checked = false; $('[data-pub="kids"]').dispatchEvent(new Event('input', { bubbles: true }));
    $('#pub-copy-all').click(); await new Promise(r => setTimeout(r, 0));
    $('#pub-save').click();
    return { text: copied.at(-1), file: saved.at(-1).name, fileText: await saved.at(-1).blob.text(), playlists: P().playlists };
  `);
  t.check(listing.text.startsWith('Title: Terminal Music Player\n\nDescription:\nNew video.\n') && listing.text.includes('\nTags: player, terminal, music player\nCategory: Science & Technology\nLanguage: English\nPlaylists: Terminal apps\n') && listing.text.includes('Made for kids: No\n\nPinned comment:\nSource in the description.'), 'Copy everything puts every field in one block of text', listing.text);
  t.equal({ file: listing.file, same: listing.fileText === listing.text }, { file: 'terminal-music-player.youtube.txt', same: true }, 'Save listing writes the same text to a file named after the design');

  // Persistence: in this browser, in the design file, and the open state of the section.
  const file = await b.eval(`persist(); const data = await buildDesignFile(); return data.design.publish.tags;`);
  t.equal(file, ['player', 'terminal', 'music player'], 'the listing is part of the design file');
  await b.goto(`${t.url}/index.html`);
  const after = await b.eval(`return { title: state.design.publish.title, tags: state.design.publish.tags.length, open: $('#publish').open, field: $('[data-pub="title"]').value, blank: isEmptyDesign() };`);
  t.equal(after, { title: 'Terminal Music Player', tags: 3, open: true, field: 'Terminal Music Player', blank: false }, 'the listing and the open section survive a reload');

  // Help: About, How it works and the shortcuts, opened by the header button or ?.
  const help = await b.eval(`
    $('#help-button').click();
    const parts = $$('#help details.section > summary').map(s => s.textContent);
    const how = $('#help-how').textContent;
    const open = $('#help').open; $('#help').close();
    document.body.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }));
    const byKey = $('#help').open; $('#help').close();
    return { parts, open, byKey, covers: ['Capture frame', 'Screenshot look', 'Copy FFmpeg command', '{chapters}', 'Save design'].filter(s => how.includes(s)).length };
  `);
  t.equal(help, { parts: ['About', 'How it works', 'Keyboard shortcuts'], open: true, byKey: true, covers: 5 }, 'Help opens from the button or ? with About, How it works and the shortcuts, and the walkthroughs cover every workflow');
}
