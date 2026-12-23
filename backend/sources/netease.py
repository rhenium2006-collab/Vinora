import urllib.parse
from .http_client import http_get_json

NETEASE_HEADERS = {
    "Referer": "https://music.163.com/",
    "Origin": "https://music.163.com",
}

BOARDS = {
    "hot": ("3778678", "网易云热歌榜"),
    "new": ("3779629", "网易云新歌榜"),
    "soar": ("19723756", "网易云飙升榜"),
    "original": ("2884035", "网易云原创榜"),
}


def _normalize_song(song: dict) -> dict:
    song_id = str(song.get("id", ""))
    artists = song.get("artists") or song.get("ar") or []
    artist_name = " / ".join(a.get("name", "") for a in artists if a.get("name")) or "Unknown Artist"
    album = song.get("album") or song.get("al") or {}
    album_name = album.get("name", "")
    album_id = str(album.get("id") or "")
    cover = album.get("picUrl", "")
    if cover:
        cover_https = cover.replace("http://", "https://")
        cover = f"/api/proxy/image?url={urllib.parse.quote(cover_https + '?param=500y500')}"
    duration_ms = song.get("duration") or song.get("dt") or 0
    fee = song.get("fee")
    vip_status = "vip" if fee == 1 else ("paid" if fee == 4 else "free")
    return {
        "id": f"netease_{song_id}",
        "raw_id": song_id,
        "source": "netease",
        "source_label": "网易云音乐",
        "title": song.get("name", "Unknown"),
        "artist": artist_name,
        "album": album_name,
        "album_id": album_id,
        "duration": int(duration_ms / 1000),
        "cover": cover,
        "popularity": float(song.get("pop") or 0),
        "vip_status": vip_status,
        "play_url": f"/api/proxy/audio?source=netease&id={song_id}",
        "external_url": f"https://music.163.com/#/song?id={song_id}",
        "is_preview": False,
    }


def search(query: str, limit: int = 20, cookie: str = "") -> list:
    if not query.strip():
        return []
    headers = dict(NETEASE_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    for endpoint in (
        "https://music.163.com/api/search/get/web?" + urllib.parse.urlencode({"s": query, "type": 1, "limit": limit, "offset": 0}),
        "https://music.163.com/api/cloudsearch/pc?" + urllib.parse.urlencode({"s": query, "type": 1, "limit": limit, "offset": 0}),
    ):
        try:
            data = http_get_json(endpoint, headers=headers, timeout=10)
            if not isinstance(data, dict):
                continue
            res_obj = data.get("result")
            if not isinstance(res_obj, dict):
                continue
            songs = res_obj.get("songs") or []
            if songs:
                return [_normalize_song(s) for s in songs]
        except Exception as e:
            print(f"[NetEase] search error ({endpoint}): {e}")
    return []


def search_albums(query: str, limit: int = 12, cookie: str = "") -> list:
    if not query.strip():
        return []
    headers = dict(NETEASE_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    url = "https://music.163.com/api/cloudsearch/pc?" + urllib.parse.urlencode({"s": query, "type": 10, "limit": limit, "offset": 0})
    try:
        data = http_get_json(url, headers=headers, timeout=10)
        albums = (data.get("result") or {}).get("albums") or []
        out = []
        for al in albums:
            aid = str(al.get("id") or "")
            cover = al.get("picUrl", "")
            if cover:
                cover = f"/api/proxy/image?url={urllib.parse.quote(cover.replace('http://', 'https://') + '?param=500y500')}"
            artists = al.get("artists") or []
            artist_name = " / ".join(a.get("name", "") for a in artists if a.get("name")) or al.get("artist", {}).get("name", "")
            out.append({
                "id": f"netease_al_{aid}",
                "album_id": aid,
                "source": "netease",
                "source_label": "网易云音乐",
                "title": al.get("name", "Unknown Album"),
                "artist": artist_name,
                "cover": cover,
                "size": al.get("size", 0),
            })
        return out
    except Exception as e:
        print(f"[NetEase] search_albums error: {e}")
        return []


def get_recommendations(board: str = "hot", limit: int = 25, cookie: str = "") -> list:
    playlist_id, _ = BOARDS.get(board, BOARDS["hot"])
    headers = dict(NETEASE_HEADERS)
    if cookie:
        headers["Cookie"] = cookie

    for endpoint in (
        f"https://music.163.com/api/v6/playlist/detail?id={playlist_id}&n={limit}",
        f"https://music.163.com/api/playlist/detail?id={playlist_id}",
    ):
        try:
            data = http_get_json(endpoint, headers=headers, timeout=10)
            pl = data.get("playlist") or data.get("result") or {}
            tracks = pl.get("tracks") or []
            if tracks:
                return [_normalize_song(t) for t in tracks[:limit]]
        except Exception as e:
            print(f"[NetEase] recommendations error ({endpoint}): {e}")
    return []


def get_album(album_id: str, cookie: str = "") -> dict:
    if not album_id:
        return {"album": {}, "tracks": []}
    url = f"https://music.163.com/api/v1/album/{urllib.parse.quote(str(album_id))}"
    headers = dict(NETEASE_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    try:
        data = http_get_json(url, headers=headers, timeout=10)
        al = data.get("album") or {}
        songs = data.get("songs") or []
        cover = al.get("picUrl", "")
        if cover:
            cover = f"/api/proxy/image?url={urllib.parse.quote(cover.replace('http://', 'https://') + '?param=500y500')}"
        artists = al.get("artists") or []
        artist_name = " / ".join(a.get("name", "") for a in artists if a.get("name")) or al.get("artist", {}).get("name", "")
        return {
            "album": {
                "title": al.get("name", ""),
                "artist": artist_name,
                "cover": cover,
                "desc": al.get("description", ""),
            },
            "tracks": [_normalize_song(s) for s in songs],
        }
    except Exception as e:
        print(f"[NetEase] get_album error: {e}")
        return {"album": {}, "tracks": []}


def get_lyrics(song_id: str, cookie: str = "") -> dict:
    url = f"https://music.163.com/api/song/lyric?id={urllib.parse.quote(str(song_id))}&lv=1&kv=1&tv=-1"
    headers = dict(NETEASE_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    try:
        data = http_get_json(url, headers=headers, timeout=10)
        lrc = data.get("lrc", {}).get("lyric", "")
        tlrc = data.get("tlyric", {}).get("lyric", "")
        return {
            "source": "netease",
            "lrc": lrc,
            "tlyric": tlrc,
        }
    except Exception as e:
        print(f"[NetEase] lyrics error: {e}")
        return {"source": "netease", "lrc": "", "tlyric": ""}
