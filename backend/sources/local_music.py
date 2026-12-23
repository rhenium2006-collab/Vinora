import hashlib
import json
import os
import re
import shutil
import ssl
import struct
import subprocess
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from backend import config

AUDIO_EXTS = {
    ".mp3", ".m4a", ".flac", ".wav", ".aac", ".ogg",
    ".aiff", ".aif", ".alac", ".caf", ".wma", ".ape", ".opus", ".wv",
}
VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"}
SKIP_DIR_NAMES = {"Audio Music Apps", "GarageBand", "Logic", ".Trash"}
_SCAN_CACHE = {}  # tuple(folders) -> (expire_ts, tracks)
SKIP_DIR_SUFFIXES = (".musiclibrary", ".photolibrary", ".app", ".band")


def _track_id_for_path(path_str: str) -> str:
    h = hashlib.md5(path_str.encode("utf-8")).hexdigest()[:12]
    return f"local_{h}"


def _parse_filename(stem: str) -> tuple:
    cleaned = re.sub(r"^\d+[\.\-\s]+", "", stem).strip()
    if " - " in cleaned:
        parts = cleaned.split(" - ", 1)
        return parts[1].strip(), parts[0].strip()
    return cleaned or stem, "本地音乐"


def _get_duration_afinfo(file_path: str) -> int:
    try:
        res = subprocess.run(["afinfo", file_path], capture_output=True, text=True, timeout=2)
        m = re.search(r"estimated duration:\s*([\d\.]+)\s*sec", res.stdout)
        if m:
            return int(float(m.group(1)))
    except Exception:
        pass
    return 0


def _get_ogg_duration(file_path: str) -> int:
    """Fast pure-Python OGG Vorbis duration reader from header sample_rate & last page granule."""
    try:
        with open(file_path, "rb") as f:
            head = f.read(256)
            idx = head.find(b"\x01vorbis")
            if idx == -1 or idx + 16 > len(head):
                return 0
            sample_rate = struct.unpack("<I", head[idx + 12:idx + 16])[0]
            if sample_rate <= 0:
                return 0
            f.seek(0, os.SEEK_END)
            size = f.tell()
            tail_size = min(size, 65536)
            f.seek(size - tail_size)
            tail = f.read(tail_size)
            pos = tail.rfind(b"OggS")
            while pos != -1:
                if pos + 14 <= len(tail):
                    granule = struct.unpack("<q", tail[pos + 6:pos + 14])[0]
                    if granule > 0:
                        return int(granule / sample_rate)
                pos = tail.rfind(b"OggS", 0, pos)
    except Exception:
        pass
    return 0


def _get_duration_fast(file_path: str) -> int:
    ext = Path(file_path).suffix.lower()
    if ext == ".ogg":
        d = _get_ogg_duration(file_path)
        if d > 0:
            return d
    return _get_duration_afinfo(file_path)


def _load_duration_cache() -> dict:
    try:
        p = config.CACHE_DIR / "duration_cache.json"
        if not p.exists():
            return {}
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _save_duration_cache(cache: dict):
    try:
        config.ensure_data_dir()
        (config.CACHE_DIR / "duration_cache.json").write_text(
            json.dumps(cache, ensure_ascii=False), encoding="utf-8"
        )
    except Exception:
        pass


