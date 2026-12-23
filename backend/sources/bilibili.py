from concurrent.futures import Future, ThreadPoolExecutor
from threading import Lock
import http.cookiejar
import json
import re
import ssl
import time
import urllib.parse
import urllib.request
from .http_client import DEFAULT_UA

_SSL_CTX = ssl.create_default_context()
_BILI_HEADERS = {
    "User-Agent": DEFAULT_UA,
    "Referer": "https://www.bilibili.com/",
    "Origin": "https://www.bilibili.com",
}
_BUVID_CACHE = {"cookie": "", "expires": 0.0}


def _get_anon_cookie() -> str:
    now = time.time()
    if _BUVID_CACHE["cookie"] and _BUVID_CACHE["expires"] > now:
        return _BUVID_CACHE["cookie"]
    try:
        req = urllib.request.Request("https://api.bilibili.com/x/frontend/finger/spi", headers=_BILI_HEADERS)
        with urllib.request.urlopen(req, timeout=2.5, context=_SSL_CTX) as r:
            d = json.loads(r.read().decode("utf-8"))
            b3 = d.get("data", {}).get("b_3", "")
            b4 = d.get("data", {}).get("b_4", "")
            if b3:
                ck = f"buvid3={b3}; buvid4={b4};"
                _BUVID_CACHE["cookie"] = ck
                _BUVID_CACHE["expires"] = now + 3600
                return ck
    except Exception:
        pass
    try:
        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(jar),
            urllib.request.HTTPSHandler(context=_SSL_CTX),
        )
        req = urllib.request.Request("https://www.bilibili.com/", headers={"User-Agent": DEFAULT_UA})
        with opener.open(req, timeout=3.5):
            pass
        parts = [f"{c.name}={c.value}" for c in jar]
        if parts:
            ck = "; ".join(parts)
            _BUVID_CACHE["cookie"] = ck
            _BUVID_CACHE["expires"] = now + 3600
            return ck
    except Exception:
        pass
    return ""


def _parse_duration(dur_str) -> int:
    if isinstance(dur_str, (int, float)):
        return int(dur_str)
    s = str(dur_str or "").strip()
    if not s or ":" not in s:
        return 0
    parts = [int(p) for p in s.split(":") if p.isdigit()]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return 0


_COLLECTION_KW = ("ost", "合集", "原声", "soundtrack", "playlist", "专辑", "全集", "分p")


def _normalize_video(v: dict) -> dict:
    bvid = v.get("bvid") or ""
    title = re.sub(r"<[^>]+>", "", v.get("title") or "Unknown").strip()
    author = v.get("author") or v.get("owner", {}).get("name") or "Bilibili UP主"
    pic = v.get("pic") or ""
    if pic.startswith("//"):
        pic = "https:" + pic
    cover = f"/api/proxy/image?url={urllib.parse.quote(pic)}" if pic else ""
    dur = _parse_duration(v.get("duration"))
    is_collection = dur >= 600 or any(kw in title.lower() for kw in _COLLECTION_KW)
    return {
        "id": f"bili_{bvid}",
        "raw_id": bvid,
        "source": "bilibili",
        "source_label": "Bilibili",
        "title": title,
        "artist": author,
        "album": title if is_collection else "Bilibili 音乐",
        "album_id": bvid,
        "is_collection": is_collection,
        "duration": dur,
        "cover": cover,
        "popularity": float(min(100, int((v.get("play") or 0) / 10000))) if v.get("play") else 0,
        "vip_status": "free",
        "play_url": f"/api/proxy/audio?source=bilibili&id={urllib.parse.quote(bvid)}",
        "external_url": f"https://www.bilibili.com/video/{bvid}",
        "is_preview": False,
    }


_MUSIC_HINT_KW = ("ost", "原声", "soundtrack", "bgm", "配乐", "纯音乐", "主题曲", "插曲", "音乐", "曲", "歌", "mv", "翻唱")
_OST_BOOST_KW = ("ost", "原声", "soundtrack", "原声带", "原声集")
_MUSIC_BOOST_KW = ("bgm", "配乐", "主题曲", "片尾曲", "片头曲", "插曲", "纯音乐", "music", "audio")
_AMBIENT_STUDY_KW = ("学习", "自习", "番茄钟", "白噪音", "助眠", "专注", "沉浸式", "读书", "作业", "工作背景音", "study", "pomodoro", "ambient", "noise")
_NON_MUSIC_KW = ("攻略", "教程", "解说", "实况", "评测", "开箱", "模组", "mod", "tutorial", "walkthrough", "gameplay", "review")


