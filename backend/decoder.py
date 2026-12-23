import hashlib
import shutil
import subprocess
from pathlib import Path
from backend.config import CACHE_DIR, require_volume

DECODE_CACHE_DIR = CACHE_DIR / "decode_cache"
NATIVE_WEBKIT_EXTS = {".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg"}
TRANSCODE_EXTS = {".aiff", ".aif", ".caf", ".alac", ".wma", ".ape", ".opus", ".wv"}


def get_capabilities() -> dict:
    return {
        "afconvert": bool(shutil.which("afconvert")),
        "afinfo": bool(shutil.which("afinfo")),
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "webaudio_eq": True,
    }


def probe_audio(file_path: str) -> dict:
    p = Path(file_path)
    if not p.exists():
        return {"error": "File not found"}

    size_bytes = p.stat().st_size
    ext = p.suffix.lower().lstrip(".")
    info = {
        "format": ext.upper(),
        "codec": ext.upper(),
        "sample_rate": 44100,
        "channels": 2,
        "bit_depth": 16,
        "duration": 0,
        "bitrate_kbps": 0,
        "size_mb": round(size_bytes / (1024 * 1024), 2),
        "decoder_engine": "WebKit Native" if p.suffix.lower() in NATIVE_WEBKIT_EXTS else "CoreAudio (afconvert)",
    }

    if shutil.which("afinfo"):
        try:
            res = subprocess.run(["afinfo", str(p)], capture_output=True, text=True, timeout=3)
            out = res.stdout
            for line in out.splitlines():
                low = line.lower().strip()
                if "data format:" in low:
                    # e.g. Data format:     2 ch,  44100 Hz, 'lpcm' (0x0000000C) 16-bit little-endian signed integer
                    parts = line.split(":", 1)[1].strip()
                    if "ch," in parts:
                        try:
                            info["channels"] = int(parts.split("ch,")[0].strip())
                        except Exception:
                            pass
                    if "Hz" in parts:
                        try:
                            hz_part = parts.split("Hz")[0].split(",")[-1].strip()
                            info["sample_rate"] = int(float(hz_part))
                        except Exception:
                            pass
                    if "-bit" in parts:
                        try:
                            b_part = parts.split("-bit")[0].split()[-1]
                            info["bit_depth"] = int(b_part)
                        except Exception:
                            pass
                    if "'" in parts:
                        try:
                            codec_code = parts.split("'")[1].strip()
                            if codec_code:
                                info["codec"] = codec_code.upper()
                        except Exception:
                            pass
                elif "estimated duration:" in low:
                    try:
                        dur_str = line.split(":", 1)[1].replace("sec", "").strip()
                        info["duration"] = int(float(dur_str))
                    except Exception:
                        pass
                elif "bit rate:" in low:
                    try:
                        br_str = line.split(":", 1)[1].split()[0]
                        info["bitrate_kbps"] = int(int(br_str) / 1000)
                    except Exception:
                        pass
        except Exception:
            pass

    if info["bitrate_kbps"] == 0 and info["duration"] > 0:
        info["bitrate_kbps"] = int((size_bytes * 8) / info["duration"] / 1000)

    return info


def transcode_to_wav_cached(file_path: str) -> str:
    """Decode non-browser-native audio formats to WAV using macOS CoreAudio (afconvert) or ffmpeg."""
    p = Path(file_path)
    require_volume(DECODE_CACHE_DIR)
    DECODE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    h = hashlib.md5(f"{file_path}:{p.stat().st_mtime}".encode("utf-8")).hexdigest()[:16]
    out_wav = DECODE_CACHE_DIR / f"{h}.wav"
    if out_wav.exists() and out_wav.stat().st_size > 0:
        return str(out_wav)

    if shutil.which("afconvert") and p.suffix.lower() in {".aiff", ".aif", ".caf", ".alac", ".m4a", ".mp3", ".flac", ".aac", ".ac3"}:
        res = subprocess.run(
            ["afconvert", "-f", "WAVE", "-d", "LEI16", str(p), str(out_wav)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode == 0 and out_wav.exists():
            return str(out_wav)

    if shutil.which("ffmpeg"):
        res = subprocess.run(
            ["ffmpeg", "-y", "-i", str(p), "-vn", "-acodec", "pcm_s16le", str(out_wav)],
            capture_output=True,
            text=True,
            timeout=45,
        )
        if res.returncode == 0 and out_wav.exists():
            return str(out_wav)

    return file_path
