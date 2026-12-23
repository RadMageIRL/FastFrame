# Contributing

Bug reports and ideas are welcome as issues. Report a security problem
privately instead: **Report a vulnerability** on the repository's Security tab.

Before writing a larger change, open an issue first, so nobody spends a
weekend on something that does not fit. Multitrack editing, video encoding,
accounts and cloud sync are not planned: FastFrame stays one page that keeps
your files on your computer.

## Changes to the code

- The app is one file, `index.html`, with no build step and no dependencies.
- The preview and the export share one renderer (`drawDesign`). Nothing on the
  canvas may be drawn another way.
- The page must not contact any address but the one it was opened from.
- Run `node tests/run.mjs`. Add a check for what you change, and make sure it
  fails without your change.
- US spelling, plain words, no em dashes.

## License of contributions

By contributing you agree that your work is licensed under the project's
license, `AGPL-3.0-only`, and you confirm that you have the right to license
it that way. You keep your copyright. Say so in the pull request if any part
comes from somewhere else, with its source and license.
