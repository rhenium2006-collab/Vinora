import json
import re
import shutil
import ssl
import subprocess
import urllib.parse
import urllib.request
from .http_client import DEFAULT_UA

_SSL_CTX = ssl.create_default_context()
_YT_HEADERS = {
    "User-Agent": DEFAULT_UA,
    "Accept-Language": "en-US,en;q=0.9",
}


def _parse_duration(dur_str: str) -> int:
    s = str(dur_str or "").strip()
    if not s or ":" not in s:
        return 0
    parts = [int(p) for p in s.split(":") if p.isdigit()]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return 0


def _extract_video_renderers(obj, out: list):
    if isinstance(obj, dict):
        if "videoRenderer" in obj:
            out.append(obj["videoRenderer"])
            return
        for v in obj.values():
            _extract_video_renderers(v, out)
    elif isinstance(obj, list):
        for item in obj:
            _extract_video_renderers(item, out)


def _normalize_renderer(vr: dict) -> dict:
    vid = vr.get("videoId") or ""
    title_runs = vr.get("title", {}).get("runs") or []
    title = "".join(r.get("text", "") for r in title_runs) or vr.get("title", {}).get("simpleText", "Unknown")
    owner_runs = vr.get("ownerText", {}).get("runs") or vr.get("longBylineText", {}).get("runs") or []
    artist = "".join(r.get("text", "") for r in owner_runs) or "YouTube"
    thumbs = vr.get("thumbnail", {}).get("thumbnails") or []
    cover = thumbs[-1].get("url", "") if thumbs else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
    dur_text = vr.get("lengthText", {}).get("simpleText", "")
    return {
        "id": f"yt_{vid}",
        "raw_id": vid,
        "source": "youtube",
        "source_label": "YouTube",
        "title": title,
        "artist": artist,
        "album": "YouTube Music",
        "duration": _parse_duration(dur_text),
        "cover": f"/api/proxy/image?url={urllib.parse.quote(cover)}" if cover else "",
        "vip_status": "free",
        "play_url": f"/api/proxy/audio?source=youtube&id={urllib.parse.quote(vid)}",
        "external_url": f"https://www.youtube.com/watch?v={vid}",
        "is_preview": False,
    }


NON_MUSIC_KW = ("攻略", "教程", "解说", "实况", "评测", "开箱", "模组", "mod", "tutorial", "walkthrough", "gameplay", "review")


def search(query: str, limit: int = 12) -> list:
    if not query.strip():
        return []
    q_low = query.lower()
    music_query = query if any(k in q_low for k in ("music", "ost", "song", "mv", "歌", "音乐", "曲")) else f"{query} music"
    url = "https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": music_query})
    try:
        req = urllib.request.Request(url, headers=_YT_HEADERS)
        with urllib.request.urlopen(req, timeout=4.5, context=_SSL_CTX) as r:
            html = r.read().decode("utf-8", errors="replace")
        m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
        if not m:
            return []
        data = json.loads(m.group(1))
        renderers = []
        _extract_video_renderers(data, renderers)
        seen = set()
        tracks = []
        for vr in renderers:
            vid = vr.get("videoId")
            if not vid or vid in seen:
                continue
            seen.add(vid)
            item = _normalize_renderer(vr)
            t_low = item["title"].lower()
            if item["duration"] > 900 or any(kw in t_low for kw in NON_MUSIC_KW):
                continue
            tracks.append(item)
            if len(tracks) >= limit:
                break
        return tracks
    except Exception as e:
        print(f"[YouTube] search error: {e}")
        return []


def get_recommendations(limit: int = 16) -> list:
    return search("official music video 2026", limit=limit)


def get_audio_url(video_id: str) -> str:
    """Use yt-dlp if installed on the user's Mac to extract direct audio stream."""
    ytdlp = shutil.which("yt-dlp") or shutil.which("youtube-dl")
    if not ytdlp or not video_id:
        return ""
    try:
        res = subprocess.run(
            [ytdlp, "-f", "bestaudio[ext=m4a]/bestaudio", "-g", f"https://www.youtube.com/watch?v={video_id}"],
            capture_output=True, text=True, timeout=6
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip().splitlines()[0]
    except Exception:
        pass
    return ""