def scan_folders(folders: list, max_files: int = 800, force_rescan: bool = False) -> list:
    cache_key = (tuple(folders or []), max_files)
    now = time.time()
    if not force_rescan:
        cached = _SCAN_CACHE.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]
    overrides = config.load_overrides()
    dur_cache = _load_duration_cache()
    dur_dirty = False
    tracks = []
    seen = set()
    to_probe = []

    for folder in folders:
        if not folder:
            continue
        root = Path(os.path.expanduser(folder))
        if not root.exists() or not root.is_dir():
            continue
        for dirpath, dirnames, filenames in os.walk(root):
            # Prune heavy macOS bundle folders for fast scanning
            dirnames[:] = [
                d for d in dirnames
                if d not in SKIP_DIR_NAMES and not d.endswith(SKIP_DIR_SUFFIXES) and not d.startswith(".")
            ]
            for fname in sorted(filenames):
                if len(tracks) >= max_files:
                    break
                ext = Path(fname).suffix.lower()
                is_video = ext in VIDEO_EXTS
                if ext not in AUDIO_EXTS and not is_video:
                    continue
                full_path = str(Path(dirpath) / fname)
                if full_path in seen:
                    continue
                seen.add(full_path)

                stem = Path(fname).stem
                default_title, default_artist = _parse_filename(stem)
                default_album = Path(dirpath).name
                tid = _track_id_for_path(full_path)
                ov = overrides.get(full_path) or overrides.get(tid) or {}

                try:
                    mtime = int(os.path.getmtime(full_path))
                except Exception:
                    mtime = 0
                cache_key = f"{'vid:' if is_video else ''}{full_path}:{mtime}"
                dur = ov.get("duration") or dur_cache.get(cache_key, 0)

                lrc_path = Path(full_path).with_suffix(".lrc")
                cf = ov.get("cover_file", "")
                if cf and Path(cf).exists():
                    try:
                        cmtime = int(os.path.getmtime(cf) * 1000)
                    except Exception:
                        cmtime = 0
                    cover_url = f"/api/local/cover?id={tid}&t={cmtime}"
                else:
                    cover_url = ov.get("cover_url", "")

                item = {
                    "id": tid,
                    "raw_id": full_path,
                    "source": "local",
                    "media_type": "video" if is_video else "audio",
                    "source_label": "本地视频" if is_video else "本地音乐",
                    "title": ov.get("title") or default_title,
                    "artist": ov.get("artist") or ("本地视频" if is_video else default_artist),
                    "album": ov.get("album") or default_album,
                    "genre": ov.get("genre", ""),
                    "format": ext.lstrip(".").upper(),
                    "duration": dur,
                    "cover": cover_url,
                    "play_url": (
                        f"/api/local/video?path={urllib.parse.quote(full_path)}"
                        if is_video
                        else f"/api/local/stream?path={urllib.parse.quote(full_path)}"
                    ),
                    "file_path": full_path,
                    "has_local_lrc": lrc_path.exists() or bool(ov.get("lrc")),
                    "lrc_path": str(lrc_path) if lrc_path.exists() else "",
                    "is_preview": False,
                }
                tracks.append(item)
                if not dur:
                    to_probe.append((item, cache_key, is_video))

    if to_probe:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futs = [
                (item, ckey, pool.submit(_get_video_duration_mdls if is_vid else _get_duration_fast, item["file_path"]))
                for item, ckey, is_vid in to_probe
            ]
            for item, ckey, fut in futs:
                try:
                    d = fut.result(timeout=3)
                    if d > 0:
                        item["duration"] = d
                        dur_cache[ckey] = d
                        dur_dirty = True
                except Exception:
                    pass
    if dur_dirty:
        _save_duration_cache(dur_cache)

    _SCAN_CACHE[cache_key] = (time.time() + 30, tracks)
    return tracks


def _get_video_duration_mdls(file_path: str) -> int:
    try:
        res = subprocess.run(
            ["mdls", "-name", "kMDItemDurationSeconds", "-raw", file_path],
            capture_output=True, text=True, timeout=2
        )
        val = res.stdout.strip()
        if val and val != "(null)":
            return int(float(val))
    except Exception:
        pass
    return 0


def search(query: str, folders: list) -> list:
    from backend.search import library_matches
    return library_matches(query, scan_folders(folders))


def get_local_lrc(file_path: str) -> str:
    if not file_path:
        return ""
    overrides = config.load_overrides()
    tid = _track_id_for_path(file_path)
    ov = overrides.get(file_path) or overrides.get(tid) or {}
    if ov.get("lrc"):
        return ov["lrc"]
    lrc_path = Path(file_path).with_suffix(".lrc")
    if lrc_path.exists() and lrc_path.is_file():
        try:
            return lrc_path.read_text(encoding="utf-8", errors="replace")
        except Exception:
            pass
    return ""


