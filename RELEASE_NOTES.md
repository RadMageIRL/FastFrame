# FastFrame 1.0.1

A fix release, 2026-12-25. The first public release was 1.0.0, 2026-12-23.

FastFrame gets a video ready for YouTube in one browser page: pick the frame,
design the thumbnail, mark the chapters, plan the trim. Your files stay on your
computer.

## Fixed in 1.0.1

Behind Subject worked in a new design and could stop working when a new
picture went into a design that was already under way.

- A photo pasted or dropped on the canvas becomes the frame when there is none
  yet, also with text or a template already there. Before, it became an image
  layer, and Behind Subject asked for a photo that was plainly on the canvas.
- Every new photo or captured frame is searched for the person, whatever
  happened in the frame before it. Before, one frame with nobody in it, or a
  model that was still working, ended that for the rest of the design.
- Of two pictures loaded one right after the other, the later one is the frame.
- The line under Behind Subject says where things stand: looking, nobody found,
  nothing where you clicked, a model that could not run, a new frame whose
  object has to be clicked again, or a picture that is an image layer and not
  the frame. **Use the image as the frame** turns such a layer into the frame.

Designs saved with 1.0.0 open unchanged.

## Use it

- Online: <https://radmagelabs.com/fastframe/>. Nothing to install, no account.
- From your own disk: download the source below, unpack it and open
  `index.html`. The first cutout then asks you to pick the model files from its
  `assets/models` folder.

Source: <https://github.com/RadMageIRL/FastFrame>. The page is its own
complete source: there is no build step.

## What it does

- **Thumbnails.** Text, shapes, images, callouts, steps, magnifiers and covers
  on layers that stay editable. Fourteen built-in looks, sixteen text styles,
  undo, exact positions, and export as PNG, JPEG or WebP, under 2 MB when you
  ask for it.
- **Frames from your video.** Scrub, step one frame at a time, or start from
  suggested shots, and try your design on all of them at once.
- **Behind Subject.** The title passes behind the person in the picture, or
  behind an object you click, and goes on doing so when you change the picture.
- **Templates.** Eleven complete layouts, shown on your own frame first.
- **Previews at YouTube's sizes.** Desktop and phone cards with the duration
  badge, and notes on text that is covered, cut off, small or low in contrast.
- **Variants side by side.** Up to three, for YouTube's Test & Compare.
- **Chapters.** Marked at the playhead, checked against YouTube's rules, and
  copied in its format. They follow the trim.
- **Trim planning.** In and out points become an FFmpeg command that you run
  yourself. FastFrame does not cut video.
- **Saved on your computer.** Designs, frames and variants are kept in the
  browser, or in a file you save. Save locally turns that off and deletes it.

## Privacy and security

- Nothing you load is uploaded. No account, analytics or tracking.
- The models that find people and objects come with FastFrame. They load only
  after you agree, and each file is checked against a recorded SHA-256 first.
- The page can connect only to the address it was opened from; the browser
  enforces it. Opened from disk, it needs no connection at all.
- Text under a Blur stays blurred in the export, also in browsers that ignore
  canvas filters. For passwords and keys, use a solid box.

More in [PRIVACY.md](PRIVACY.md). To report a security problem, use **Report a
vulnerability** on the repository's Security tab, not a public issue.

## Browsers

| Browser | State |
|---|---|
| Chrome and Edge on Windows | supported and tested |
| Firefox on Windows | supported and tested, with a few checks that cannot be automated there |
| Safari | not tested; not supported until it is |
| Phones, macOS, Linux | not tested |

## License

Free software under the [GNU Affero General Public License, version 3
only](LICENSE). What you make with FastFrame is yours. The bundled fonts and
models keep their own licenses, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and the name and icon are
covered by [TRADEMARKS.md](TRADEMARKS.md).

## Known limits

- Which videos play is up to the browser and the computer. H.264 MP4 and WebM
  work in all three. HEVC depends on the computer and does not work in Firefox.
- A fast trim starts on the keyframe before your in point, which can be seconds
  earlier. Frame-accurate mode encodes again instead. In Firefox its start can
  be one frame off.
- The subject models are small. Expect rough edges with groups, glass, things
  held in a hand, and colors close to the background. There is no brush to
  correct them.
- Only the frame has a subject. A picture pasted or dropped on the canvas while
  a frame is up is an image layer, and text does not go behind what is in it.
- Readability notes measure size, position and brightness. They do not judge a
  design, and FastFrame cannot tell which variant people will click.
- YouTube changes its layout. The preview sizes were measured in December 2026.
- One tab at a time saves. A second one works, but keeps nothing in the browser
  until the first is closed.
- The canvas is a picture to a screen reader: it lists the layers, not how they
  look. No daily screen reader user has tried FastFrame yet.
- A hosted copy does not open without a connection, and shares its browser
  storage with other apps on the same address. Names keep them apart; they are
  not a security boundary.
