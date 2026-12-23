
from backend import config
from backend.sources import apple_music
from backend.api import catalog


def get_health(handler, qs, cfg):
    handler._send_json({"ok": True, "service": "Vinora"})


def get_config(handler, qs, cfg):
    handler._send_json(cfg)


def get_library(handler, qs, cfg):
    handler._send_json(config.load_library())


def post_config(handler, body, cfg):
    updated = config.save_config(body)
    catalog.clear_cache()
    handler._send_json(updated)


def post_library(handler, body, cfg):
    updated = config.save_library(body)
    handler._send_json(updated)


def post_apple_control(handler, body, cfg):
    res = apple_music.control_music_app(
        action=body.get("action", "open"),
        query=body.get("query", ""),
    )
    handler._send_json(res)