def _fetch_search(keyword: str, page_size: int, headers: dict, tids: int = 3) -> list:
    params = {
        "search_type": "video",
        "keyword": keyword,
        "page": 1,
        "page_size": page_size,
    }
    if tids:
        params["tids"] = tids
    url = "https://api.bilibili.com/x/web-interface/search/type?" + urllib.parse.urlencode(params)
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=4, context=_SSL_CTX) as r:
            data = json.loads(r.read().decode("utf-8"))
        return data.get("data", {}).get("result", []) or []
    except Exception as e:
        print(f"[Bilibili] search error ({keyword}): {e}")
        return []


def _bili_music_score(item: dict, q_low: str, from_ost_query: bool) -> float:
    title_low = (item.get("title") or "").lower()
    dur = int(item.get("duration") or 0)
    score = float(item.get("popularity") or 0) * 0.5

    if q_low and q_low in title_low:
        score += 120.0
    if any(kw in title_low for kw in _OST_BOOST_KW):
        score += 320.0
    elif any(kw in title_low for kw in _MUSIC_BOOST_KW):
        score += 160.0
    if from_ost_query:
        score += 80.0

    if any(kw in title_low for kw in _AMBIENT_STUDY_KW):
        score -= 260.0
    if dur > 3600:
        score -= 320.0
    elif dur > 1800:
        score -= 180.0
    return score


# Aggregate search and the standalone Bilibili tab share the same upstream work.
_search_lock = Lock()
_search_pending = {}
_search_cache = {}


def search(query: str, limit: int = 12, cookie: str = "") -> list:
    key = (query.strip(), limit, (cookie or "").strip())
    with _search_lock:
        cached = _search_cache.get(key)
        if cached and cached[0] > time.monotonic():
            return cached[1]
        pending = _search_pending.get(key)
        owner = pending is None
        if owner:
            pending = _search_pending[key] = Future()
    if not owner:
        return pending.result()
    try:
        items = _search_uncached(*key)
        if items:
            with _search_lock:
                if len(_search_cache) >= 64:
                    _search_cache.pop(next(iter(_search_cache)))
                _search_cache[key] = (time.monotonic() + 120, items)
        pending.set_result(items)
        return items
    except Exception as exc:
        pending.set_exception(exc)
        raise
    finally:
        with _search_lock:
            _search_pending.pop(key, None)


def _search_uncached(query: str, limit: int, cookie: str) -> list:
    q = query.strip()
    if not q:
        return []
    headers = dict(_BILI_HEADERS)
    headers["Cookie"] = cookie.strip() if cookie and cookie.strip() else _get_anon_cookie()
    page_size = min(max(limit, 10), 20)
    q_low = q.lower()
    has_music_hint = any(kw in q_low for kw in _MUSIC_HINT_KW)

    merged = {}
    if not has_music_hint:
        with ThreadPoolExecutor(max_workers=2) as pool:
            # Search "{q} ost" across all zones (tids=0) so Game/Anime Zone OST compilations are found too
            fut_ost = pool.submit(_fetch_search, f"{q} ost", page_size, headers, 0)
            fut_raw = pool.submit(_fetch_search, q, page_size, headers, 3)
            ost_items = fut_ost.result()
            raw_items = fut_raw.result()
        for idx, v in enumerate(ost_items):
            bvid = v.get("bvid")
            if bvid and bvid not in merged:
                t_low = re.sub(r"<[^>]+>", "", v.get("title") or "").lower()
                if any(nk in t_low for nk in _NON_MUSIC_KW) and not any(mk in t_low for mk in _OST_BOOST_KW):
                    continue
                merged[bvid] = (v, True, idx)
        for idx, v in enumerate(raw_items):
            bvid = v.get("bvid")
            if bvid and bvid not in merged:
                merged[bvid] = (v, False, idx)
    else:
        for idx, v in enumerate(_fetch_search(q, page_size, headers, 0)):
            bvid = v.get("bvid")
            if bvid and bvid not in merged:
                merged[bvid] = (v, True, idx)

    scored = []
    for v, from_ost, idx in merged.values():
        norm = _normalize_video(v)
        s = _bili_music_score(norm, q_low, from_ost) + max(0.0, 40.0 - idx * 2.0)
        scored.append((s, norm))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [item for _, item in scored[:limit]]


