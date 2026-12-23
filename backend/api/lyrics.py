
from backend import lyrics_service


def post_lyrics_search(handler, body, cfg):
    res = lyrics_service.search_lyrics(
        title=body.get("title", ""),
        artist=body.get("artist", ""),
        source=body.get("source", ""),
        raw_id=body.get("raw_id", ""),
        file_path=body.get("file_path", ""),
        cookies=cfg.get("cookies", {}),
        local_only=bool(body.get("local_only", False)),
    )
    handler._send_json(res)


def post_lyrics_generate(handler, body, cfg):
    res = lyrics_service.generate_lyrics(
        title=body.get("title", ""),
        artist=body.get("artist", ""),
        style=body.get("style", "流行"),
        mood=body.get("mood", "温暖"),
        language=body.get("language", "中文"),
        duration=int(body.get("duration", 180) or 180),
        llm_cfg=cfg.get("llm", {}),
    )
    handler._send_json(res)


def post_lyrics_translate(handler, body, cfg):
    res = lyrics_service.translate_lyrics(
        lrc_text=body.get("lrc", ""),
        target_lang=body.get("target_lang", "zh-CN"),
        llm_cfg=cfg.get("llm", {}),
    )
    handler._send_json(res)
