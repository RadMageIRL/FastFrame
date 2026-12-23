# Third-party notices

FastFrame itself is released under the GNU Affero General Public License,
version 3 only (see `LICENSE`). It bundles the third-party components listed below. Each is
distributed under its own license, reproduced here or next to its files, and
that license applies only to the component's files.

## Bundled

### Big Shoulders Display

- Files: `assets/fonts/BigShouldersDisplay-wght.ttf`
- Version: 2.002 (variable weight, 100 to 900)
- Designer: Patric King, XO Type Co
- Source: https://github.com/xotypeco/big_shoulders
- Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders)
- License: SIL Open Font License, Version 1.1 (full text below; also in
  `assets/fonts/OFL-BigShouldersDisplay.txt`)

### JetBrains Mono

- Files: `assets/fonts/JetBrainsMono-Regular.ttf`
- Version: 2.305
- Designers: Philipp Nurullin, Konstantin Bulenkov (JetBrains)
- Source: https://github.com/JetBrains/JetBrainsMono
- Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)
- License: SIL Open Font License, Version 1.1 (full text below; also in
  `assets/fonts/OFL-JetBrainsMono.txt`)

Both fonts are included unmodified. Neither declares a Reserved Font Name.

### MediaPipe Tasks Vision and two models

Used by Behind subject, Cut out the person, Remove background, Cut out an
object and Keep an object. They load only after you confirm, and run in the
page. The library tries to send usage metrics to Google; the page's Content
Security Policy blocks that.

- **MediaPipe Tasks Vision** 1.0.1 by Google: the JavaScript bundle and its
  WebAssembly runtime. Apache License 2.0, as declared in its npm package.
- **MediaPipe Selfie Segmenter model** (float16, version 1) by Google. Apache
  License 2.0, as stated in its model card.
- **MediaPipe MagicTouch model** (float32, version 1) by Google. Apache
  License 2.0, as stated in its model card.

The files in `assets/models/` are byte for byte the published ones; only their
names were changed, to carry the version. The license text, the notices of the
libraries compiled into the runtime and the origin of each file are in
`assets/models/NOTICES.txt`. Google publishes no list of those libraries for
this build, so that part was put together from MediaPipe's source and from what
can be read in the file itself.

| File | Bytes | SHA-256 |
|---|---|---|
| `vision_bundle-1.0.1.mjs` | 155,439 | `d885630c297c0b20b1fe86096cb06291c4c8080876f27852e724f24ac603713f` |
| `vision_wasm_internal-1.0.1.js` | 323,377 | `e170ee67dd4e16c1a6fcd8840a206687e5a59b22c20e4a902bc445b095454d73` |
| `vision_wasm_internal-1.0.1.wasm` | 11,756,954 | `8da277a733926eacd0474b8704b36742d6ec3231c57a860c5b889dff8f1df886` |
| `selfie_segmenter-float16-1.tflite` | 249,537 | `191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b` |
| `magic_touch-float32-1.tflite` | 6,227,884 | `e24338a717c1b7ad8d159666677ef400babb7f33b8ad60c4d96db4ecf694cd25` |

Each file is checked against its SHA-256 before it runs. One that does not
match is not used. To move to another version: download the npm package and
check it against the registry's integrity value, put the files here under names
with the new version, update the names, sizes and hashes here, in
`assets/models/NOTICES.txt` and in `MODEL_FILES` in `index.html`, go through the
notices again, run the `models`, `cutout-live` and `from-disk` suites, and look
at real cutouts before and after.

## Not bundled

These are used by FastFrame but are not part of this repository and are not
distributed with it. Their own licenses govern the copies you install.

- **FFmpeg** (https://ffmpeg.org): FastFrame writes FFmpeg command lines for
  you to run; it does not include or call FFmpeg itself. The test suite uses
  an installed `ffmpeg`, when present, to make its sample clip.
- **Web browser**: the app runs in, and the tests drive, a browser you have
  installed (Chrome, Edge, or Firefox).
- **Node.js**: used only to run the tests.

## Trademarks

YouTube and MediaPipe are trademarks of Google LLC. JetBrains Mono is a trademark of
JetBrains s.r.o. FastFrame is an independent project and is not affiliated
with, sponsored by, or endorsed by either company. Product names are used
only to describe what FastFrame works with.

## SIL Open Font License, Version 1.1

The license below applies to Big Shoulders Display and JetBrains Mono, each
under its own copyright notice listed above.

```
This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://openfontlicense.org


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
