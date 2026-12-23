import base64
import json
import time
import urllib.parse
import urllib.request
from .http_client import DEFAULT_UA, _SSL_CTX, http_get_json

_TOKEN_CACHE = {"key": "", "token": "", "expires_at": 0.0}


def _get_access_token(spotify_cfg: dict) -> str:
    cfg = spotify_cfg or {}
    cid = (cfg.get("client_id") or "").strip()
    csec = (cfg.get("client_secret") or "").strip()
    if not cid or not csec:
        return ""

    cache_key = f"{cid}:{csec}"
    now = time.time()
    if _TOKEN_CACHE["key"] == cache_key and _TOKEN_CACHE["expires_at"] > now + 30:
        return _TOKEN_CACHE["token"]

    auth = base64.b64encode(f"{cid}:{csec}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=b"grant_type=client_credentials",
        headers={
            "Authorization": f"Basic {auth}",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": DEFAULT_UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            token = data.get("access_token", "")
            expires_in = int(data.get("expires_in", 3600))
            if token:
                _TOKEN_CACHE["key"] = cache_key
                _TOKEN_CACHE["token"] = token
                _TOKEN_CACHE["expires_at"] = now + expires_in
                return token
    except Exception as e:
        print(f"[Spotify] token error: {e}")
    return ""


def _normalize_track(item: dict, album_override: dict = None) -> dict:
    tid = str(item.get("id", ""))
    artists = item.get("artists") or []
    artist_name = " / ".join(a.get("name", "") for a in artists if a.get("name")) or "Unknown Artist"
    album = album_override or item.get("album") or {}
    album_name = album.get("name", "")
    album_id = str(album.get("id") or "")
    images = album.get("images") or []
    cover = images[0].get("url", "") if images else ""
    preview = item.get("preview_url") or ""
    duration = int((item.get("duration_ms") or 0) / 1000)

    play_url = (
        f"/api/proxy/audio?source=url&url={urllib.parse.quote(preview)}"
        if preview
        else f"/api/proxy/audio?source=spotify&id={urllib.parse.quote(tid)}"
    )
    return {
        "id": f"spotify_{tid}",
        "raw_id": tid,
        "source": "spotify",
        "source_label": "Spotify",
        "title": item.get("name", "Unknown"),
        "artist": artist_name,
        "album": album_name,
        "album_id": album_id,
        "duration": duration,
        "cover": f"/api/proxy/image?url={urllib.parse.quote(cover)}" if cover else "",
        "popularity": float(item.get("popularity") or 0),
        "play_url": play_url,
        "external_url": item.get("external_urls", {}).get("spotify", ""),
        "is_preview": bool(preview),
    }


def search(query: str, limit: int = 10, spotify_cfg: dict = None) -> list:
    if not query.strip():
        return []
    token = _get_access_token(spotify_cfg)
    if not token:
        return []
    # Spotify Personal / Dev tier caps /v1/search limit at 10
    safe_limit = max(1, min(int(limit or 10), 10))
    url = "https://api.spotify.com/v1/search?" + urllib.parse.urlencode({
        "q": query,
        "type": "track",
        "limit": safe_limit,
    })
    try:
        data = http_get_json(url, headers={"Authorization": f"Bearer {token}"}, timeout=10)
        items = data.get("tracks", {}).get("items", []) or []
        return [_normalize_track(i) for i in items if i.get("id")]
    except Exception as e:
        print(f"[Spotify] search error: {e}")
        return []


def get_recommendations(spotify_cfg: dict = None, limit: int = 10) -> list:
    token = _get_access_token(spotify_cfg)
    if not token:
        return []
    safe_limit = max(1, min(int(limit or 10), 10))
    url = f"https://api.spotify.com/v1/playlists/37i9dQZEVXbMDoHDwVN2tF/tracks?limit={safe_limit}"
    try:
        data = http_get_json(url, headers={"Authorization": f"Bearer {token}"}, timeout=10)
        items = data.get("items", []) or []
        tracks = [i.get("track") for i in items if isinstance(i.get("track"), dict) and i["track"].get("id")]
        if tracks:
            return [_normalize_track(t) for t in tracks[:safe_limit]]
    except Exception as e:
        print(f"[Spotify] playlist recommendations fallback ({e})")
    # Fallback for Personal Web API tier where editorial playlists are restricted
    return search("year:2026", limit=safe_limit, spotify_cfg=spotify_cfg) or search("pop", limit=safe_limit, spotify_cfg=spotify_cfg)


def get_album(album_id: str, spotify_cfg: dict = None) -> dict:
    if not album_id:
        return {"album": {}, "tracks": []}
    token = _get_access_token(spotify_cfg)
    if not token:
        return {"album": {}, "tracks": []}
    url = f"https://api.spotify.com/v1/albums/{urllib.parse.quote(str(album_id))}"
    try:
        al = http_get_json(url, headers={"Authorization": f"Bearer {token}"}, timeout=10)
        images = al.get("images") or []
        cover = images[0].get("url", "") if images else ""
        artists = al.get("artists") or []
        artist_name = " / ".join(a.get("name", "") for a in artists if a.get("name"))
        items = al.get("tracks", {}).get("items", []) or []
        return {
            "album": {
                "title": al.get("name", ""),
                "artist": artist_name,
                "cover": f"/api/proxy/image?url={urllib.parse.quote(cover)}" if cover else "",
                "date": al.get("release_date", ""),
            },
            "tracks": [_normalize_track(t, album_override=al) for t in items if t.get("id")],
        }
    except Exception as e:
        print(f"[Spotify] get_album error: {e}")
        return {"album": {}, "tracks": []}
