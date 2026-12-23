import mimetypes
import re
import ssl
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from backend.sources import apple_music, local_music, netease, qq_music
from backend.sources.http_client import DEFAULT_UA


_SSL_CTX = ssl.create_default_context()
AUDIO_URL_CACHE = {}  # key -> (expire_ts, [urls])


def _guess_audio_mime(path_or_url: str) -> str:
    lower = path_or_url.lower().split("?")[0]
    if lower.endswith(".mp3"):
        return "audio/mpeg"
    if lower.endswith(".m4a") or lower.endswith(".aac"):
        return "audio/mp4"
    if lower.endswith(".flac"):
        return "audio/flac"
    if lower.endswith(".wav"):
        return "audio/wav"
    if lower.endswith(".ogg"):
        return "audio/ogg"
    if lower.endswith(".aiff"):
        return "audio/aiff"
    if lower.endswith(".mp4") or lower.endswith(".m4v"):
        return "video/mp4"
    if lower.endswith(".mov"):
        return "video/quicktime"
    if lower.endswith(".webm"):
        return "video/webm"
    if lower.endswith(".mkv"):
        return "video/x-matroska"
    mime, _ = mimetypes.guess_type(lower)
    return mime or "audio/mpeg"


def stream_local_file(handler, file_path: str, allowed_exts=None):
    if not file_path:
        handler.send_error(400, "Missing path")
        return
    exts = allowed_exts or local_music.AUDIO_EXTS
    p = Path(file_path)
    if not p.exists() or not p.is_file() or p.suffix.lower() not in exts:
        handler.send_error(404, "Media file not found")
        return
    size = p.stat().st_size
    mime = _guess_audio_mime(str(p))
    range_header = handler.headers.get("Range")

    start = 0
    end = size - 1
    status = 200

    if range_header and range_header.startswith("bytes="):
        spec = range_header[6:].split(",")[0].strip()
        parts = spec.split("-")
        if parts[0]:
            start = int(parts[0])
        if len(parts) > 1 and parts[1]:
            end = min(int(parts[1]), size - 1)
        if start > end or start >= size:
            handler.send_error(416, "Requested Range Not Satisfiable")
            return
        status = 206

    length = end - start + 1
    handler.send_response(status)
    handler.send_header("Content-Type", mime)
    handler.send_header("Accept-Ranges", "bytes")
    handler.send_header("Content-Length", str(length))
    if status == 206:
        handler.send_header("Content-Range", f"bytes {start}-{end}/{size}")
    handler.end_headers()

    with open(p, "rb") as f:
        f.seek(start)
        remaining = length
        while remaining > 0:
            chunk = f.read(min(65536, remaining))
            if not chunk:
                break
            try:
                handler.wfile.write(chunk)
            except BrokenPipeError:
                break
            remaining -= len(chunk)


def fallback_play(handler, title: str, artist: str, skip: str, cookies: dict, country: str = "cn") -> bool:
    clean_artist = re.sub(r"\s*[\(（].*?[\)）]", "", artist or "").strip()
    q = f"{title} {clean_artist}".strip()
    if not q:
        return False

    fb_cache_key = f"fb:{skip}:{q}"
    now = time.time()
    cached = AUDIO_URL_CACHE.get(fb_cache_key)
    if cached and cached[0] > now:
        for u, hdrs in cached[1]:
            if proxy_remote_audio(handler, u, hdrs):
                return True

    # Search NetEase, QQ, and Apple (current + US) in parallel for fast fallback
    candidates = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        f_ne = pool.submit(netease.search, q, 2, cookies.get("netease", "")) if skip != "netease" else None
        f_qq = pool.submit(qq_music.search, q, 2, cookies.get("qq", "")) if skip != "qq" else None
        f_am_cn = pool.submit(apple_music.search, q, 2, country)
        f_am_us = pool.submit(apple_music.search, q, 2, "us") if country != "us" else None

        if f_ne:
            try:
                for s in f_ne.result(timeout=5):
                    candidates.append((f"https://music.163.com/song/media/outer/url?id={urllib.parse.quote(s['raw_id'])}.mp3", {"Referer": "https://music.163.com/"}))
            except Exception:
                pass
        if f_qq:
            try:
                for s in f_qq.result(timeout=5):
                    for u in qq_music.get_song_urls(s["raw_id"], cookie=cookies.get("qq", "")):
                        candidates.append((u, {"Referer": "https://y.qq.com/"}))
            except Exception:
                pass
        for f_am in (f_am_cn, f_am_us):
            if not f_am:
                continue
            try:
                for s in f_am.result(timeout=5):
                    raw_play = s.get("play_url", "")
                    if "url=" in raw_play:
                        candidates.append((urllib.parse.unquote(raw_play.split("url=", 1)[1]), {}))
            except Exception:
                pass

    for u, hdrs in candidates:
        if proxy_remote_audio(handler, u, hdrs):
            AUDIO_URL_CACHE[fb_cache_key] = (now + 600, [(u, hdrs)])
            return True
    return False


def proxy_remote_audio(handler, target_url: str, extra_headers: dict = None) -> bool:
    if not target_url or not target_url.startswith(("http://", "https://")):
        return False
    headers = {"User-Agent": DEFAULT_UA}
    if extra_headers:
        headers.update(extra_headers)
    if handler.headers.get("Range"):
        headers["Range"] = handler.headers["Range"]

    req = urllib.request.Request(target_url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=5, context=_SSL_CTX) as resp:
            # NetEase redirects to /404 if VIP-only
            if "music.163.com/404" in resp.geturl():
                return False
            status = resp.status
            ctype = resp.headers.get("Content-Type") or _guess_audio_mime(resp.geturl())
            if "text/html" in ctype.lower() or "application/json" in ctype.lower():
                return False
            clen = resp.headers.get("Content-Length")
            crange = resp.headers.get("Content-Range")
            handler.send_response(status)
            handler.send_header("Content-Type", ctype)
            handler.send_header("Accept-Ranges", "bytes")
            if clen:
                handler.send_header("Content-Length", clen)
            if crange:
                handler.send_header("Content-Range", crange)
            handler.send_header("Cache-Control", "no-store")
            handler.end_headers()
            while True:
                chunk = resp.read(65536)
                if not chunk:
                    break
                try:
                    handler.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
            return True
    except Exception:
        return False


def proxy_image(handler, img_url: str):
    if not img_url or not img_url.startswith(("http://", "https://")):
        handler.send_error(400, "Invalid image URL")
        return
    headers = {"User-Agent": DEFAULT_UA}
    if "126.net" in img_url or "163.com" in img_url:
        headers["Referer"] = "https://music.163.com/"
    elif "gtimg.cn" in img_url or "qq.com" in img_url:
        headers["Referer"] = "https://y.qq.com/"
    req = urllib.request.Request(img_url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            data = resp.read()
            ctype = resp.headers.get("Content-Type") or "image/jpeg"
            handler.send_response(200)
            handler.send_header("Content-Type", ctype)
            handler.send_header("Content-Length", str(len(data)))
            handler.send_header("Cache-Control", "public, max-age=86400")
            handler.end_headers()
            handler.wfile.write(data)
    except Exception as e:
        handler.send_error(502, f"Image proxy error: {e}")
