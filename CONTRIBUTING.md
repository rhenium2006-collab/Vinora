# Contributing

Edit the source files and rebuild the macOS app when needed. See [Architecture](docs/architecture.md) for module boundaries.

## Tests

Use Python 3 and Node.js 20 or later.

```sh
python3 -B -m unittest discover -s tests
node tests/search_ui.js
node tests/lyrics_ui.js
node tests/knob_ui.js
node tests/language_ui.js
```

Check both languages at narrow window widths. Test native sign-in, file pickers, and menus in the desktop app.

## Packaging

Run `python3 scripts/package_source.py` to create `dist/Vinora-source.zip`. Update the script when adding file types. The local macOS build uses an ad hoc signature.

Review the archive and Git history for credentials, personal paths, and private media before publishing. Choose a license before distribution.

## Writing

Write documentation, changelogs, and release notes in concise English. Omit emoji, promotional language, and repeated details. Describe user-visible changes and any required steps.
