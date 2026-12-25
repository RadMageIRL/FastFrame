# FastFrame

A local-first video prep and thumbnail studio that runs in the browser. Load a
video, pick the frame, set trim points and chapters, then compose a thumbnail
with layered, fully editable text. Nothing is uploaded: files stay on your
machine and everything runs in the page. FastFrame connects to nobody else:
the person and object models behind Behind subject, background removal and
object cutout come with it.

![The FastFrame editor: a RE-MOCT tour video with suggested shots and trim on the left, the thumbnail canvas in the middle, and the text inspector on the right](screenshots/editor.png)

## Run it

Use it at **<https://radmagelabs.com/fastframe/>**, or download it and open
`index.html` in a current Chromium browser (Chrome, Edge, Brave) or
Firefox. No install, no build, no server of your own. Serving the folder over
`http://localhost` also works.

Opened from disk, a browser does not let a page read the files next to it. So
the first time you use Behind subject or a cutout there, FastFrame asks you to
pick the model files yourself, from its `assets/models` folder. It checks
them, and with Save locally on it does not ask again.

## Screenshots

A thumbnail for RE-MOCT, a terminal music player, made in FastFrame with the
built-in RDM TXT Default title and the Badge style:

![A finished 1280 x 720 thumbnail: the RE-MOCT playlist and spectrum with a glowing peach TERMINAL MUSIC PLAYER title and a red NEW badge](screenshots/thumbnail.png)

The text styles gallery. Each style adds fully editable layers:

![The text styles gallery open above the canvas, showing sixteen styles in four even rows, such as Punch, Neon, Glitch, Echo, Big Number, Quote and Versus](screenshots/text-styles.png)

The small-size check shows how the thumbnail holds up on YouTube's desktop and
phone cards, with the duration badge in place:

![The same thumbnail on five cards, three for desktop and two for a phone, from 390 px down to 100 px wide, each with a duration badge](screenshots/small-size-check.png)

Screenshot mode puts an app screenshot in a window on a gradient. This one,
RE-MOCT's track info screen, is annotated with numbered steps, a highlight, a
callout, a keycap and a magnifier:

