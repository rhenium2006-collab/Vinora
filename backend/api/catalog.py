import time
from concurrent.futures import ThreadPoolExecutor, wait as futures_wait

from backend import search as matching
from backend.sources import apple_music, bilibili, cloud_music, local_music, netease, qq_music, spotify, youtube


_SEARCH_CACHE = {}


def clear_cache():
    _SEARCH_CACHE.clear()


def get_search(handler, qs, cfg):
    q = (qs.get("q") or [""])[0].strip()
    if not q:
        handler._send_json({"query": "", "tracks": [], "albums": [], "counts": {}, "similar": []})
        return
    q = " ".join(q.split())
    sources_param = (qs.get("sources") or ["all"])[0]
    mode = (qs.get("mode") or ["all"])[0]  # all | title | artist | album
    limit = int((qs.get("limit") or ["15"])[0])
    requested = (
        ["netease", "qq", "apple", "spotify", "youtube", "bilibili", "local", "cloud"]
        if sources_param == "all"
        else [s.strip() for s in sources_param.split(",") if s.strip()]
    )
    cookies = cfg.get("cookies", {})
    spotify_cfg = cfg.get("spotify", {})

    cache_key = (q, mode, tuple(requested), limit)
    now_ts = time.time()
    cached_search = _SEARCH_CACHE.get(cache_key)
    if q and cached_search and cached_search[0] > now_ts:
        handler._send_json(cached_search[1])
        return

    if mode == "album":
        albums_by_src = {}
        unavailable = []
        pool = ThreadPoolExecutor(max_workers=4)
        futs = {}
        try:
            if "netease" in requested:
                futs["netease"] = pool.submit(netease.search_albums, q, 12, cookies.get("netease", ""))
            if "qq" in requested:
                futs["qq"] = pool.submit(qq_music.search_albums, q, 12, cookies.get("qq", ""))
            if "apple" in requested:
                futs["apple"] = pool.submit(apple_music.search_albums, q, 12, cfg.get("apple_country", "cn"))
            futures_wait(futs.values(), timeout=4.2)
            for src, fut in futs.items():
                if fut.done():
                    try:
                        albums_by_src[src] = fut.result()
                    except Exception:
                        unavailable.append(src)
                        albums_by_src[src] = []
                else:
                    unavailable.append(src)
                    albums_by_src[src] = []
        finally:
            pool.shutdown(wait=False)
        if "local" in requested:
            loc_tracks = local_music.search(q, cfg.get("local_folders", []))
            seen_al = {}
            for t in loc_tracks:
                al_name = t.get("album") or ""
                if al_name and al_name != "Unknown Album" and al_name not in seen_al:
                    seen_al[al_name] = {
                        "id": f"local_al_{al_name}",
                        "album_id": "",
                        "source": "local",
                        "source_label": "本地音乐",
                        "title": al_name,
                        "artist": t.get("artist", "本地音乐"),
                        "cover": t.get("cover", ""),
                    }
            albums_by_src["local"] = list(seen_al.values())
        all_albums = []
        for src in ("netease", "qq", "apple", "local"):
            all_albums.extend(albums_by_src.get(src, []))
        tokens = matching.words(q)
        all_albums.sort(key=lambda a: matching.match_level(
            "".join(tokens), tokens, matching.fields(a)), reverse=True)
        payload = {
            "query": q,
            "mode": "album",
            "albums": all_albums,
            "unavailable": unavailable,
            "tracks": [],
            "counts": {k: len(v) for k, v in albums_by_src.items()},
        }
        if all_albums and not unavailable:
            if len(_SEARCH_CACHE) > 60:
                _SEARCH_CACHE.clear()
            _SEARCH_CACHE[cache_key] = (now_ts + 120, payload)
        handler._send_json(payload)
        return
    results_by_source = {}
    unavailable = []
    pool = ThreadPoolExecutor(max_workers=8)
    futures = {}
    try:
        if "netease" in requested:
            futures["netease"] = pool.submit(netease.search, q, limit, cookies.get("netease", ""))
        if "qq" in requested:
            futures["qq"] = pool.submit(qq_music.search, q, limit, cookies.get("qq", ""))
        if "apple" in requested:
            futures["apple"] = pool.submit(apple_music.search, q, limit, cfg.get("apple_country", "cn"))
        if "spotify" in requested:
            futures["spotify"] = pool.submit(spotify.search, q, limit, spotify_cfg)
        if "youtube" in requested:
            futures["youtube"] = pool.submit(youtube.search, q, min(limit, 10))
        if "bilibili" in requested:
            futures["bilibili"] = pool.submit(bilibili.search, q, min(limit, 10), cookies.get("bilibili", ""))
        if "local" in requested:
            futures["local"] = pool.submit(local_music.search, q, cfg.get("local_folders", []))
        if "cloud" in requested:
            futures["cloud"] = pool.submit(cloud_music.search, q, cfg)

        futures_wait(futures.values(), timeout=4.2)
        for src, fut in futures.items():
            if fut.done():
                try:
                    results_by_source[src] = fut.result()
                except Exception as e:
                    print(f"[API] search {src} failed: {e}")
                    unavailable.append(src)
                    results_by_source[src] = []
            else:
                unavailable.append(src)
                print(f"[API] search {src} timed out (>4.2s), skipping")
                results_by_source[src] = []
    finally:
        pool.shutdown(wait=False)

    combined, related = matching.rank(q, results_by_source, mode)
    # Keep source-specific recommendations accessible, even for aliases
    # and translated titles that do not literally contain the query.
    similar = related if not combined else []
    if combined:
        combined.extend(related)
    counts = {}
    for track in combined or similar:
        src = track["source"]
        counts[src] = counts.get(src, 0) + 1
    payload = {
        "query": q, "tracks": combined, "similar": similar,
        "related_count": len(related), "counts": counts,
        "unavailable": unavailable,
    }
    if combined and not unavailable:
        if len(_SEARCH_CACHE) > 60:
            _SEARCH_CACHE.clear()
        _SEARCH_CACHE[cache_key] = (now_ts + 120, payload)
    handler._send_json(payload)