def get_recommendations(limit: int = 20, cookie: str = "") -> list:
    """Fetch Bilibili Music Zone (rid=3) trending/popular videos."""
    headers = dict(_BILI_HEADERS)
    headers["Cookie"] = cookie.strip() if cookie and cookie.strip() else _get_anon_cookie()
    url = f"https://api.bilibili.com/x/web-interface/ranking/v2?rid=3&type=all"
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=4, context=_SSL_CTX) as r:
            data = json.loads(r.read().decode("utf-8"))
        items = data.get("data", {}).get("list", []) or []
        return [_normalize_video(v) for v in items[:limit] if v.get("bvid")]
    except Exception as e:
        print(f"[Bilibili] recommendations error: {e}")
        return []


def _parse_timestamp_chapters(desc: str, total_dur: int, bvid: str, author: str, album_title: str, cover: str) -> list:
    if not desc:
        return []
    entries = []
    ts_re = re.compile(r"(?:^|\s)\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s*[-–—:：.]?\s*(.+)$")
    for line in desc.splitlines():
        m = ts_re.search(line.strip())
        if not m:
            continue
        ts_str, name = m.group(1), m.group(2).strip()
        if not name:
            continue
        parts = [int(p) for p in ts_str.split(":")]
        sec = parts[0] * 3600 + parts[1] * 60 + parts[2] if len(parts) == 3 else parts[0] * 60 + parts[1]
        entries.append((sec, name))
    if len(entries) < 2:
        return []
    entries.sort(key=lambda x: x[0])
    tracks = []
    for idx, (start_sec, name) in enumerate(entries):
        next_sec = entries[idx + 1][0] if idx + 1 < len(entries) else total_dur
        dur = max(0, next_sec - start_sec) if next_sec > start_sec else 0
        tracks.append({
            "id": f"bili_{bvid}_t{start_sec}",
            "raw_id": bvid,
            "source": "bilibili",
            "source_label": "Bilibili",
            "title": name,
            "artist": author,
            "album": album_title,
            "album_id": bvid,
            "duration": dur,
            "start_time": start_sec,
            "end_time": next_sec if idx + 1 < len(entries) and next_sec > start_sec else 0,
            "cover": cover,
            "vip_status": "free",
            "play_url": f"/api/proxy/audio?source=bilibili&id={urllib.parse.quote(bvid)}",
            "external_url": f"https://www.bilibili.com/video/{bvid}?t={start_sec}",
            "is_preview": False,
        })
    return tracks


