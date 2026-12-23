# Vinora

Vinora plays local files, cloud music, and online streams in a browser or macOS app. Search across services, build playlists, and edit synced lyrics.

## Install on macOS

Download the [latest DMG](https://github.com/rhenium2006-collab/Vinora/releases/latest) and drag Vinora into Applications. Version 1.0.0 requires Apple silicon, macOS 12 or later, and Xcode Command Line Tools. It is not notarized.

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

The script bundles the service into `dist/Vinora.app` and creates `dist/Vinora-<version>-arm64.dmg` from that app. Builds are ad hoc signed and not notarized.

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
