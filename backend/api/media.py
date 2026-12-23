import base64
import mimetypes
import time
import urllib.parse
from pathlib import Path

from backend import config, decoder
from backend.sources import bilibili, cloud_music, local_music, qq_music, youtube
from backend.api import catalog, streaming


def get_local_scan(handler, qs, cfg):
    force = (qs.get("rescan") or ["0"])[0] == "1"
    folders = cfg.get("local_folders", [])
    available = []
    for folder in folders:
        try:
            config.require_volume(folder)
        except OSError:
            continue
        available.append(folder)
    tracks = local_music.scan_folders(available, force_rescan=force)
    handler._send_json({"tracks": tracks, "folders": folders, "drive_missing": len(available) != len(folders)})


def get_local_video(handler, qs, cfg):
    file_path = (qs.get("path") or [""])[0]
    streaming.stream_local_file(handler, file_path, allowed_exts=local_music.VIDEO_EXTS)


def get_cloud_list(handler, qs, cfg):
    tracks = cloud_music.list_all_cloud(cfg)
    handler._send_json({"tracks": tracks})


def get_local_stream(handler, qs, cfg):
    file_path = (qs.get("path") or [""])[0]
    decode_mode = (qs.get("decode") or ["auto"])[0]
    if file_path and (
        decode_mode == "wav"
        or Path(file_path).suffix.lower() in decoder.TRANSCODE_EXTS
    ):
        file_path = decoder.transcode_to_wav_cached(file_path)
    streaming.stream_local_file(handler, file_path)


def get_local_cover(handler, qs, cfg):
    track_id = (qs.get("id") or [""])[0]
    cover_path = local_music.get_cover_file(track_id)
    if not cover_path or not Path(cover_path).exists():
        handler.send_error(404, "Cover not found")
        return
    mime, _ = mimetypes.guess_type(cover_path)
    data = Path(cover_path).read_bytes()
    handler.send_response(200)
    handler.send_header("Content-Type", mime or "image/jpeg")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
    handler.end_headers()
    handler.wfile.write(data)


def get_local_image(handler, qs, cfg):
    img_path = (qs.get("path") or [""])[0]
    p = Path(img_path)
    if not img_path or not p.exists() or not p.is_file() or p.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        handler.send_error(404, "Image not found")
        return
    mime, _ = mimetypes.guess_type(str(p))
    data = p.read_bytes()
    handler.send_response(200)
    handler.send_header("Content-Type", mime or "image/jpeg")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "public, max-age=3600")
    handler.end_headers()
    handler.wfile.write(data)


def get_local_read_lrc(handler, qs, cfg):
    lrc_path = (qs.get("path") or [""])[0]
    p = Path(lrc_path)
    if not p.exists() or not p.is_file():
        handler._send_json({"error": "File not found"}, status=404)
        return
    handler._send_json({"lrc": p.read_text(encoding="utf-8", errors="replace")})


def get_decoder_status(handler, qs, cfg):
    handler._send_json(decoder.get_capabilities())


def get_decoder_probe(handler, qs, cfg):
    file_path = (qs.get("path") or [""])[0]
    handler._send_json(decoder.probe_audio(file_path))


def get_proxy_image(handler, qs, cfg):
    img_url = (qs.get("url") or [""])[0]
    streaming.proxy_image(handler, img_url)


def get_cloud_stream(handler, qs, cfg):
    account_id = (qs.get("account_id") or [""])[0]
    target_url = (qs.get("url") or [""])[0]
    acc = next((a for a in cfg.get("webdav_accounts", []) if a.get("id") == account_id), None)
    extra_headers = {}
    if acc and (acc.get("username") or acc.get("password")):
        token = base64.b64encode(f"{acc.get('username','')}:{acc.get('password','')}".encode("utf-8")).decode("ascii")
        extra_headers["Authorization"] = f"Basic {token}"
    streaming.proxy_remote_audio(handler, target_url, extra_headers)


