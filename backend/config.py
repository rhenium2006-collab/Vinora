import json
import os
import threading
import tempfile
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


def require_volume(path):
    path = Path(path).expanduser().resolve()
    if len(path.parts) >= 3 and path.parts[1] == "Volumes":
        if not os.path.ismount(Path(*path.parts[:3])):
            raise OSError("Connect the external drive and retry.")


def _write_private(path, data):
    require_volume(path)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as tmp:
        try:
            json.dump(data, tmp, ensure_ascii=False, indent=2)
            tmp.flush()
            os.fsync(tmp.fileno())
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def ensure_data_dir():
    for directory in (DATA_DIR, CACHE_DIR):
        require_volume(directory)
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)


def load_config() -> dict:
    ensure_data_dir()
    with _lock:
        if not CONFIG_PATH.exists():
            save_config_unlocked(DEFAULT_CONFIG)
            return json.loads(json.dumps(DEFAULT_CONFIG))
        try:
            if CONFIG_PATH.stat().st_mode & 0o077:
                CONFIG_PATH.chmod(0o600)
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            merged = json.loads(json.dumps(DEFAULT_CONFIG))
            for k, v in data.items():
                if isinstance(v, dict) and isinstance(merged.get(k), dict):
                    merged[k].update(v)
                else:
                    merged[k] = v
            return merged
        except (ValueError, AttributeError) as exc:
            raise OSError("Configuration unreadable") from exc


def save_config_unlocked(cfg: dict):
    ensure_data_dir()
    _write_private(CONFIG_PATH, cfg)


def save_config(cfg: dict) -> dict:
    with _lock:
        save_config_unlocked(cfg)
    return load_config()


def load_library() -> dict:
    ensure_data_dir()
    with _lock:
        if not LIBRARY_PATH.exists():
            _write_private(LIBRARY_PATH, DEFAULT_LIBRARY)
            return json.loads(json.dumps(DEFAULT_LIBRARY))
        try:
            with open(LIBRARY_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except ValueError as exc:
            raise OSError("Library unreadable") from exc


def save_library(lib: dict) -> dict:
    ensure_data_dir()
    with _lock:
        _write_private(LIBRARY_PATH, lib)
    return lib


def load_overrides() -> dict:
    ensure_data_dir()
    with _lock:
        if not OVERRIDES_PATH.exists():
            return {}
        try:
            with open(OVERRIDES_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except ValueError as exc:
            raise OSError("Metadata unreadable") from exc


def save_overrides(overrides: dict) -> dict:
    ensure_data_dir()
    with _lock:
        _write_private(OVERRIDES_PATH, overrides)
    return overrides