![RE-MOCT's track info screen in a Windows-style window on a pink and purple gradient, with steps 1 to 3, highlighted play counts, an "i shows the track info" callout, an i keycap, and a magnifier enlarging the time readout](screenshots/screenshot-mode.png)

The Elements panel: pointing marks, steps, callouts and keycaps, a
magnifier, a spotlight, and blur and pixelate covers:

![The Elements panel open above the canvas, showing twenty elements in four rows of five, from Arrow and Sketch circle to Magnifier, Spotlight, Blur and Pixelate](screenshots/elements.png)

The screenshots use a demo video made from three screenshots of
[RE-MOCT](https://github.com/RadMageIRL/re-moct), a terminal music player; the
screenshots themselves are in `assets/re-moct/`.

## What it does

**Source**
- Drop, browse, or paste a video or an image.
- Frame-by-frame stepping (the step follows the video's detected frame rate).
- Suggested shots: scans the video and offers the sharpest, best-exposed frame
  from each part of it, skipping black and blown-out frames.
- Try design on shots: renders your current thumbnail on every suggested shot
  side by side, full size, so you can pick the frame that works best with the
  text. One click makes it the background.
- Trim: set in/out from the playhead, preview the range, and copy a ready
  FFmpeg command (fast stream copy or frame-accurate re-encode, optional
  -14 LUFS loudness normalization). The fast one can only start on a keyframe,
  which may be several seconds before the in point. The command is written for
  PowerShell on Windows and for sh on other systems.
- Chapters: mark at the playhead, edit titles inline, and copy or save
  YouTube-ready chapter text. It warns about YouTube's rules (first chapter at
  0:00, at least three chapters, each at least 10 seconds). With a trim set,
  the times are the trimmed video's: the in point becomes 0:00, the chapter
  running there opens the list, and chapters past the out point are left out
  (Times follow the trim turns this off).

**Thumbnail composer**
- Canvas presets: YouTube thumbnail (1280 x 720), Full HD, Shorts/vertical,
  square, 4:5, link preview (1200 x 630), GitHub social preview
  (1280 x 640), the frame's own size, or a custom width and height.
- Backdrop: a solid color or a gradient with its own angle, plus ten
  gradient presets.
- Screenshot mode: Screenshot look puts the frame in a window on a gradient
  backdrop in one click. Pick a macOS, Windows, browser or terminal title bar
  (or none), dark or light, with your own title or web address, and set the
  padding, corner radius and shadow. Zoom and pan crop inside the window.
- Frame controls: fill or fit, zoom, pan (or drag an empty spot), brightness,
  contrast, saturation, a one-click Pop (the usual punchier thumbnail look),
  darken, blur, vignette.
- Text layers you can drag, scale from the corners, rewrap from the sides, and
  rotate, with snapping to the canvas center, edges, and other layers.
- RDM TXT Default: the house title look (Big Shoulders Display ExtraBold in
  caps, peach `#FFD2B5` fill, burnt-orange `#BA5C1E` neon glow). It is a
  built-in preset and the starting look for new text; the "New text" picker in
  the toolbar switches that to any other look, one of yours, or plain.
- Thirteen more built-in looks in the same menus, from everyday to statement:
  Clean Caption, Bold Outline, Highlighter, Lower Third, Label Mono, Editorial
  Serif, Gold Headline, Hollow Outline, Arched Title, Cyber Neon, Retro Splice,
  Echo Pop and Glitch Signal. Each one fully
  replaces the previous look, and scales its outline, shadow and padding to the
  size of the text it is applied to.
- Templates: eleven complete layouts for gaming, technology, tutorials,
  reviews, comparisons, podcasts, reactions, explainers and cinematic titles.
  Each is shown on your own frame before you pick it, and one click lays it
  out. Three of them put the title behind the person in the photo. A template
  replaces the layers and the frame's look; your photo, its position, the
  canvas size and the listing stay, and one undo goes back. Every part is an
  ordinary layer. Words you typed move along when you try another template,
  and shrink to fit it. They work on every canvas size.
- Text styles gallery: sixteen one-click styles (RDM TXT Default, Punch,
  Terminal Signature, Highlight bar, Neon, Splice, Glitch, Echo, Lower third,
  Badge, Arched, Hollow, Mono label, and the multi-part layouts Big Number,
  Quote and Versus). Every part stays editable. Every style comes in other
  colors: pick a dot under the style before adding it. There are eighteen
  (yellow, lime, green, teal, cyan, sky, blue, navy, purple, lavender, pink,
  red, coral, orange, peach, white, gray and black); bars take all of them,
  while letters and glows skip navy, gray, white and black. RDM TXT Default
  keeps its measured peach as designed and glows in any of the others. The
  color behind text also offers the same set of bar colors in the inspector.
- Elements: arrow, curved arrow, circle-it outline (also hand-drawn), box
  outline, highlighter box, panel, underline swoosh, line arrow, brace,
  check mark, cross and burst, for pointing at things the way most
  thumbnails and screenshots do. Any of them can be hand-drawn: the outline
  goes over twice, slightly off, like a marker pen. They move, scale and rotate like text, stretch from their top
  and bottom handles, and take fill, gradient, outline, corner radius, opacity
  and a drop shadow. Switch a shape's kind any time from the inspector.
- Numbered steps and keycaps: a Step is a numbered circle that counts up as
  you add or duplicate them (1, 2, 3), for walkthroughs; a Keycap shows a
  key name such as Ctrl or Shift, for shortcuts. Double-click either one, or
  use the Label field, to change its label; it shrinks to fit the shape.
- Callouts: text on a speech bubble whose pointer reaches out from any side,
  at any position and length. Any text with a block background can have a
  pointer (Text background > Pointer).
- Magnifier: a round or box lens showing another spot of the canvas
  enlarged (1.2x to 8x), for small details in a screenshot. Drag its pink
  target to choose what it shows; a ring and a line mark that spot. It
  renders the frame and the layers below again at its zoom, so a large
  screenshot stays sharp inside it.
- Covers for screenshots: Blur and Pixelate hide whatever sits under them
  (the frame and any layer below), with a Strength slider, corner radius,
  outline and shadow. Layers above a cover stay sharp. They stop a casual
  look, not a determined one: for passwords and keys, use a solid box.
- Spotlight: dims everything around a box or circle so one part of a
  screenshot stands out, with its own dim color, opacity and soft edge, and
  an optional outline ring. Add more spotlights to light up more places; they
  share one dimmed backdrop, so they never darken each other.
- Image layers: add a logo, a cutout of yourself, a screenshot or a sticker
  with + Image, or paste or drop it on the canvas (when there is no frame yet,
  it becomes the frame instead, also with text or a template already there; the
  source panel always sets the frame). Images
  scale from their corners without stretching, crop from their side handles
  (or the Crop sliders), flip left to right or top to bottom, and take corner
  radius, opacity, a drop shadow, and an outline that follows a transparent
  image's own edge like a sticker.
- Behind subject: tick it on any text layer and the person in the photo, or an
  object you click, stands in front of the text. Each text layer has its own
  switch and they all share one subject, so one line can pass behind while
  another stays in front. The text stays an ordinary layer you can click, drag
  and edit, and the effect follows the frame's zoom, position, tone, blur and
  darkening. A new frame needs a new subject: the person is looked for again by
  itself in every photo or captured frame once you have used the model, an
  object you click again. The line under the switch says where things stand:
  looking, nobody found, the model could not run, or no frame yet. Only the
  frame has a subject: for a picture that is an image layer, Use the image as
  the frame makes it the frame. Clear subjects work best; see
  [Limits](#limits-of-the-subject-models).
- Background removal: Cut out the person puts the person in the frame on
  their own layer, exactly over the frame (with the frame's tone), to outline,
  move or restyle. Remove background does the same for an image layer. It
  runs Google's MediaPipe person model in the page. The model and its library
  (about 12 MB) come with FastFrame and load after you confirm; your image
  never leaves the computer.
- Object cutout: Cut out an object (for the frame) or Keep an object (for an
  image layer), then click any object on the canvas: a window, an icon, a
  mug, a product. The frame version adds the object as its own layer, cropped
  tightly and exactly over the frame; the image version keeps just that
  object. It runs MediaPipe's interactive "magic touch" model (about 6 MB,
  loaded after you confirm). Esc calls off the click.
- Per layer: font (bundled, detected system fonts, your own font files, or
  every installed font in Chromium), weight, italic, caps, letter spacing,
  line height, alignment, solid or gradient fill (with ten gradient
  presets), opacity, outline, a fill and outline opacity of their own, drop
  shadow, text background (block or per line, with padding and roundness),
  curved text, and effects (echo, splice, glitch, neon with its own glow
  color, hollow).
- Accent words: wrap words in `*asterisks*` to paint them in the accent color.
- Make it readable: samples the frame under the text and picks colors,
  outline, and shadow that stand out.
- Colors: every color has a hex field (type `#ffd2b5`, `#fd5` or
  `rgb(255, 210, 181)`) and opens a palette with your own saved colors,
  recent picks, colors from the frame and the design, the thumbnail colors,
  and a full grid of twelve hues in six shades plus grays. Custom opens the
  browser's own picker. Save a color to your colors with + (right-click one
  to remove it); they stay in this browser and come first in the swatches.
- Eyedropper next to every color (Chromium browsers): pick any pixel on
  screen, including the frame and the video.
- Hug text: new headings size their box to the text and grow as you type.
  Drag a side handle to switch to a fixed width that wraps.
- Photo colors: swatches pulled from the frame, next to each color picker.
- Multi-select: drag a box around layers on an empty spot of the canvas,
  Shift-click them on the canvas or in the list, or press Ctrl+A to work on
  several at once (on a zoomed or cropped frame a plain drag pans it, and
  Shift+drag draws the box). Drag any of them to move them all, with
  snapping on the group; align them to each other, distribute them evenly,
  move them together to an edge or the middle of the canvas, give every text
  layer in the selection one look, duplicate, delete, nudge, copy and paste
  them together.
- Position and size fields: the Arrange section shows X and Y (the layer's
  center), Width and, for shapes and images, Height in canvas pixels, so a
  layer can be placed exactly. An image keeps its proportions when you type
  one side; a hugging text box shows its text's width.
- Zoom: show the canvas scaled to fit, or from 25% to 400% of its real pixel
  size (100% is one canvas pixel per screen pixel); Ctrl+wheel over the canvas
  steps through the same sizes around the pointer. A zoomed canvas scrolls,
  and everything else works the same, for placing small marks on a screenshot
  precisely.
- Copy and paste styles, save named presets (and export or import them as a
  file to move them between browsers), duplicate, lock, hide, reorder (drag a
  row in the layers list, Alt+Up and Alt+Down on it, or Ctrl+[ and Ctrl+]),
  align to the canvas, fit
  text to its box.
- Handles stay grabbable when text is pushed past the canvas edge.
- Undo and redo for every canvas change, for the frame (capturing another
  one or removing it is one step), and for chapter edits.
- Safe zones and rule-of-thirds overlays. Safe zones marks what the duration
  badge covers, on the largest and the smallest card (on a vertical canvas:
  what the Shorts shelf cuts off). Overlays are never part of an export.
- Small-size check: the thumbnail on YouTube's cards, for desktop (home and
  channel grid, up next, playlist queue) and phone (home feed, lists), or on
  the Shorts shelf for a vertical canvas, with your own title, the duration
  badge, in dark or light mode. It updates as you edit.
- Readability notes, in the same panel: letters under about 8 px tall in the
  sidebar, text or elements the duration badge covers and on which card,
  anything that runs off the canvas or that the Shorts shelf cuts off, and
  letters close in brightness to what is around them. These are measurements
  of the picture, not a score. The count shows on the panel header even while
  it is closed, and clicking a note selects that layer.
- A/B variants: + Variant copies the thumbnail into variant B (and C) so you
  can try other text or another frame; each variant keeps its own layers and
  frame. Compare puts them side by side at the same card sizes, in dark or
  light mode, each with its own notes, and edits or exports any of them.
  Export all variants writes one file each, ready for YouTube's Test &
  Compare, which takes up to three. Only that test can tell which one people
  click.
- Other sizes: the same design re-laid out automatically for Full HD,
  Shorts, square and 4:5. Titles grow and rewrap on tall canvases, layers
  stacked on each other (text on a badge) move together, and nothing is left
  off the edge. Export the ticked sizes together, or open one as a new design
  to fine-tune it.
- Export PNG, JPEG, or WebP at 0.5x, 1x, or 2x, text only on a transparent
  background, or copy the image straight to the clipboard. Files over 2 MB are
  flagged, since YouTube rejects them; with Under 2 MB ticked, a file
  that comes out too big is saved at a lower quality (or a PNG as JPEG, or
  WebP when transparent) so it fits.

**Publish (optional)**
- A Publish section under the composer holds everything the upload form
  asks for, kept with the design: title, description, tags, category,
  language, playlists, recording date, made-for-kids, and a pinned comment.
  Nothing is sent anywhere; copy each field across, Copy everything, or Save
  listing .txt for a file named after the design next to the thumbnail.
- Title: start from the thumbnail text (all caps becomes Title Case), with
  the 100-character limit shown and a warning past about 70, where search
  results cut titles off.
- Description: write `{chapters}` where the chapter list should go and it
  fills in from the Chapters section when you copy. Save any part of a
  description as a named block (an intro, links, gear, a license note) and
  insert it in the next video at the cursor. The count shows the 5,000
  limit and the hashtags; past fifteen, YouTube ignores them all.
- Tags: type one and press Enter, or paste several with commas. Repeats are
  skipped, the total is shown against the 500-character limit (a tag with a
  space counts its quotes), and suggested words come from the title, the
  thumbnail text, the chapters and the file name. Save tags as a named set
  and add it to the next video.
- The section's header shows the warning count even while it is closed.

**Saving**
- Designs: every design you work on is kept in this browser with a thumbnail.
  The Designs button lists them to open, rename, duplicate or delete (two
  clicks, no pop-up), or starts a new one; the open design saves itself as
  you go, and each one keeps its own frame, images and fresh undo history.
- The design, its images, presets, fonts you load, and chapters are saved in
  this browser automatically (turn off "Save locally" to stop that and clear
  what is stored).
- "Save design" (Ctrl+S) writes a `.fastframe.json` file that includes the
  frame and every image layer, so a design can be moved to another machine or
  kept with the video. Opening one starts a new design in the library; the
  design that was open keeps its place. Exports and design files are named
  after the design when you have named it, otherwise after its first text.
- With "Save locally" off, the browser asks before closing a tab that has work
  in it.
- One tab at a time saves. A second FastFrame tab works, but keeps nothing in
  the browser until the first is closed; "Save design" works in both.

Press `?` (or click Help in the header) for the in-app help: what FastFrame
is and what stays local, short walkthroughs of each workflow, and the
keyboard shortcuts.

## Browser notes

- Letter spacing relies on canvas letter-spacing support (current Chrome, Edge,
  and Firefox have it); browsers without it ignore the setting.
- "List installed fonts" uses the Local Font Access API, which only Chromium
  browsers have. Other browsers still get the detected common fonts and can
  load font files.
- Frame blur, the brightness, contrast and saturation controls and the Blur
  element use the browser's canvas filters. Where those are missing or do
  nothing, FastFrame does the same sums itself, a little slower.
- Video decoding is the browser's; see [Video files](#video-files).
- The person and object models need a secure page: `https`, `localhost`, or
  `index.html` opened from disk. Elsewhere the browser cannot check the
  files, so FastFrame does not use them.

| Browser | State |
|---|---|
| Chrome, Edge (Windows) | Verified: the whole test suite. |
| Firefox (Windows) | Verified, except what it cannot be automated to do: picking the model files from disk, reading the names screen readers get, and reduced motion. |
| Safari (Mac, iPad, iPhone) | Not tested, so not supported yet. All but two checks that can run in a Windows build of WebKit, Safari's engine, pass there, but that build is not Safari and cannot play the test videos. |
| macOS, Linux, phones | Not tested. The layout is made for a desktop window. |

## Video files

What plays depends on the browser and the computer. Tested on Windows with
Chrome 159 and Firefox 159:

| Video | Chrome | Firefox |
|---|---|---|
| H.264 in MP4 or MKV; VP8, VP9 and AV1 in WebM | yes | yes |
| HEVC (H.265) | yes, on this computer; it needs a decoder for it | no |
| MPEG-4 Part 2, FFV1 | sound only | sound only |
| ProRes | sound only | no |

- Where only the sound works, the trim and chapters still do; frames need a
  converted copy. FastFrame says which of the two it is.
- Rotated phone video and variable frame rates work, and so did a 5 GB, three
  hour file in Chrome. The file is read where it lies, not loaded into memory.
- A recording that was cut off before it was finished may not open at all: an
  MP4 keeps its index at the end unless it was written for streaming.
- Frame-accurate trims start on the frame you see in Chrome and Edge, and
  within a frame of it in Firefox. The end is within a frame in all of them.

## Keyboard and screen readers

Every control can be reached with Tab and shows where the focus is. Layers can
be selected, restacked, hidden, locked and deleted from the layers list,
moved with the arrow keys, and placed exactly with the position fields. Panels
keep the keyboard while they are open and hand it back when they close.
Controls have names, changes are announced, text on the interface has at least
4.5:1 contrast, and motion stops when your system asks for less.

It was gone through with NVDA 2026.3 in Chrome by a script that read what NVDA
says: headings and landmarks, loading, the player, trim, chapters, layers, text,
colors, templates, variants, the dialogs and export. The browser passes on every
announcement, but that setup could not confirm that NVDA speaks them. On a color
field NVDA reads the color and not which one it is; the hex field beside it says
both. An automated check (axe-core 4.14) found no violations. No one who uses a screen
reader daily has tried FastFrame, so this is not a claim of conformance.

The canvas is a picture: it can say which layers are on it and which are
selected, but not how they look or whether they overlap. Where a layer sits is
in the X and Y fields. Clicking an object for a cutout needs a pointer.

## Privacy

- Your videos, images, designs and text are processed in the page and never
  sent anywhere. There is no account, no analytics and no tracking.
- The page connects only to the place it was opened from. A Content Security
  Policy in the page makes the browser refuse everything else.
- The models come from that same place, and only once you confirm. Every file
  is an exact version with a recorded SHA-256, checked before it runs; a file
  that does not match is refused, and nothing else is tried in its place.
- MediaPipe's library tries to report usage metrics to Google (its version,
  the operating system, timings; not your image). The policy blocks that.
