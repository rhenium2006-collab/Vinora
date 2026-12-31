# Changelog

## 1.3.0

### Listening rooms

- Browse album sleeves on the Record Shelf, flip between sides and select a track. Side A holds the first half of the track list, including the extra song on odd-length albums.
- Wind through a cassette in five-second steps. Switch between daylight, dusk and moonlight.
- Watch the CD room speakers respond to ten frequency bands across the left and right channels. Enable mechanical sounds to hear the CD tray.
- Keep speaker shadows steady during disc changes and return records to their original slots after restoring a session.

### Playback and lyrics

- Use the Mac menu bar player to skip tracks, scrub through a song, adjust volume or open the mini player. Its finish follows the current room.
- Drop a timed LRC file into Track or choose a lyric match. Vinora remembers your selection on this device.

### Mac settings

- Check GitHub for new releases from the menu bar. Automatic checks run at launch, at most once a day after a successful check.
- Enable Lock Settings to require device authentication when opening Settings. This protects the interface only and does not encrypt configuration files.

### macOS download

Download `Vinora-1.3.0-arm64.dmg` and drag Vinora into Applications. Requires Apple silicon and macOS 12 or later. The app is ad hoc signed and has not been notarized by Apple.

## 1.2.1

### Lyrics

- Preview search results by title, artist and source before importing lyrics. Canceling a search keeps the current lyrics in place.
- Fine-tune timing for each song, compare the original and adjusted timestamps, and replay a line to check the result. Vinora remembers the offset for each track.
- Improved matching for Bilibili titles that include an English song name. Translation now hides lines that repeat the original.
- Moved the lyric source to the Track panel and simplified the lyric effects menu to four choices.

### Player and startup

- A spinning vinyl record now appears while the Mac app starts. The home screen opens while the local library loads.
- Fixed the large gap between the spectrum and lyrics when the side panel is open.
- Made track and visual controls more compact. Settings fields now follow the background theme.

### macOS download

Download `Vinora-1.2.1-arm64.dmg` and drag Vinora into Applications. Requires Apple silicon and macOS 12 or later. The app is ad hoc signed and has not been notarized by Apple.

## 1.2.0

### Listening rooms

- Choose from five presets — Spectrum, Vinyl, Cassette, CD and Radio. The queue opens by default when you enter the player or switch presets.
- Drag a record, cassette or CD from the queue onto the matching player. Watch the tonearm lift, the cassette door open or the CD tray slide out as you change tracks.
- Adjust the ten-band equalizer with the CD studio’s faders. Live meters show the signal in each frequency band. Double-click a fader to reset it.
- Follow the spectrum on the turntable and cassette deck while the track title and seek bar share a single row.
- Keep a floating mini player on screen while you work on macOS.

### Playback and lyrics

- Improved lyric timing and line wrapping. Bilibili lyric searches now use the song title without treating the uploader as the artist.
- Smoothed transitions between presets and limited 3D rendering to visible queue items.

### macOS download

Download `Vinora-1.2.0-arm64.dmg` and drag Vinora into Applications. Requires Apple silicon and macOS 12 or later. The app is ad hoc signed and has not been notarized by Apple.

## 1.1.0

- Switch languages without reloading the player or clearing unsaved input.
- Run new macOS builds without installing Python or developer tools.
- Get a warning when a music drive is disconnected.
- Keep files in place if Finder cannot move them to the Trash.
- Save library and settings changes atomically with owner-only file access.