def get_album(bvid: str, cookie: str = "") -> dict:
    """Treat a Bilibili multi-part (分P), ugc_season (合集), or timestamped OST video as an album."""
    if not bvid:
        return {"album": {}, "tracks": []}
    headers = dict(_BILI_HEADERS)
    headers["Cookie"] = cookie.strip() if cookie and cookie.strip() else _get_anon_cookie()
    try:
        v_req = urllib.request.Request(f"https://api.bilibili.com/x/web-interface/view?bvid={urllib.parse.quote(bvid)}", headers=headers)
        with urllib.request.urlopen(v_req, timeout=8, context=_SSL_CTX) as r:
            v_data = json.loads(r.read().decode("utf-8"))
        d = v_data.get("data", {}) or {}
        if not d:
            return {"album": {}, "tracks": []}
        title = d.get("title") or bvid
        author = d.get("owner", {}).get("name") or "Bilibili UP主"
        pic = d.get("pic") or ""
        if pic.startswith("//"):
            pic = "https:" + pic
        cover = f"/api/proxy/image?url={urllib.parse.quote(pic)}" if pic else ""
        total_dur = int(d.get("duration") or 0)
        desc = (d.get("desc") or "").strip()
        pubdate = d.get("pubdate")
        date_str = time.strftime("%Y-%m-%d", time.localtime(pubdate)) if pubdate else ""
        album_info = {
            "id": f"bilibili_{bvid}",
            "album_id": bvid,
            "title": title,
            "artist": author,
            "cover": cover,
            "date": date_str,
            "desc": desc[:300],
        }

        pages = d.get("pages") or []
        tracks = []
        if len(pages) > 1:
            for p in pages:
                cid = p.get("cid")
                if not cid:
                    continue
                p_title = (p.get("part") or f"P{p.get('page', 1)}").strip()
                p_dur = int(p.get("duration") or 0)
                raw_id = f"{bvid}::cid={cid}"
                tracks.append({
                    "id": f"bili_{bvid}_p{cid}",
                    "raw_id": raw_id,
                    "source": "bilibili",
                    "source_label": "Bilibili",
                    "title": p_title,
                    "artist": author,
                    "album": title,
                    "album_id": bvid,
                    "duration": p_dur,
                    "cover": cover,
                    "vip_status": "free",
                    "play_url": f"/api/proxy/audio?source=bilibili&id={urllib.parse.quote(raw_id)}",
                    "external_url": f"https://www.bilibili.com/video/{bvid}?p={p.get('page', 1)}",
                    "is_preview": False,
                })
        else:
            tracks = _parse_timestamp_chapters(desc, total_dur, bvid, author, title, cover)
            if not tracks:
                season = d.get("ugc_season") or {}
                for sec in season.get("sections", []) or []:
                    for ep in sec.get("episodes", []) or []:
                        ep_bvid = ep.get("bvid")
                        if not ep_bvid:
                            continue
                        arc = ep.get("arc") or {}
                        ep_pic = arc.get("pic") or pic
                        if ep_pic.startswith("//"):
                            ep_pic = "https:" + ep_pic
                        ep_cover = f"/api/proxy/image?url={urllib.parse.quote(ep_pic)}" if ep_pic else cover
                        tracks.append({
                            "id": f"bili_{ep_bvid}",
                            "raw_id": ep_bvid,
                            "source": "bilibili",
                            "source_label": "Bilibili",
                            "title": (ep.get("title") or arc.get("title") or ep_bvid).strip(),
                            "artist": author,
                            "album": season.get("title") or title,
                            "album_id": bvid,
                            "duration": int(arc.get("duration") or 0),
                            "cover": ep_cover,
                            "vip_status": "free",
                            "play_url": f"/api/proxy/audio?source=bilibili&id={urllib.parse.quote(ep_bvid)}",
                            "external_url": f"https://www.bilibili.com/video/{ep_bvid}",
                            "is_preview": False,
                        })
        if not tracks:
            tracks = [_normalize_video({"bvid": bvid, "title": title, "author": author, "pic": pic, "duration": total_dur})]
        return {"album": album_info, "tracks": tracks}
    except Exception as e:
        print(f"[Bilibili] get_album error: {e}")
        return {"album": {}, "tracks": []}