def update_metadata(
    file_path: str,
    title: str = None,
    artist: str = None,
    album: str = None,
    genre: str = None,
    cover_source_path: str = None,
    cover_url: str = None,
    lrc_text: str = None,
) -> dict:
    if not file_path:
        return {"ok": False, "error": "Missing file_path"}

    overrides = config.load_overrides()
    tid = _track_id_for_path(file_path)
    ov = overrides.get(file_path, {})

    if title is not None:
        ov["title"] = title.strip()
    if artist is not None:
        ov["artist"] = artist.strip()
    if album is not None:
        ov["album"] = album.strip()
    if genre is not None:
        ov["genre"] = genre.strip()

    config.require_volume(config.COVERS_DIR)
    config.COVERS_DIR.mkdir(parents=True, exist_ok=True)
    if cover_source_path and Path(cover_source_path).exists():
        ext = Path(cover_source_path).suffix.lower() or ".jpg"
        dest = config.COVERS_DIR / f"{tid}{ext}"
        shutil.copy2(cover_source_path, dest)
        ov["cover_file"] = str(dest)
        ov.pop("cover_url", None)
    elif cover_url is not None and cover_url.strip():
        url = cover_url.strip()
        fetch_url = url
        if url.startswith("/api/proxy/image?"):
            try:
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
                fetch_url = (qs.get("url") or [url])[0]
            except Exception:
                fetch_url = url
        if fetch_url.startswith(("http://", "https://")):
            try:
                ctx = ssl.create_default_context()
                ctx.check_hostname = False
                ctx.verify_mode = ssl.CERT_NONE
                req = urllib.request.Request(fetch_url, headers={"User-Agent": "Mozilla/5.0", "Referer": fetch_url})
                with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
                    data = resp.read()
                if data and len(data) > 200:
                    dest = config.COVERS_DIR / f"{tid}.jpg"
                    dest.write_bytes(data)
                    ov["cover_file"] = str(dest)
                    ov.pop("cover_url", None)
                else:
                    ov["cover_url"] = url
            except Exception:
                ov["cover_url"] = url
        else:
            ov["cover_url"] = url

    if lrc_text is not None:
        ov["lrc"] = lrc_text
        # Also write sidecar .lrc next to the audio file if writable
        p = Path(file_path)
        if p.parent.exists():
            try:
                p.with_suffix(".lrc").write_text(lrc_text, encoding="utf-8")
            except Exception:
                pass

    overrides[file_path] = ov
    config.save_overrides(overrides)
    return {
        "ok": True,
        "id": tid,
        "cover": f"/api/local/cover?id={tid}&t={int(time.time() * 1000)}" if ov.get("cover_file") else ov.get("cover_url", ""),
    }


def get_cover_file(track_id: str) -> str:
    overrides = config.load_overrides()
    for _, ov in overrides.items():
        cf = ov.get("cover_file", "")
        if cf and Path(cf).exists() and Path(cf).stem == track_id:
            return cf
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        cand = config.COVERS_DIR / f"{track_id}{ext}"
        if cand.exists():
            return str(cand)
    return ""


def batch_update_cover(file_paths: list, cover_source_path: str = "", cover_url: str = "") -> dict:
    updated = 0
    for fp in file_paths or []:
        if not fp or not Path(fp).exists():
            continue
        res = update_metadata(
            file_path=fp,
            cover_source_path=cover_source_path or None,
            cover_url=cover_url or None,
        )
        if res.get("ok"):
            updated += 1
    return {"ok": True, "updated": updated}


def delete_files(file_paths: list) -> dict:
    deleted = 0
    overrides = config.load_overrides()
    for fp in file_paths or []:
        p = Path(fp)
        if not p.exists() or not p.is_file() or p.suffix.lower() not in AUDIO_EXTS:
            continue
        try:
            # Never substitute permanent deletion for a failed Trash operation.
            safe_p = str(p).replace('"', '\\"')
            res = subprocess.run(
                ["osascript", "-e", f'tell application "Finder" to delete POSIX file "{safe_p}"'],
                capture_output=True,
                timeout=5,
            )
            if res.returncode != 0 or p.exists():
                continue
            overrides.pop(fp, None)
            deleted += 1
        except Exception:
            pass
    config.save_overrides(overrides)
    return {"ok": True, "deleted": deleted}
