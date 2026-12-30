import re
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from .sources import netease, qq_music, local_music
from .sources.http_client import http_get_json, http_post_json

LRC_LINE_RE = re.compile(r"^((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$")


def search_lrclib(title: str, artist: str = "") -> list:
    q = f"{title} {artist}".strip()
    if not q:
        return []
    url = "https://lrclib.net/api/search?" + urllib.parse.urlencode({"q": q})
    try:
        data = http_get_json(url, timeout=8)
        if not isinstance(data, list):
            return []
        results = []
        for item in data[:6]:
            lrc = item.get("syncedLyrics") or item.get("plainLyrics") or ""
            if lrc:
                results.append({
                    "source": "lrclib",
                    "source_label": "LRCLIB",
                    "title": item.get("trackName", title),
                    "artist": item.get("artistName", artist),
                    "lrc": lrc,
                    "tlyric": "",
                })
        return results
    except Exception as e:
        print(f"[Lyrics] LRCLIB error: {e}")
        return []


def _clean_title_for_match(t: str) -> str:
    s = re.sub(r"[【】\[\]()（）《》「」『』]", " ", t or "").lower()
    return re.sub(r"\s+", " ", s).strip()


def _is_lyrics_match(target_title: str, cand_title: str, min_ratio: float = 0.55) -> bool:
    a = _clean_title_for_match(target_title)
    b = _clean_title_for_match(cand_title)
    if not a or not b:
        return False
    if a == b or (len(a) >= 3 and a in b) or (len(b) >= 3 and b in a):
        return True
    return SequenceMatcher(None, a, b).ratio() >= min_ratio


def search_lyrics(title: str, artist: str = "", source: str = "", raw_id: str = "", file_path: str = "", cookies: dict = None, local_only: bool = False) -> dict:
    cookies = cookies or {}
    candidates = []

    # 1. Local sidecar .lrc
    if file_path:
        local_lrc = local_music.get_local_lrc(file_path)
        if local_lrc:
            candidates.append({
                "source": "local",
                "source_label": "本地 .lrc",
                "title": title,
                "artist": artist,
                "lrc": local_lrc,
                "tlyric": "",
            })

    if local_only:
        return {"best": candidates[0] if candidates else None, "candidates": candidates}

    # 2. Direct source lookup
    if source == "netease" and raw_id:
        res = netease.get_lyrics(raw_id, cookie=cookies.get("netease", ""))
        if res.get("lrc"):
            candidates.append({
                "source": "netease",
                "source_label": "网易云歌词",
                "title": title,
                "artist": artist,
                "lrc": res["lrc"],
                "tlyric": res.get("tlyric", ""),
            })
    elif source == "qq" and raw_id:
        res = qq_music.get_lyrics(raw_id, cookie=cookies.get("qq", ""))
        if res.get("lrc"):
            candidates.append({
                "source": "qq",
                "source_label": "QQ 音乐歌词",
                "title": title,
                "artist": artist,
                "lrc": res["lrc"],
                "tlyric": res.get("tlyric", ""),
            })

    # Bilibili's artist field is the uploader, not necessarily the performer.
    if source == "bilibili":
        song = re.search(r"《([^《》]+)》", title)
        if song:
            title = song.group(1).strip()
        else:
            cleaned = re.sub(r"【[^】]*】|\[[^\]]*\]", " ", title)
            cleaned = re.sub(r"(?i)\b(?:official (?:music )?video|mv|4k|1080p|lyrics?)\b", " ", cleaned)
            title = " ".join(cleaned.split()).strip(" -|｜") or title
        artist = ""

    # 3. Cross-platform fallback search
    query = f"{title} {artist}".strip()
    if query and source != "youtube":
        def _fetch_netease_by_query():
            songs = netease.search(query, limit=2, cookie=cookies.get("netease", ""))
            out = []
            for s in songs:
                if s["raw_id"] == raw_id and source == "netease":
                    continue
                if not _is_lyrics_match(title, s.get("title", "")):
                    continue
                ly = netease.get_lyrics(s["raw_id"], cookie=cookies.get("netease", ""))
                if ly.get("lrc"):
                    out.append({
                        "source": "netease",
                        "source_label": "网易云歌词",
                        "title": s["title"],
                        "artist": s["artist"],
                        "lrc": ly["lrc"],
                        "tlyric": ly.get("tlyric", ""),
                    })
            return out

        def _fetch_qq_by_query():
            songs = qq_music.search(query, limit=2, cookie=cookies.get("qq", ""))
            out = []
            for s in songs:
                if s["raw_id"] == raw_id and source == "qq":
                    continue
                if not _is_lyrics_match(title, s.get("title", "")):
                    continue
                ly = qq_music.get_lyrics(s["raw_id"], cookie=cookies.get("qq", ""))
                if ly.get("lrc"):
                    out.append({
                        "source": "qq",
                        "source_label": "QQ 音乐歌词",
                        "title": s["title"],
                        "artist": s["artist"],
                        "lrc": ly["lrc"],
                        "tlyric": ly.get("tlyric", ""),
                    })
            return out

        with ThreadPoolExecutor(max_workers=3) as pool:
            # Artist aliases in video titles may be localized. Keep a title-only fallback.
            f_lrclib = pool.submit(search_lrclib, title, "" if re.search(r"[a-zA-Z]", title) and re.search(r"[一-鿿]", artist) else artist)
            f_ne = pool.submit(_fetch_netease_by_query)
            f_qq = pool.submit(_fetch_qq_by_query)
            for fut in (f_ne, f_qq, f_lrclib):
                try:
                    for item in fut.result(timeout=10):
                        if _is_lyrics_match(title, item.get("title", "")):
                            candidates.append(item)
                except Exception:
                    pass

    if not source:
        def rank(item):
            name = _clean_title_for_match(item.get("title"))
            singer = _clean_title_for_match(item.get("artist"))
            wanted = _clean_title_for_match(artist)
            return (
                name == _clean_title_for_match(title),
                bool(wanted and wanted in singer),
                bool(LRC_LINE_RE.match(item["lrc"].lstrip())),
            )
        candidates.sort(key=rank, reverse=True)

    best = candidates[0] if candidates else {"source": "none", "source_label": "无", "lrc": "", "tlyric": ""}
    return {
        "best": best,
        "candidates": candidates,
    }


