# Vinora

Vinora plays local files, cloud music, and online streams in a browser or macOS app. Search across services, build playlists, and edit synced lyrics.

## Install on macOS

Download the [latest DMG](https://github.com/rhenium2006-collab/Vinora/releases/latest) and drag Vinora into Applications. Vinora 1.2.0 requires Apple silicon and macOS 12 or later. The app bundles its own Python service. It is ad hoc signed and has not been notarized by Apple.

Choose **Add Folder** or search for a song. English is the default. Switch to Simplified Chinese in **Settings → Language**.

## Run in a browser

From the project root, run `python3 -m backend.server` with Python 3.9 or later. Open [Vinora](http://127.0.0.1:8765/). No third-party packages are required for the server.

## Build for Apple silicon

Use Xcode Command Line Tools and an arm64 Python installation compatible with the target macOS version.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r macos/requirements.txt
bash macos/build_app.sh
```

The script builds `dist/Vinora.app` with its own service. Run `bash macos/build_app.sh --dmg` to also create a versioned disk image. Builds are ad hoc signed and not notarized.

## Listening Room

Choose a turntable, cassette deck, radio or CD player. Open **Deck controls & EQ** for the equaliser, finishes and mini player.

- Switch to 45 RPM to increase speed and pitch. Drag the stylus to seek.
- Click the cassette to lift it or put it back. Drag a tape from the right drawer onto the player to play it.
- Drag an item from the queue onto the deck or press a radio preset.

WebGL renders the equipment locally using [Three.js](frontend/js/vendor/Three-LICENSE.txt) r160. A CSS player is available when WebGL is unavailable.

## Optional features

- Connect iCloud Drive, WebDAV, or direct audio links.
- Add Spotify credentials in Settings. Some services require an account or limit playback by region.
- Install FFmpeg for additional formats or yt-dlp for YouTube audio.
- Use built-in lyric templates or connect an AI provider. Online searches and translations send content to external services.

## Privacy

Music folders and iCloud scanning are off by default. The browser and desktop app share a plaintext configuration file with owner-only access. Keep the local server private and never share your configuration.

| Files | Default location | Override |
| --- | --- | --- |
| Settings and library | `~/Library/Application Support/Vinora` | `VINORA_DATA_DIR` |
| Cache | `~/Library/Caches/Vinora` | `VINORA_CACHE_DIR` |

The app and browser share the library but keep separate preferences and recent plays. All [environment overrides](.env.example) are optional. Export them in the shell before launch. Vinora does not load .env files automatically.

[Changelog](CHANGELOG.md) · [MIT License](LICENSE.txt)

[Example configuration](config.example.json) · [Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md)