def get_proxy_audio(handler, qs, cfg):
    source = (qs.get("source") or [""])[0]
    raw_id = (qs.get("id") or [""])[0]
    title = (qs.get("title") or [""])[0]
    artist = (qs.get("artist") or [""])[0]
    direct_url = (qs.get("url") or [""])[0]
    cookies = cfg.get("cookies", {})

    if source == "url" and direct_url:
        streaming.proxy_remote_audio(handler, direct_url, {})
        return

    if source == "netease":
        target_url = f"https://music.163.com/song/media/outer/url?id={urllib.parse.quote(raw_id)}.mp3"
        headers = {"Referer": "https://music.163.com/"}
        if cookies.get("netease"):
            headers["Cookie"] = cookies["netease"]
        if streaming.proxy_remote_audio(handler, target_url, headers):
            return
        # Fallback to QQ or Apple preview if NetEase is VIP-only
        if title and streaming.fallback_play(handler, title, artist, skip="netease", cookies=cookies, country=cfg.get("apple_country", "cn")):
            return
        handler._send_json({"error": "该歌曲为版权/VIP曲目，可在设置中填入网易云 Cookie"}, status=404)
        return

    elif source == "qq":
        mmid = (qs.get("mmid") or [""])[0]
        cache_key = f"qq:{raw_id}:{mmid}:{bool(cookies.get('qq'))}"
        now = time.time()
        cached = streaming.AUDIO_URL_CACHE.get(cache_key)
        if cached and cached[0] > now:
            target_urls = cached[1]
        else:
            target_urls = qq_music.get_song_urls(raw_id, media_mid=mmid, cookie=cookies.get("qq", ""))
            if target_urls:
                streaming.AUDIO_URL_CACHE[cache_key] = (now + 600, target_urls)

        for t_url in target_urls:
            if streaming.proxy_remote_audio(handler, t_url, {"Referer": "https://y.qq.com/"}):
                return
        # Fallback to NetEase or Apple preview if QQ is VIP-only
        if title and streaming.fallback_play(handler, title, artist, skip="qq", cookies=cookies, country=cfg.get("apple_country", "cn")):
            return
        handler._send_json({"error": "该 QQ 音乐曲目需要会员 Cookie 或暂无版权"}, status=404)
        return

    elif source == "spotify":
        if title and streaming.fallback_play(handler, title, artist, skip="spotify", cookies=cookies, country=cfg.get("apple_country", "cn")):
            return
        handler._send_json({"error": "该 Spotify 曲目暂无试听流且跨平台匹配失败"}, status=404)
        return

    elif source == "bilibili":
        now = time.time()
        cache_key = f"bili:{raw_id}:{bool(cookies.get('bilibili'))}"
        cached = streaming.AUDIO_URL_CACHE.get(cache_key)
        if cached and cached[0] > now:
            b_urls = cached[1]
        else:
            b_urls = bilibili.get_audio_urls(raw_id, cookie=cookies.get("bilibili", ""))
            if b_urls:
                streaming.AUDIO_URL_CACHE[cache_key] = (now + 600, b_urls)
        for b_url in b_urls:
            if streaming.proxy_remote_audio(handler, b_url, {"Referer": "https://www.bilibili.com/"}):
                return
        handler._send_json({"error": "Bilibili 需要内置播放器或登录 Cookie"}, status=404)
        return

    elif source == "youtube":
        now = time.time()
        cache_key = f"yt:{raw_id}"
        cached = streaming.AUDIO_URL_CACHE.get(cache_key)
        if cached and cached[0] > now:
            y_url = cached[1]
        else:
            y_url = youtube.get_audio_url(raw_id)
            if y_url:
                streaming.AUDIO_URL_CACHE[cache_key] = (now + 600, y_url)
        if y_url and streaming.proxy_remote_audio(handler, y_url, {}):
            return
        handler._send_json({"error": "YouTube 需要内置播放器"}, status=404)
        return

    handler._send_json({"error": "Unknown endpoint"}, status=404)


def post_local_metadata(handler, body, cfg):
    catalog.clear_cache()
    res = local_music.update_metadata(
        file_path=body.get("file_path", ""),
        title=body.get("title"),
        artist=body.get("artist"),
        album=body.get("album"),
        genre=body.get("genre"),
        cover_source_path=body.get("cover_source_path"),
        cover_url=body.get("cover_url"),
        lrc_text=body.get("lrc"),
    )
    handler._send_json(res)


def post_local_batch_cover(handler, body, cfg):
    catalog.clear_cache()
    res = local_music.batch_update_cover(
        file_paths=body.get("file_paths", []),
        cover_source_path=body.get("cover_source_path", ""),
        cover_url=body.get("cover_url", ""),
    )
    handler._send_json(res)


def post_local_delete(handler, body, cfg):
    catalog.clear_cache()
    res = local_music.delete_files(file_paths=body.get("file_paths", []))
    handler._send_json(res)


def post_local_reveal(handler, body, cfg):
    import subprocess
    fp = body.get("file_path", "")
    p = Path(fp) if fp else None
    if not p or not p.exists():
        handler._send_json({"ok": False, "error": "文件不存在"}, status=404)
        return
    subprocess.Popen(["open", "-R", str(p)])
    handler._send_json({"ok": True})
