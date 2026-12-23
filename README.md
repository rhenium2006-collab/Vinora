# Vinora

Vinora plays local files, cloud music, and online streams in a browser or macOS app. Search across services, build playlists, and edit synced lyrics.

## Quick start

Use Python 3.9 or later. No package installation is required.

```sh
python3 -m backend.server
```

Open [Vinora](http://127.0.0.1:8765/) and choose **Add Folder** or search for a song. On macOS, you can also double-click `Vinora.command`.

English is the default. Choose **Settings → Language** to switch to Simplified Chinese. The player reloads and remembers your choice on this device.

## macOS app

Install Xcode Command Line Tools, then run the following commands.

```sh
bash macos/build_app.sh
open dist/Vinora.app
```

Rebuild after editing the source. The app uses the system Python and listens on port 18765.

## Optional features

- Connect iCloud Drive, WebDAV, or direct audio links.
- Add Spotify credentials in Settings. Some services require an account or limit playback by region.
- Install FFmpeg for additional formats or yt-dlp for YouTube audio.
- Use built-in lyric templates or connect an AI provider. Online searches and translations send content to external services.

## Privacy

Music folders and iCloud scanning are off by default. Credentials are stored in plain text. Keep the local server private and never share your configuration.

| Files | Default location | Override |
| --- | --- | --- |
| Settings and library | `~/Library/Application Support/Vinora` | `VINORA_DATA_DIR` |
| Cache | `~/Library/Caches/Vinora` | `VINORA_CACHE_DIR` |

The app and browser share the library. Each keeps its own preferences and recent plays.

[Example configuration](config.example.json) · [Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md)