- With Save locally on, designs are kept in this browser's own storage.
  Turning it off removes them.
- Opened from disk, everything works without a connection. On a hosted copy,
  the page has to load first, and the models once; with Save locally on they
  are kept after that. A hosted copy cannot be opened while offline.

The details are in [PRIVACY.md](PRIVACY.md).

## Reporting a security problem

Please report it privately: open the
[Security tab](https://github.com/RadMageIRL/FastFrame/security) and choose
**Report a vulnerability**. Say which browser and version, and add the steps or
the file that show the problem. Please do not open a public issue for it. Fixes
go into the current version.

## Limits of the subject models

Behind subject and the cutouts use small models made to run in a browser. In
tests on public domain photos, one clear person came out clean, hair and
glasses included. Expect rougher results with:

- small faces in a group, where curly hair gets ragged edges;
- things a person holds or touches, and animals next to them, which may be
  taken in or left out;
- glass, and subjects close in color to what is behind them;
- Click an object on something partly covered by something else: it can miss
  parts or take in the neighbor. Clicking another spot often helps.

There is no brush to correct a mask by hand yet.

## Tests

```
node tests/run.mjs            # every suite
node tests/run.mjs ui video   # just these
```

Needs Node 22 or newer and Chrome or Edge (set `CHROME_PATH` to use a
specific browser). `BROWSER=firefox` runs the same suites in Firefox
(`FIREFOX_PATH` for a specific one); what it cannot be automated to do is
reported as SKIPPED. The tests drive the real page in headless Chrome: layout
and wrapping, preview/export parity, dragging, snapping, scaling, rewrapping,
rotation, undo, inline editing, presets, persistence, the video workflow, and
the card previews and readability notes, comparing variants, templates, text
behind a subject, storage that is full or shared with another tab, the checks on the model files, working by keyboard, and
damaged or hostile design files. The video suite makes its test clips with
`ffmpeg`; when ffmpeg is not on PATH that suite is reported as SKIPPED rather
than passed. `cutout-live` and `from-disk` run the real models, the other
cutout tests a stand-in. Nothing needs the internet.
Scratch files go to `tests/.tmp/` (ignored by git). Browser profiles are
removed after each run; when a check fails, its log, a screenshot and the
page's state are kept in `tests/.tmp/failures/` (the newest five runs).

## Layout

```
index.html          the whole app (HTML, CSS, and JavaScript, no build step)
CHANGELOG.md        what changed, newest first
RELEASE_NOTES.md    what version 1.0 does, and its known limits
PRIVACY.md          what is stored and what connects to the internet
tests/              browser tests (node tests/run.mjs)
screenshots/        the images in this README
assets/             icon, fonts and models
assets/models/      the MediaPipe library and models (18.7 MB), with their notices
assets/re-moct/     the RE-MOCT screenshots behind the README images
assets/fonts/       Big Shoulders Display and JetBrains Mono, with their OFL licenses
LICENSE             GNU AGPL, version 3, for FastFrame
TRADEMARKS.md       using the FastFrame name and icon
CONTRIBUTING.md     how to report bugs and send changes
THIRD_PARTY_NOTICES.md  credits and license text for bundled third-party files
```

## Third-party components

FastFrame bundles two fonts, Big Shoulders Display (XO Type Co) and JetBrains
Mono (JetBrains), both under the SIL Open Font License 1.1. Their copyright
notices and the full license text are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and each font's license also
sits next to it in `assets/fonts/`. It also bundles Google's MediaPipe Tasks
Vision library and two of its models, under the Apache License 2.0; the
notices are in `assets/models/NOTICES.txt`. FFmpeg is not bundled: FastFrame only
writes commands for your own installed copy.

## License

Copyright (c) 2026 RadMageIRL. FastFrame is free software under the
[GNU Affero General Public License, version 3 only](LICENSE)
(`AGPL-3.0-only`). You can use, study, change and share it. If you share a
changed version, or let people use one over a network, you have to offer them
its source under the same license.

Thumbnails, listings and other files you make with FastFrame are yours; the
license does not apply to them.

The bundled fonts and models keep their own licenses, the SIL Open Font License
1.1 and the Apache License 2.0, as described in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The FastFrame name and icon
are covered by [TRADEMARKS.md](TRADEMARKS.md).
