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

Follow the [macOS build instructions](README.md#build-for-apple-silicon). The app bundles the frontend and a PyInstaller service. Keep the runtime file list in `scripts/package_source.py` up to date.

Match the version in `macos/Info.plist` to the release tag before building. Attach only the new DMG. Update the shared Homebrew tap after publishing the release.

Review the package and Git history for credentials, personal paths, and private media before publishing.

## Writing

Write documentation, changelogs, and release notes in concise English. Omit emoji, promotional language, and repeated details. Describe user-visible changes and any required steps.