def get_audio_urls(bvid: str, cookie: str = "") -> list:
    if not bvid:
        return []
    headers = dict(_BILI_HEADERS)
    headers["Cookie"] = cookie.strip() if cookie and cookie.strip() else _get_anon_cookie()
    urls = []
    try:
        cid = None
        real_bvid = bvid
        if "::cid=" in bvid:
            real_bvid, cid_str = bvid.split("::cid=", 1)
            if cid_str.isdigit():
                cid = int(cid_str)
        if not cid:
            v_req = urllib.request.Request(f"https://api.bilibili.com/x/web-interface/view?bvid={urllib.parse.quote(real_bvid)}", headers=headers)
            with urllib.request.urlopen(v_req, timeout=5, context=_SSL_CTX) as r:
                v_data = json.loads(r.read().decode("utf-8"))
            cid = v_data.get("data", {}).get("cid")
        if not cid:
            return []
        # Prefer progressive HTML5 MP4 (qn=16 for minimal video overhead + fast audio buffering)
        try:
            h5_req = urllib.request.Request(
                f"https://api.bilibili.com/x/player/playurl?bvid={urllib.parse.quote(real_bvid)}&cid={cid}&qn=16&fnval=1&platform=html5",
                headers=headers,
            )
            with urllib.request.urlopen(h5_req, timeout=4, context=_SSL_CTX) as r:
                h5_data = json.loads(r.read().decode("utf-8"))
            for d in (h5_data.get("data", {}).get("durl", []) or []):
                for u in [d.get("url"), *(d.get("backup_url") or [])]:
                    if u and u not in urls:
                        urls.append(u)
            if urls:
                return urls
        except Exception:
            pass
        p_req = urllib.request.Request(
            f"https://api.bilibili.com/x/player/playurl?bvid={urllib.parse.quote(real_bvid)}&cid={cid}&fnval=16&qn=64",
            headers=headers,
        )
        with urllib.request.urlopen(p_req, timeout=5, context=_SSL_CTX) as r:
            p_data = json.loads(r.read().decode("utf-8"))
        audios = p_data.get("data", {}).get("dash", {}).get("audio", []) or []
        _PREF_ORDER = {30280: 0, 30232: 1, 30216: 2, 30251: 3, 30250: 4}
        audios_sorted = sorted(audios, key=lambda a: _PREF_ORDER.get(a.get("id"), 5))
        for a in audios_sorted:
            for u in [a.get("baseUrl") or a.get("base_url"), *(a.get("backupUrl") or a.get("backup_url") or [])]:
                if u and u not in urls:
                    urls.append(u)
        durl = p_data.get("data", {}).get("durl", []) or []
        for d in durl:
            u = d.get("url")
            if u and u not in urls:
                urls.append(u)
    except Exception as e:
        print(f"[Bilibili] get_audio_urls error: {e}")
    return urls


def get_audio_url(bvid: str, cookie: str = "") -> str:
    urls = get_audio_urls(bvid, cookie=cookie)
    return urls[0] if urls else ""


def resolve_url_to_bvid(text: str, cookie: str = "") -> tuple:
    """Resolve a Bilibili URL, b23.tv short link, share text, avID, or BV ID into (bvid, part_p)."""
    raw = (text or "").strip()
    if not raw:
        return ("", 1)

    part_p = 1
    m_p = re.search(r"[?&]p=(\d+)", raw, re.IGNORECASE)
    if m_p:
        part_p = max(1, int(m_p.group(1)))

    m_bv = re.search(r"(BV[0-9A-Za-z]{10})", raw)
    if m_bv:
        return (m_bv.group(1), part_p)

    # Resolve short links (b23.tv / bili2233.cn) or full URLs
    m_url = re.search(r"https?://[^\s<>\"'）】]+", raw)
    target_url = m_url.group(0) if m_url else ""
    if target_url and any(host in target_url.lower() for host in ("b23.tv", "bili2233.cn")):
        try:
            headers = {"User-Agent": DEFAULT_UA}
            req = urllib.request.Request(target_url, headers=headers)
            with urllib.request.urlopen(req, timeout=5, context=_SSL_CTX) as resp:
                final_url = resp.geturl() or ""
            m_fp = re.search(r"[?&]p=(\d+)", final_url, re.IGNORECASE)
            if m_fp:
                part_p = max(1, int(m_fp.group(1)))
            m_fbv = re.search(r"(BV[0-9A-Za-z]{10})", final_url)
            if m_fbv:
                return (m_fbv.group(1), part_p)
            raw = final_url + " " + raw
        except Exception as e:
            print(f"[Bilibili] resolve short link error: {e}")

    m_av = re.search(r"(?:video/)?av(\d+)", raw, re.IGNORECASE)
    if m_av:
        aid = m_av.group(1)
        headers = dict(_BILI_HEADERS)
        headers["Cookie"] = cookie.strip() if cookie and cookie.strip() else _get_anon_cookie()
        try:
            req = urllib.request.Request(f"https://api.bilibili.com/x/web-interface/view?aid={aid}", headers=headers)
            with urllib.request.urlopen(req, timeout=5, context=_SSL_CTX) as r:
                d = json.loads(r.read().decode("utf-8")).get("data", {}) or {}
            if d.get("bvid"):
                return (d["bvid"], part_p)
        except Exception as e:
            print(f"[Bilibili] av->bvid error: {e}")

    return ("", 1)
