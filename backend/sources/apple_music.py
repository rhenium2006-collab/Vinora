import subprocess
import urllib.parse
from .http_client import http_get_json


def _normalize_itunes_item(item: dict) -> dict:
    artwork = item.get("artworkUrl100", "")
    if artwork:
        artwork = artwork.replace("100x100bb", "600x600bb")
    track_id = str(item.get("trackId", ""))
    preview = item.get("previewUrl", "")
    return {
        "id": f"apple_{track_id}",
        "raw_id": track_id,
        "source": "apple",
        "source_label": "Apple Music",
        "title": item.get("trackName", "Unknown"),
        "artist": item.get("artistName", "Unknown Artist"),
        "album": item.get("collectionName", ""),
        "album_id": str(item.get("collectionId") or ""),
        "duration": int(item.get("trackTimeMillis", 0) / 1000),
        "cover": artwork,
        "vip_status": "preview",
        "play_url": f"/api/proxy/audio?source=url&url={urllib.parse.quote(preview)}" if preview else "",
        "external_url": item.get("trackViewUrl", ""),
        "is_preview": True,
        "genre": item.get("primaryGenreName", ""),
    }


def search(query: str, limit: int = 20, country: str = "cn") -> list:
    if not query.strip():
        return []
    params = urllib.parse.urlencode({
        "term": query,
        "media": "music",
        "entity": "song",
        "limit": limit,
        "country": country,
    })
    url = f"https://itunes.apple.com/search?{params}"
    try:
        data = http_get_json(url, timeout=10)
        results = data.get("results", [])
        return [_normalize_itunes_item(item) for item in results if item.get("trackName")]
    except Exception as e:
        print(f"[AppleMusic] search error: {e}")
        return []


def search_albums(query: str, limit: int = 12, country: str = "cn") -> list:
    if not query.strip():
        return []
    url = "https://itunes.apple.com/search?" + urllib.parse.urlencode({
        "term": query, "media": "music", "entity": "album", "limit": limit, "country": country
    })
    try:
        data = http_get_json(url, timeout=10)
        out = []
        for item in data.get("results", []):
            cid = str(item.get("collectionId") or "")
            cover = (item.get("artworkUrl100") or "").replace("100x100bb", "600x600bb")
            out.append({
                "id": f"apple_al_{cid}",
                "album_id": cid,
                "source": "apple",
                "source_label": "Apple Music",
                "title": item.get("collectionName", "Unknown Album"),
                "artist": item.get("artistName", ""),
                "cover": cover,
                "size": item.get("trackCount", 0),
            })
        return out
    except Exception as e:
        print(f"[AppleMusic] search_albums error: {e}")
        return []


def get_album(album_id: str, country: str = "cn") -> dict:
    if not album_id:
        return {"album": {}, "tracks": []}
    url = f"https://itunes.apple.com/lookup?id={urllib.parse.quote(str(album_id))}&entity=song&country={country}"
    try:
        data = http_get_json(url, timeout=10)
        results = data.get("results", [])
        album_info = next((r for r in results if r.get("wrapperType") == "collection"), {})
        songs = [r for r in results if r.get("wrapperType") == "track" and r.get("trackName")]
        cover = album_info.get("artworkUrl100", "").replace("100x100bb", "600x600bb")
        return {
            "album": {
                "title": album_info.get("collectionName", ""),
                "artist": album_info.get("artistName", ""),
                "cover": cover,
                "date": (album_info.get("releaseDate") or "")[:10],
            },
            "tracks": [_normalize_itunes_item(s) for s in songs],
        }
    except Exception as e:
        print(f"[AppleMusic] get_album error: {e}")
        return {"album": {}, "tracks": []}


def get_recommendations(country: str = "cn", limit: int = 20) -> list:
    url = f"https://itunes.apple.com/{country}/rss/topsongs/limit={limit}/json"
    try:
        data = http_get_json(url, timeout=10)
        entries = data.get("feed", {}).get("entry", [])
        tracks = []
        for entry in entries:
            title = entry.get("im:name", {}).get("label", "Unknown")
            artist = entry.get("im:artist", {}).get("label", "Unknown Artist")
            album = entry.get("im:collection", {}).get("im:name", {}).get("label", "")
            images = entry.get("im:image", [])
            cover = images[-1].get("label", "") if images else ""
            if cover:
                cover = cover.replace("170x170bb", "600x600bb")
            raw_id = entry.get("id", {}).get("attributes", {}).get("im:id", "")
            links = entry.get("link", [])
            preview_url = ""
            ext_url = ""
            for lk in links:
                attrs = lk.get("attributes", {})
                if attrs.get("rel") == "enclosure":
                    preview_url = attrs.get("href", "")
                elif attrs.get("rel") == "alternate":
                    ext_url = attrs.get("href", "")
            tracks.append({
                "id": f"apple_{raw_id or title}",
                "raw_id": str(raw_id),
                "source": "apple",
                "source_label": "Apple Music",
                "title": title,
                "artist": artist,
                "album": album,
                "duration": 30,
                "cover": cover,
                "play_url": preview_url,
                "external_url": ext_url,
                "is_preview": bool(preview_url),
                "genre": entry.get("category", {}).get("attributes", {}).get("label", ""),
            })
        return tracks
    except Exception as e:
        print(f"[AppleMusic] recommendations error: {e}")
        return []


def control_music_app(action: str, query: str = "") -> dict:
    """Control local macOS Music.app via AppleScript."""
    scripts = {
        "playpause": 'tell application "Music" to playpause',
        "next": 'tell application "Music" to next track',
        "prev": 'tell application "Music" to previous track',
        "open": 'tell application "Music" to activate',
    }
    if action == "search_play" and query:
        safe_q = query.replace('"', '\\"')
        script = f'''
        tell application "Music"
            activate
            set results to search playlist "Library" for "{safe_q}"
            if (count of results) > 0 then
                play item 1 of results
                return "Playing: " & (name of item 1 of results)
            else
                return "Not found in local Apple Music library"
            end if
        end tell
        '''
    elif action in scripts:
        script = scripts[action]
    else:
        return {"ok": False, "message": "Unsupported action"}

    try:
        res = subprocess.run(
            ["osascript", "-e", script],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode == 0:
            return {"ok": True, "message": res.stdout.strip() or "OK"}
        return {"ok": False, "message": res.stderr.strip()}
    except Exception as e:
        return {"ok": False, "message": str(e)}
