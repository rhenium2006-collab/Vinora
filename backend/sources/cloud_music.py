import base64
import hashlib
import os
import ssl
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from .local_music import AUDIO_EXTS, _parse_filename

ICLOUD_ROOT = Path.home() / "Library" / "Mobile Documents" / "com~apple~CloudDocs"
_SSL_CTX = ssl.create_default_context()


def scan_icloud(max_files: int = 200) -> list:
    if not ICLOUD_ROOT.exists() or not ICLOUD_ROOT.is_dir():
        return []
    tracks = []
    for dirpath, _, filenames in os.walk(ICLOUD_ROOT):
        for fname in sorted(filenames):
            if len(tracks) >= max_files:
                return tracks
            ext = Path(fname).suffix.lower()
            if ext not in AUDIO_EXTS:
                continue
            full_path = str(Path(dirpath) / fname)
            stem = Path(fname).stem
            title, artist = _parse_filename(stem)
            h = hashlib.md5(full_path.encode("utf-8")).hexdigest()[:12]
            tracks.append({
                "id": f"cloud_icloud_{h}",
                "raw_id": full_path,
                "source": "cloud",
                "source_label": "iCloud 云盘",
                "title": title,
                "artist": artist,
                "album": Path(dirpath).name,
                "duration": 0,
                "cover": "",
                "play_url": f"/api/local/stream?path={urllib.parse.quote(full_path)}",
                "file_path": full_path,
                "is_preview": False,
            })
    return tracks


def list_webdav(account: dict, subpath: str = "") -> list:
    """List audio files in a WebDAV folder (Depth: 1)."""
    base_url = account.get("url", "").rstrip("/")
    if not base_url:
        return []
    target_url = base_url + ("/" + subpath.lstrip("/") if subpath else "")
    if not target_url.endswith("/"):
        target_url += "/"

    headers = {
        "Depth": "1",
        "Content-Type": "application/xml; charset=utf-8",
        "User-Agent": "Vinora/1.0",
    }
    user = account.get("username", "")
    pwd = account.get("password", "")
    if user or pwd:
        token = base64.b64encode(f"{user}:{pwd}".encode("utf-8")).decode("ascii")
        headers["Authorization"] = f"Basic {token}"

    body = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<D:propfind xmlns:D="DAV:"><D:prop>'
        "<D:displayname/><D:getcontentlength/><D:resourcetype/>"
        "</D:prop></D:propfind>"
    ).encode("utf-8")

    req = urllib.request.Request(target_url, data=body, headers=headers, method="PROPFIND")
    tracks = []
    try:
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            xml_data = resp.read()
        root = ET.fromstring(xml_data)
        ns = {"D": "DAV:"}
        parsed_target = urllib.parse.urlparse(target_url)
        base_origin = f"{parsed_target.scheme}://{parsed_target.netloc}"

        for response in root.findall(".//D:response", ns):
            href_el = response.find("D:href", ns)
            if href_el is None or not href_el.text:
                continue
            href = href_el.text
            if href.endswith("/"):
                continue
            decoded_name = urllib.parse.unquote(href.rstrip("/").split("/")[-1])
            ext = Path(decoded_name).suffix.lower()
            if ext not in AUDIO_EXTS:
                continue
            full_url = href if href.startswith("http") else base_origin + href
            stem = Path(decoded_name).stem
            title, artist = _parse_filename(stem)
            acc_id = account.get("id", "webdav")
            h = hashlib.md5(full_url.encode("utf-8")).hexdigest()[:12]
            tracks.append({
                "id": f"cloud_wd_{h}",
                "raw_id": full_url,
                "source": "cloud",
                "source_label": account.get("name", "WebDAV 云盘"),
                "title": title,
                "artist": artist,
                "album": account.get("name", "WebDAV"),
                "duration": 0,
                "cover": "",
                "play_url": (
                    f"/api/cloud/stream?account_id={urllib.parse.quote(acc_id)}"
                    f"&url={urllib.parse.quote(full_url)}"
                ),
                "is_preview": False,
            })
    except Exception as e:
        print(f"[CloudMusic] WebDAV list error ({account.get('name')}): {e}")
    return tracks


def list_all_cloud(cfg: dict) -> list:
    tracks = []
    if cfg.get("icloud_enabled", True):
        tracks.extend(scan_icloud())
    for acc in cfg.get("webdav_accounts", []):
        tracks.extend(list_webdav(acc))
    for link in cfg.get("cloud_links", []):
        url = link.get("url", "")
        if not url:
            continue
        h = hashlib.md5(url.encode("utf-8")).hexdigest()[:12]
        tracks.append({
            "id": f"cloud_link_{h}",
            "raw_id": url,
            "source": "cloud",
            "source_label": "云盘直链",
            "title": link.get("title") or "云端音频",
            "artist": link.get("artist") or "云盘音乐",
            "album": link.get("album") or "云端收藏",
            "duration": 0,
            "cover": link.get("cover", ""),
            "play_url": url,
            "is_preview": False,
        })
    return tracks


def search(query: str, cfg: dict) -> list:
    from backend.search import library_matches
    return library_matches(query, list_all_cloud(cfg))
