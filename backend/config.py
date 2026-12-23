import json
import os
import threading
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
LIBRARY_DIR = Path.home() / "Library"
DATA_DIR = Path(os.environ.get("VINORA_DATA_DIR") or LIBRARY_DIR / "Application Support" / "Vinora")
# Keep disposable profiles isolated even if only the data path is overridden.
CACHE_DIR = Path(os.environ.get("VINORA_CACHE_DIR") or (
    DATA_DIR / "cache" if os.environ.get("VINORA_DATA_DIR") else LIBRARY_DIR / "Caches" / "Vinora"
))
COVERS_DIR = DATA_DIR / "covers"
CONFIG_PATH = DATA_DIR / "config.json"
LIBRARY_PATH = DATA_DIR / "library.json"
OVERRIDES_PATH = DATA_DIR / "local_overrides.json"

_lock = threading.Lock()

DEFAULT_CONFIG = {
    "local_folders": [],
    "icloud_enabled": False,
    "webdav_accounts": [],
    "cloud_links": [],
    "cookies": {
        "netease": "",
        "qq": "",
        "bilibili": "",
    },
    "spotify": {
        "client_id": "",
        "client_secret": "",
    },
    "llm": {
        "provider": "openai",
        "base_url": "https://api.openai.com/v1",
        "api_key": "",
        "model": "gpt-4o-mini",
    },
    "apple_country": "cn",
}

DEFAULT_LIBRARY = {
    "favorites": [],
    "recent": [],
    "playlists": [
        {"id": "pl_default", "name": "我喜欢的音乐", "tracks": []}
    ],
}


def ensure_data_dir():
    for directory in (DATA_DIR, CACHE_DIR):
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)


def load_config() -> dict:
    ensure_data_dir()
    with _lock:
        if not CONFIG_PATH.exists():
            save_config_unlocked(DEFAULT_CONFIG)
            return json.loads(json.dumps(DEFAULT_CONFIG))
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            merged = json.loads(json.dumps(DEFAULT_CONFIG))
            for k, v in data.items():
                if isinstance(v, dict) and isinstance(merged.get(k), dict):
                    merged[k].update(v)
                else:
                    merged[k] = v
            return merged
        except Exception:
            return json.loads(json.dumps(DEFAULT_CONFIG))


def save_config_unlocked(cfg: dict):
    ensure_data_dir()
    with open(CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)


def save_config(cfg: dict) -> dict:
    with _lock:
        save_config_unlocked(cfg)
    return load_config()


def load_library() -> dict:
    ensure_data_dir()
    with _lock:
        if not LIBRARY_PATH.exists():
            with open(LIBRARY_PATH, "w", encoding="utf-8") as f:
                json.dump(DEFAULT_LIBRARY, f, ensure_ascii=False, indent=2)
            return json.loads(json.dumps(DEFAULT_LIBRARY))
        try:
            with open(LIBRARY_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return json.loads(json.dumps(DEFAULT_LIBRARY))


def save_library(lib: dict) -> dict:
    ensure_data_dir()
    with _lock:
        with open(LIBRARY_PATH, "w", encoding="utf-8") as f:
            json.dump(lib, f, ensure_ascii=False, indent=2)
    return lib


def load_overrides() -> dict:
    ensure_data_dir()
    with _lock:
        if not OVERRIDES_PATH.exists():
            return {}
        try:
            with open(OVERRIDES_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}


def save_overrides(overrides: dict) -> dict:
    ensure_data_dir()
    with _lock:
        with open(OVERRIDES_PATH, "w", encoding="utf-8") as f:
            json.dump(overrides, f, ensure_ascii=False, indent=2)
    return overrides
