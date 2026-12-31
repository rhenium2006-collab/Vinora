![Vinora](docs/banner.svg)

<p align="center">
  <a href="https://github.com/rhenium2006-collab/Vinora/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/rhenium2006-collab/Vinora?color=f48e65"></a>
  <img alt="Release downloads" src="https://img.shields.io/github/downloads/rhenium2006-collab/Vinora/total?color=6798ad">
  <a href="LICENSE.txt"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-e7ac63"></a>
</p>

<p align="center">
  <strong>One music library. Five ways to listen.</strong><br>
  A music player for macOS and the browser with hands-on controls and synced lyrics.
</p>

<p align="center">
  <a href="https://github.com/rhenium2006-collab/Vinora/releases/latest"><strong>Download for Mac</strong></a>
  &nbsp; · &nbsp; <a href="#listening-rooms">Explore the rooms</a>
  &nbsp; · &nbsp; <a href="#quick-start">Quick start</a>
  &nbsp; · &nbsp; <a href="CHANGELOG.md">Release notes</a>
</p>

![Vinora’s CD studio with seven speakers, album artwork and two banks of equalizer faders](docs/screenshots/cd.jpg)

**CD Studio** · Pull down the bass or bring a voice forward with the ten-band equalizer. The meters above the faders follow each frequency band in real time. Double-click a fader to reset it.

## From the shelf to the turntable

[Watch the 30-second silent tour](docs/vinora.mp4) · Vinora 1.3.0

![Record Shelf with illustrated sleeves and a track list](docs/screenshots/shelf.jpg)

Browse with the arrow keys, pull out an album and flip to Side B. Each side holds half the tracks in list order, with the extra track on Side A. Select a song to start playing. In the room, try dusk lighting and watch the speaker cones move with the bass.

## Listening rooms

Open **Listening Room** and use the switch at the top to hear the same track on a different deck. Try dragging a record, cassette or CD from the queue onto its player.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/vinyl.jpg"><img src="docs/screenshots/vinyl.jpg" alt="Wooden turntable with a tonearm, synced lyrics and a record queue"></a>
      <p><strong>Vinyl</strong><br>Drag the stylus to find a passage. Switch from 33⅓ to 45 RPM to raise the speed and pitch together.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/tape.jpg"><img src="docs/screenshots/tape.jpg" alt="Cassette deck with a turquoise spectrum display and a lyric screen"></a>
      <p><strong>Cassette</strong><br>Click the tape to lift it out, then drop in another. Watch the reels turn above the live spectrum.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/radio.jpg"><img src="docs/screenshots/radio.jpg" alt="Radio with an amber tuning scale and lyrics between the speaker grilles"></a>
      <p><strong>Radio</strong><br>Scroll the illuminated dial to tune through the queue. Hold Shift for finer control or jump to a preset.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/classic.jpg"><img src="docs/screenshots/classic.jpg" alt="A particle spectrum around the cover beside scrolling lyrics"></a>
      <p><strong>Spectrum</strong><br>Frame the cover with moving particles or a ring of light. Adjust the color, glow and motion as the song plays.</p>
    </td>
  </tr>
</table>

### Watch the cassette deck change tracks

<p align="center">
  <img src="docs/screenshots/cassette-swap.gif" width="648" alt="The deck ejects After the Rain, returns it to the first slot and loads Low Tide from the fifth slot.">
</p>

Select a song in the queue and the deck puts the old tape back in its slot before loading the next one. To change tapes by hand, drag a cassette from the rack onto the deck.

## Library and lyrics

![Vinora’s local library with album art, folder navigation and a persistent playback bar](docs/screenshots/library.jpg)

- **Bring your music together.** Browse local folders, connect iCloud Drive or WebDAV, and open direct audio links. Save favorites and build playlists across sources.
- **Find the right recording.** Search by title and artist, preview lyric matches and import the version you want. Adjust the timing in tenths of a second and replay a line to check it.
- **Keep the music in reach.** On macOS, open the mini player from the deck controls to keep playback controls above your other windows.

## Quick start

### macOS

1. Download the [latest DMG](https://github.com/rhenium2006-collab/Vinora/releases/latest) and drag Vinora into Applications.
2. Open Vinora and choose **Add Folder** or search for a song.
3. Start playback and open **Listening Room**.

The Mac build requires **Apple silicon and macOS 12 or later**. It includes its own Python service. The app is ad hoc signed and has not been notarized by Apple.

English is the default. Switch to Simplified Chinese in **Settings → Language**.

### Browser

With Python 3.9 or later, run the following command from the project root and open [Vinora on localhost](http://127.0.0.1:8765/). The server requires no third-party packages.

```sh
python3 -m backend.server
```

<details>
<summary><strong>Build the macOS app</strong></summary>

Install Xcode Command Line Tools and use an arm64 Python installation compatible with your target macOS version.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r macos/requirements.txt
bash macos/build_app.sh
```

The build creates `dist/Vinora.app`. Run `bash macos/build_app.sh --dmg` to also create a versioned disk image.

Vinora renders the equipment locally with [Three.js](frontend/js/vendor/Three-LICENSE.txt) r160 and uses a CSS player when WebGL is unavailable.

</details>

<details>
<summary><strong>Optional services and formats</strong></summary>

- Add Spotify credentials in Settings. Some services require an account or limit playback by region.
- Install FFmpeg for additional formats or yt-dlp for YouTube audio.
- Use built-in lyric templates or connect an AI provider in Settings.

</details>

## Privacy and storage

Music folder and iCloud scanning are off by default. Online searches and translations send content to external services. Vinora stores settings in a plaintext file with owner-only access. Keep the local server private and never share your configuration.

| Data | Default location | Override |
| --- | --- | --- |
| Settings and library | `~/Library/Application Support/Vinora` | `VINORA_DATA_DIR` |
| Cache | `~/Library/Caches/Vinora` | `VINORA_CACHE_DIR` |

The app and browser share the library but keep separate preferences and recent plays. Export any [environment overrides](.env.example) in the shell before launch. Vinora does not load `.env` files automatically.

---

[Architecture](docs/architecture.md) · [Example configuration](config.example.json) · [Contributing](CONTRIBUTING.md) · [MIT License](LICENSE.txt)
