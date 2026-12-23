import json
import os
import re
import urllib.parse
import urllib.request

from backend.sources import bilibili


def post_parse_video_url(handler, body, cfg):
    raw_url = (body.get("url") or "").strip()
    if not raw_url:
        handler._send_json({"ok": False, "error": "请输入视频链接"}, status=400)
        return

    # 1) Bilibili (BV / av / b23.tv / share text)
    bvid, part_p = bilibili.resolve_url_to_bvid(raw_url, cookie=cfg.get("cookies", {}).get("bilibili", ""))
    if bvid:
        res = bilibili.get_album(bvid, cookie=cfg.get("cookies", {}).get("bilibili", ""))
        tracks = res.get("tracks") or []
        if not tracks:
            handler._send_json({"ok": False, "error": f"未能解析 Bilibili 视频 ({bvid})"}, status=404)
            return
        target_idx = max(0, min(len(tracks) - 1, part_p - 1))
        handler._send_json({
            "ok": True,
            "platform": "bilibili",
            "album": res.get("album") or {},
            "tracks": tracks,
            "target_index": target_idx,
        })
        return

    # 2) YouTube (watch?v= / youtu.be/ / shorts/)
    m_yt = re.search(r"(?:youtube\.com/watch\?[^\s]*v=|youtu\.be/|youtube\.com/shorts/)([0-9A-Za-z_-]{11})", raw_url)
    if m_yt:
        vid = m_yt.group(1)
        title = f"YouTube Video ({vid})"
        artist = "YouTube"
        cover = f"/api/proxy/image?url={urllib.parse.quote(f'https://i.ytimg.com/vi/{vid}/hqdefault.jpg')}"
        try:
            oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json"
            req = urllib.request.Request(oembed_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4) as r:
                meta = json.loads(r.read().decode("utf-8"))
            title = meta.get("title") or title
            artist = meta.get("author_name") or artist
            if meta.get("thumbnail_url"):
                cover = f"/api/proxy/image?url={urllib.parse.quote(meta['thumbnail_url'])}"
        except Exception:
            pass
        track = {
            "id": f"yt_{vid}",
            "raw_id": vid,
            "source": "youtube",
            "source_label": "YouTube",
            "title": title,
            "artist": artist,
            "album": "YouTube 视频",
            "duration": 0,
            "cover": cover,
            "vip_status": "free",
            "play_url": f"/api/proxy/audio?source=youtube&id={urllib.parse.quote(vid)}",
            "external_url": f"https://www.youtube.com/watch?v={vid}",
            "is_preview": False,
        }
        handler._send_json({"ok": True, "platform": "youtube", "album": {"title": title, "artist": artist, "cover": cover}, "tracks": [track], "target_index": 0})
        return

    # 3) Direct media URL (.mp3/.m4a/.mp4/.flac/.wav/.ogg/.aac/.webm)
    m_direct = re.search(r"https?://[^\s<>\"'）】]+", raw_url)
    if m_direct:
        u = m_direct.group(0)
        u_path = urllib.parse.urlparse(u).path.lower()
        if u_path.endswith((".mp3", ".m4a", ".mp4", ".flac", ".wav", ".ogg", ".aac", ".webm")):
            fname = urllib.parse.unquote(os.path.basename(u_path)) or "网络音视频"
            title = os.path.splitext(fname)[0] or "网络音视频"
            track = {
                "id": f"url_{abs(hash(u))}",
                "raw_id": u,
                "source": "url",
                "source_label": "网络链接",
                "title": title,
                "artist": urllib.parse.urlparse(u).netloc or "网络媒体",
                "album": "网络直链",
                "duration": 0,
                "cover": "",
                "vip_status": "free",
                "play_url": f"/api/proxy/audio?source=url&url={urllib.parse.quote(u)}",
                "external_url": u,
                "is_preview": False,
            }
            handler._send_json({"ok": True, "platform": "url", "album": {"title": title, "artist": track["artist"]}, "tracks": [track], "target_index": 0})
            return

    handler._send_json({"ok": False, "error": "暂未能识别该链接，支持 Bilibili（BV/av/b23.tv/分享文案）、YouTube 及音视频直链"}, status=400)
