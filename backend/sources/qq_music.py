import json
import urllib.parse
from .http_client import http_get_json, http_post_json, http_get_text

QQ_HEADERS = {
    "Referer": "https://y.qq.com/",
    "Origin": "https://y.qq.com",
}

BOARDS = {
    "hot": (26, "QQ音乐热歌榜"),
    "new": (27, "QQ音乐新歌榜"),
    "trend": (4, "QQ音乐流行指数榜"),
}


def _normalize_song(song: dict) -> dict:
    mid = song.get("mid") or song.get("songmid") or ""
    file_info = song.get("file") or {}
    media_mid = file_info.get("media_mid") or song.get("strMediaMid") or mid
    song_id = str(song.get("id") or song.get("songid") or mid)
    title = song.get("name") or song.get("songname") or "Unknown"
    singers = song.get("singer") or []
    artist = " / ".join(s.get("name", "") for s in singers if s.get("name")) or "Unknown Artist"
    album_obj = song.get("album") or {}
    album_name = album_obj.get("name") or song.get("albumname") or ""
    album_mid = album_obj.get("mid") or song.get("albummid") or ""
    cover = (
        f"/api/proxy/image?url={urllib.parse.quote(f'https://y.gtimg.cn/music/photo_new/T002R500x500M000{album_mid}.jpg')}"
        if album_mid
        else ""
    )
    duration = int(song.get("interval") or 0)
    pay = song.get("pay") or {}
    pay_play = pay.get("pay_play") if "pay_play" in pay else pay.get("payplay", 0)
    vip_status = "vip" if int(pay_play or 0) == 1 else "free"
    return {
        "id": f"qq_{mid or song_id}",
        "raw_id": mid or song_id,
        "source": "qq",
        "source_label": "QQ 音乐",
        "title": title,
        "artist": artist,
        "album": album_name,
        "album_id": album_mid,
        "duration": duration,
        "cover": cover,
        "vip_status": vip_status,
        "play_url": f"/api/proxy/audio?source=qq&id={mid}&mmid={media_mid}",
        "external_url": f"https://y.qq.com/n/ryqq/songDetail/{mid}" if mid else "https://y.qq.com/",
        "is_preview": False,
    }


def search(query: str, limit: int = 20, cookie: str = "") -> list:
    if not query.strip():
        return []
    headers = dict(QQ_HEADERS)
    if cookie:
        headers["Cookie"] = cookie

    payload = {
        "comm": {"ct": "19", "cv": "1859", "uin": "0"},
        "req": {
            "method": "DoSearchForQQMusicDesktop",
            "module": "music.search.SearchCgiService",
            "param": {
                "grp": 1,
                "num_per_page": limit,
                "page_num": 1,
                "query": query,
                "search_type": 0,
            },
        },
    }
    try:
        data = http_post_json("https://u.y.qq.com/cgi-bin/musicu.fcg", payload, headers=headers, timeout=10)
        songs = (
            data.get("req", {})
            .get("data", {})
            .get("body", {})
            .get("song", {})
            .get("list", [])
        )
        if songs:
            return [_normalize_song(s) for s in songs]
    except Exception as e:
        print(f"[QQMusic] search error: {e}")

    # Fallback legacy QQ search endpoint
    try:
        fb_url = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp?" + urllib.parse.urlencode({
            "w": query, "format": "json", "p": 1, "n": limit, "cr": 1
        })
        data = http_get_json(fb_url, headers=headers, timeout=10)
        songs = data.get("data", {}).get("song", {}).get("list", []) or []
        return [_normalize_song(s) for s in songs]
    except Exception as e:
        print(f"[QQMusic] fallback search error: {e}")
        return []


