# Architecture

## Runtime

- [Server](../backend/server.py) serves the frontend and dispatches [API routes](../backend/api/__init__.py) on localhost.
- [Sources](../backend/sources/) normalize tracks. [Search](../backend/search.py) ranks and merges results.
- [Frontend](../frontend/js/main.js) initializes the player, library, settings, and lyrics.
- [macOS](../macos/main.swift) starts the bundled server and connects WebKit to native menus, sign-in, and file pickers.

## Localization

[Language settings](../frontend/js/settings/language.js) translate the initial interface before loading user data. Use `uiText` for messages and `bindLabel` or a label callback in `el` for live controls. Add matching entries to the [English catalog](../frontend/js/core/english.js) and preserve numbered placeholders. Keep user content and API identifiers unchanged.

## Storage

[Configuration](../backend/config.py) separates settings, playlists, and artwork from disposable audio caches. A custom data directory defaults to its own cache subdirectory. Avoid concurrent writes from multiple instances.

For a clean profile, run the following command and open [port 28765](http://127.0.0.1:28765/) in a new private window.

```sh
VINORA_DATA_DIR="$(mktemp -d)" VINORA_CACHE_DIR="$(mktemp -d)" PORT=28765 python3 -B -m backend.server
```

Vinora asks Finder to move local media to the Trash. If Finder fails, Vinora leaves the file in place.
