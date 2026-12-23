# Privacy

FastFrame works in your browser. Your videos, images, designs and text are
never uploaded. There is no account, no analytics, no advertising and no
tracking.

## What is stored, and where

With **Save locally** on, FastFrame keeps these in this browser's own storage
(localStorage and IndexedDB), on this computer:

- your designs, with their frames, images, variants and subject masks;
- your presets, saved colors, fonts you load, description blocks and tag sets;
- chapters and settings;
- the model files, once you have agreed to load them.

Turning Save locally off deletes all of it (only that choice is remembered).
So does clearing the browser's site data. Without it, your work lasts until you close the tab.

A `.fastframe.json` file you save holds the design, its frame and its images.
It goes only where you put it.

## What connects to the internet

**Opened from your own disk: nothing.**

**A hosted copy** talks to its own address and to nobody else:

1. *Opening it* loads the page, its icon and its fonts.
2. *Using Behind subject or a cutout*, once you confirm, loads the models from
   the same address: about 12 MB for a person, about 6 MB more for clicking an
   object. Your image is not part of that: the models run in the page.
3. *After that*, with Save locally on, the model files are kept in the browser
   and not asked for again. With it off, they may be.

There is no connection to Google, to a content network or to any other third
party. The MediaPipe library that runs the models tries to report usage to
Google (its version, the operating system, timings). The page's Content
Security Policy makes the browser refuse that.

## If you use a hosted copy

A web host sees ordinary request logs, such as your IP address, the time you
opened the page, and whether you loaded the models. That is the host's record,
not FastFrame's, and your files are not in it. To avoid it, download FastFrame
and open `index.html` from your own disk.

Browsers keep storage per web address. If other apps are served from the same
address, they share one storage space with FastFrame: FastFrame's entries have
names of their own (`fastframe-v2` and the database `fastframe`), but names are
not a wall. A script on that same address could read them, and all the apps
share one storage limit.