def search_albums(query: str, limit: int = 12, cookie: str = "") -> list:
    if not query.strip():
        return []
    headers = dict(QQ_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    payload = {
        "comm": {"ct": "19", "cv": "1859", "uin": "0"},
        "req": {
            "method": "DoSearchForQQMusicDesktop",
            "module": "music.search.SearchCgiService",
            "param": {
                "grp": 1,
                "num_per_page": limit,
                "page_num": 1,
                "query": query,
                "search_type": 2,
            },
        },
    }
    try:
        data = http_post_json("https://u.y.qq.com/cgi-bin/musicu.fcg", payload, headers=headers, timeout=10)
        albums = data.get("req", {}).get("data", {}).get("body", {}).get("album", {}).get("list", []) or []
        out = []
        for al in albums:
            amid = al.get("albumMID") or al.get("albumMid") or ""
            cover = f"/api/proxy/image?url={urllib.parse.quote(f'https://y.gtimg.cn/music/photo_new/T002R500x500M000{amid}.jpg')}" if amid else ""
            out.append({
                "id": f"qq_al_{amid}",
                "album_id": amid,
                "source": "qq",
                "source_label": "QQ 音乐",
                "title": al.get("albumName", "Unknown Album"),
                "artist": al.get("singerName", ""),
                "cover": cover,
                "size": al.get("song_count", 0),
            })
        return out
    except Exception as e:
        print(f"[QQMusic] search_albums error: {e}")
        return []


def get_recommendations(board: str = "hot", limit: int = 25, cookie: str = "") -> list:
    top_id, _ = BOARDS.get(board, BOARDS["hot"])
    headers = dict(QQ_HEADERS)
    if cookie:
        headers["Cookie"] = cookie

    payload = {
        "comm": {"ct": 24, "cv": 0},
        "toplist": {
            "module": "musicToplist.ToplistInfoServer",
            "method": "GetDetail",
            "param": {"topId": top_id, "offset": 0, "num": limit},
        },
    }
    try:
        data = http_post_json("https://u.y.qq.com/cgi-bin/musicu.fcg", payload, headers=headers, timeout=10)
        songs = data.get("toplist", {}).get("data", {}).get("songInfoList", []) or []
        return [_normalize_song(s) for s in songs[:limit]]
    except Exception as e:
        print(f"[QQMusic] recommendations error: {e}")
        return []


def get_song_urls(song_mid: str, media_mid: str = "", cookie: str = "") -> list:
    if not song_mid:
        return []
    import re
    headers = dict(QQ_HEADERS)
    uin = "0"
    if cookie:
        headers["Cookie"] = cookie
        m = re.search(r"(?:^|;\s*)(?:uin|p_uin|wxuin)=[o0]*([1-9]\d+)", cookie)
        if m:
            uin = m.group(1)

    mmid = media_mid or song_mid
    # Batch M500 MP3, C400 M4A, and default in a single musicu.fcg roundtrip for speed
    payload = {
        "comm": {"uin": uin, "format": "json", "ct": 24, "cv": 0},
        "req_mp3": {
            "module": "vkey.GetVkeyServer",
            "method": "CgiGetVkey",
            "param": {
                "guid": "1429839143",
                "songmid": [song_mid],
                "filename": [f"M500{mmid}.mp3"],
                "songtype": [0],
                "uin": uin,
                "loginflag": 1,
                "platform": "20",
            },
        },
        "req_m4a": {
            "module": "vkey.GetVkeyServer",
            "method": "CgiGetVkey",
            "param": {
                "guid": "1429839143",
                "songmid": [song_mid],
                "filename": [f"C400{mmid}.m4a"],
                "songtype": [0],
                "uin": uin,
                "loginflag": 1,
                "platform": "20",
            },
        },
        "req_def": {
            "module": "vkey.GetVkeyServer",
            "method": "CgiGetVkey",
            "param": {
                "guid": "1429839143",
                "songmid": [song_mid],
                "songtype": [0],
                "uin": uin,
                "loginflag": 1,
                "platform": "20",
            },
        },
    }

    urls = []
    seen = set()
    try:
        data = http_post_json("https://u.y.qq.com/cgi-bin/musicu.fcg", payload, headers=headers, timeout=8)
        for key in ("req_mp3", "req_m4a", "req_def"):
            block = data.get(key, {}).get("data", {})
            midurlinfo = block.get("midurlinfo", [])
            sips = block.get("sip", []) or ["https://ws.stream.qqmusic.qq.com/"]
            if midurlinfo and midurlinfo[0].get("purl"):
                purl = midurlinfo[0]["purl"]
                for sip in sips:
                    full = (sip or "https://ws.stream.qqmusic.qq.com/") + purl
                    if full not in seen:
                        seen.add(full)
                        urls.append(full)
    except Exception as e:
        print(f"[QQMusic] get_song_urls error: {e}")
    return urls


def get_album(album_mid: str, cookie: str = "") -> dict:
    if not album_mid:
        return {"album": {}, "tracks": []}
    headers = dict(QQ_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    url = (
        "https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_info_cp.fcg?"
        + urllib.parse.urlencode({"albummid": album_mid, "format": "json"})
    )
    try:
        data = http_get_json(url, headers=headers, timeout=10)
        d = data.get("data") or {}
        songs = d.get("list") or []
        cover = f"/api/proxy/image?url={urllib.parse.quote(f'https://y.gtimg.cn/music/photo_new/T002R500x500M000{album_mid}.jpg')}"
        return {
            "album": {
                "title": d.get("name", ""),
                "artist": d.get("singername", ""),
                "cover": cover,
                "date": d.get("aDate", ""),
                "desc": d.get("desc", ""),
            },
            "tracks": [_normalize_song(s) for s in songs],
        }
    except Exception as e:
        print(f"[QQMusic] get_album error: {e}")
        return {"album": {}, "tracks": []}


def get_lyrics(song_mid: str, cookie: str = "") -> dict:
    if not song_mid:
        return {"source": "qq", "lrc": "", "tlyric": ""}
    headers = dict(QQ_HEADERS)
    if cookie:
        headers["Cookie"] = cookie
    url = (
        "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?"
        + urllib.parse.urlencode({
            "songmid": song_mid,
            "format": "json",
            "nobase64": 1,
            "g_tk": 5381,
        })
    )
    try:
        text = http_get_text(url, headers=headers, timeout=10)
        # Handle optional JSONP wrapper
        text = text.strip()
        if text.startswith("MusicJsonCallback(") and text.endswith(")"):
            text = text[len("MusicJsonCallback("):-1]
        data = json.loads(text)
        return {
            "source": "qq",
            "lrc": data.get("lyric", ""),
            "tlyric": data.get("trans", ""),
        }
    except Exception as e:
        print(f"[QQMusic] lyrics error: {e}")
        return {"source": "qq", "lrc": "", "tlyric": ""}