def get_album(handler, qs, cfg):
    source = (qs.get("source") or [""])[0]
    album_id = (qs.get("album_id") or [""])[0]
    album_name = (qs.get("album") or [""])[0]
    cookies = cfg.get("cookies", {})
    res = {"album": {"title": album_name}, "tracks": []}

    if source == "netease" and album_id:
        res = netease.get_album(album_id, cookie=cookies.get("netease", ""))
    elif source == "qq" and album_id:
        res = qq_music.get_album(album_id, cookie=cookies.get("qq", ""))
    elif source == "apple" and album_id:
        res = apple_music.get_album(album_id, country=cfg.get("apple_country", "cn"))
    elif source == "spotify" and album_id:
        res = spotify.get_album(album_id, spotify_cfg=cfg.get("spotify", {}))
    elif source == "bilibili" and album_id:
        res = bilibili.get_album(album_id, cookie=cookies.get("bilibili", ""))
    elif source == "local" and album_name:
        all_loc = local_music.scan_folders(cfg.get("local_folders", []))
        matched = [t for t in all_loc if t.get("album") == album_name]
        res = {
            "album": {
                "title": album_name,
                "artist": matched[0]["artist"] if matched else "本地音乐",
                "cover": next((t["cover"] for t in matched if t.get("cover")), ""),
            },
            "tracks": matched,
        }

    # Fallback search by album name if album_id was missing (e.g. legacy saved item)
    if not res.get("tracks") and album_name:
        if source == "qq":
            found = qq_music.search(album_name, limit=15, cookie=cookies.get("qq", ""))
            matched = [t for t in found if t.get("album") == album_name] or found
            if matched and matched[0].get("album_id"):
                res = qq_music.get_album(matched[0]["album_id"], cookie=cookies.get("qq", ""))
            else:
                res = {"album": {"title": album_name, "cover": matched[0]["cover"] if matched else ""}, "tracks": matched}
        elif source == "netease":
            found = netease.search(album_name, limit=15, cookie=cookies.get("netease", ""))
            matched = [t for t in found if t.get("album") == album_name] or found
            if matched and matched[0].get("album_id"):
                res = netease.get_album(matched[0]["album_id"], cookie=cookies.get("netease", ""))
            else:
                res = {"album": {"title": album_name, "cover": matched[0]["cover"] if matched else ""}, "tracks": matched}

    handler._send_json(res)


def get_recommendations(handler, qs, cfg):
    source = (qs.get("source") or ["all"])[0]
    board = (qs.get("board") or ["hot"])[0]
    cookies = cfg.get("cookies", {})
    if source == "all":
        with ThreadPoolExecutor(max_workers=4) as pool:
            f_ne = pool.submit(netease.get_recommendations, "hot", 15, cookies.get("netease", ""))
            f_qq = pool.submit(qq_music.get_recommendations, "hot", 15, cookies.get("qq", ""))
            f_am = pool.submit(apple_music.get_recommendations, cfg.get("apple_country", "cn"), 15)
            f_lo = pool.submit(local_music.scan_folders, cfg.get("local_folders", []), 15)
            sections = [
                {"source": "netease", "title": "网易云音乐 · 热歌榜", "tracks": f_ne.result(timeout=12)},
                {"source": "qq", "title": "QQ 音乐 · 热歌榜", "tracks": f_qq.result(timeout=12)},
                {"source": "apple", "title": "Apple Music · Top Songs", "tracks": f_am.result(timeout=12)},
                {"source": "local", "title": "本地音乐库", "tracks": f_lo.result(timeout=12)},
            ]
        handler._send_json({"sections": sections})
        return
    elif source == "netease":
        tracks = netease.get_recommendations(board, 25, cookies.get("netease", ""))
    elif source == "qq":
        tracks = qq_music.get_recommendations(board, 25, cookies.get("qq", ""))
    elif source == "apple":
        tracks = apple_music.get_recommendations(cfg.get("apple_country", "cn"), 25)
    elif source == "spotify":
        tracks = spotify.get_recommendations(cfg.get("spotify", {}), 25)
    elif source == "youtube":
        tracks = youtube.get_recommendations(16)
    elif source == "bilibili":
        tracks = bilibili.get_recommendations(20, cookies.get("bilibili", ""))
    elif source == "local":
        tracks = local_music.scan_folders(cfg.get("local_folders", []), 100)
    elif source == "cloud":
        tracks = cloud_music.list_all_cloud(cfg)
    else:
        tracks = []
    handler._send_json({"source": source, "board": board, "tracks": tracks})
