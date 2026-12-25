# Changelog

What changed in FastFrame, newest first.

## 1.0.1 (2026-12-25)

Behind Subject keeps working when a new picture goes into a design that is
already under way.

- **A photo is the frame, whatever is on the canvas.** Pasted or dropped on the
  canvas, a photo became an image layer whenever the design already had text or
  a template and no frame yet, and Behind Subject then asked for a photo that
  was plainly there. It becomes the frame now, as the help always said. With a
  frame up, it is still an image layer.
- **Every new frame is searched.** The person was only looked for in a new frame
  when one had been found in the frame before. One frame with nobody in it, a
  model that was still working, or an object you had clicked ended that for the
  rest of the design. Each photo or captured frame is now searched when it
  arrives. An object is asked for again, and the status says so.
- **The picture you loaded last is the one you get.** A large picture that took
  long to read could come up over one loaded right after it.
- **The status under Behind Subject says where things stand**: looking, nobody
  found, nothing where you clicked, a model that could not run, a new frame
  whose subject has to be found again, or a picture that is an image layer and
  not the frame. For that last one, **Use the image as the frame** makes it the
  frame in one step.

## 1.0.0 (2026-12-23)

The first public release. What it does and its known limits are in
[RELEASE_NOTES.md](RELEASE_NOTES.md).

- **Thumbnails** on layers that stay editable: text, shapes, images, callouts,
  steps, marks, magnifiers, spotlights and covers, with fourteen looks, sixteen
  text styles, presets, exact positions and undo.
- **Behind Subject**: the title passes behind the person, or behind an object
  you click. Background removal and object cutouts for image layers.
- **Templates**: eleven complete layouts, shown on your own frame first.
- **Video**: scrub, step frame by frame, suggested shots, and your design tried
  on all of them.
- **Trim and chapters**: an FFmpeg command for the cut, and a chapter list that
  follows it and is checked against YouTube's rules.
- **Previews** at YouTube's card sizes with the duration badge and readability
  notes, and up to three variants side by side.
- **Other sizes, screenshot mode, a publish section** for the listing, and
  export as PNG, JPEG or WebP, under 2 MB when you ask for it.
- **Saved in your browser** or as a file. Nothing is uploaded, and the page can
  connect only to the address it came from.