def _call_llm(prompt: str, llm_cfg: dict) -> str:
    api_key = (llm_cfg or {}).get("api_key", "").strip()
    provider = (llm_cfg or {}).get("provider", "openai").lower()
    base_url = (llm_cfg or {}).get("base_url", "https://api.openai.com/v1").rstrip("/")
    model = (llm_cfg or {}).get("model", "gpt-4o-mini")

    if provider == "ollama":
        url = f"{base_url}/api/chat"
        payload = {
            "model": model or "llama3",
            "messages": [{"role": "user", "content": prompt}],
            "stream": False,
        }
        data = http_post_json(url, payload, timeout=30)
        return data.get("message", {}).get("content", "").strip()

    if not api_key:
        raise RuntimeError("No API key configured")

    if provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model or 'gemini-2.0-flash'}:generateContent?key={api_key}"
        payload = {"contents": [{"parts": [{"text": prompt}]}]}
        data = http_post_json(url, payload, timeout=30)
        return (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
            .strip()
        )

    # OpenAI-compatible (OpenAI, DeepSeek, Moonshot, Qwen, etc.)
    url = f"{base_url}/chat/completions"
    payload = {
        "model": model or "gpt-4o-mini",
        "messages": [
            {"role": "system", "content": "You are a professional lyricist and translator. Output clean LRC format when requested."},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.7,
    }
    headers = {"Authorization": f"Bearer {api_key}"}
    data = http_post_json(url, payload, headers=headers, timeout=30)
    return data["choices"][0]["message"]["content"].strip()


def generate_lyrics(title: str, artist: str = "", style: str = "流行", mood: str = "温暖", language: str = "中文", duration: int = 180, llm_cfg: dict = None) -> dict:
    prompt = (
        f"请为歌曲《{title}》（歌手：{artist or '未知'}）创作一份带时间轴的 LRC 歌词。\n"
        f"风格：{style}，情绪：{mood}，语言：{language}，歌曲时长约 {duration or 180} 秒。\n"
        f"要求：严格输出标准 LRC 格式（每行以 [mm:ss.xx] 开头），包含主歌、副歌、桥段，不要输出多余解释。"
    )
    try:
        text = _call_llm(prompt, llm_cfg)
        # Strip markdown fences if present
        text = re.sub(r"^```[a-zA-Z]*\n?", "", text)
        text = re.sub(r"\n?```$", "", text).strip()
        if text:
            return {"mode": "ai", "lrc": text}
    except Exception as e:
        print(f"[Lyrics] LLM generate fallback ({e})")

    # Smart structured LRC template fallback when no LLM API key is configured
    t_title = title or "未命名旋律"
    t_artist = artist or "Vinora AI"
    if language.lower().startswith("en"):
        lines = [
            f"[00:00.00] {t_title} - {t_artist}",
            f"[00:06.00] Style: {style} · Mood: {mood}",
            "[00:14.00] City lights are fading in the midnight rain",
            "[00:22.00] Every quiet melody calls out your name",
            "[00:30.00] Shadows dancing softly on the windowpane",
            "[00:38.00] Hold onto the rhythm till we meet again",
            "[00:48.00] (Chorus)",
            f"[00:52.00] Sing along to {t_title} under silver skies",
            "[01:00.00] Let the music carry us where the ocean lies",
            "[01:08.00] Time is slowing down inside this gentle sound",
            "[01:16.00] Every lost horizon now is finally found",
            "[01:28.00] (Bridge)",
            "[01:32.00] Echoes in the stereo, warm and crystal clear",
            "[01:40.00] Even when the night is cold, your voice is near",
            "[01:52.00] (Outro)",
            f"[02:00.00] {t_title} keeps playing through the dawn...",
        ]
    else:
        lines = [
            f"[00:00.00] {t_title} - {t_artist}",
            f"[00:05.00] 风格：{style} · 氛围：{mood}（智能模板生成，可在设置中配置 AI Key 获得定制歌词）",
            "[00:12.00] 夜色缓缓落在了窗台",
            "[00:20.00] 耳机里的旋律轻轻把心打开",
            "[00:28.00] 风吹过街角未完的对白",
            "[00:36.00] 把所有的故事写进这一拍",
            "[00:45.00] (副歌)",
            f"[00:48.00] 当《{t_title}》的音符再次响起",
            "[00:56.00] 穿过人海听见彼此的呼吸",
            "[01:04.00] 就算时间会带走旧日记忆",
            "[01:12.00] 这一刻的微光依然留在心底",
            "[01:24.00] (间奏 / 桥段)",
            "[01:32.00] 星辰和晚风都在安静聆听",
            "[01:40.00] 每一句歌词都像远方的回音",
            "[01:52.00] (尾声)",
            f"[02:00.00] 在《{t_title}》的余韵里慢慢天明",
        ]
    return {"mode": "template", "lrc": "\n".join(lines)}


def _google_translate_batch(texts: list, target_lang: str) -> list:
    if not texts:
        return []
    joined = "\n".join(texts)
    url = (
        "https://translate.googleapis.com/translate_a/single?"
        + urllib.parse.urlencode({
            "client": "gtx",
            "sl": "auto",
            "tl": target_lang,
            "dt": "t",
            "q": joined,
        })
    )
    data = http_get_json(url, timeout=12)
    translated_full = "".join(seg[0] for seg in data[0] if seg and seg[0])
    parts = translated_full.split("\n")
    while len(parts) < len(texts):
        parts.append("")
    return parts[:len(texts)]


def translate_lyrics(lrc_text: str, target_lang: str = "zh-CN", llm_cfg: dict = None) -> dict:
    if not lrc_text.strip():
        return {"mode": "none", "tlyric": ""}

    # Parse timestamps vs lyric text
    parsed = []
    texts_to_translate = []
    for raw_line in lrc_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m = LRC_LINE_RE.match(line)
        if m:
            ts, content = m.group(1), m.group(2).strip()
            parsed.append((ts, content))
            if content and not re.match(r"^\[.*\]$", content):
                texts_to_translate.append(content)
        else:
            # Skip metadata tags like [ti:...] [ar:...]
            if re.match(r"^\[(ti|ar|al|by|offset):", line, re.IGNORECASE):
                continue
            parsed.append(("", line))
            texts_to_translate.append(line)

    if not texts_to_translate:
        return {"mode": "none", "tlyric": ""}

    # Try LLM first if API key is configured
    if llm_cfg and (llm_cfg.get("api_key") or llm_cfg.get("provider") == "ollama"):
        try:
            prompt = (
                f"请将以下 LRC 歌词逐行翻译成 {target_lang}，严格保留每行开头的 [mm:ss.xx] 时间戳，不要合并或删减行，也不要输出多余解释：\n\n"
                + lrc_text
            )
            out = _call_llm(prompt, llm_cfg)
            out = re.sub(r"^```[a-zA-Z]*\n?", "", out)
            out = re.sub(r"\n?```$", "", out).strip()
            if out:
                return {"mode": "ai", "tlyric": out}
        except Exception as e:
            print(f"[Lyrics] LLM translate fallback ({e})")

    # Fallback: Google Translate GTX endpoint in chunks
    try:
        translated_lines = []
        chunk_size = 25
        for i in range(0, len(texts_to_translate), chunk_size):
            chunk = texts_to_translate[i:i + chunk_size]
            translated_lines.extend(_google_translate_batch(chunk, target_lang))

        idx = 0
        out_lines = []
        for ts, content in parsed:
            if content and not re.match(r"^\[.*\]$", content):
                tr = translated_lines[idx] if idx < len(translated_lines) else content
                idx += 1
                out_lines.append(f"{ts}{tr}" if ts else tr)
            else:
                out_lines.append(f"{ts}{content}" if ts else content)
        return {"mode": "translate_api", "tlyric": "\n".join(out_lines)}
    except Exception as e:
        print(f"[Lyrics] Translate error: {e}")
        return {"mode": "error", "tlyric": "", "error": str(e)}
