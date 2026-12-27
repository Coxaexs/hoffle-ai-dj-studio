"""Local configuration and persistent user settings for Hoffle AI DJ Studio.

All user data (library index, analysis cache, stems, word timings, DJ brain,
custom mixes, recordings, and connected data repos) lives inside DATA_DIR
(default: ~/.hoffle-dj, overridable with HOFFLE_DATA_DIR). Nothing user-specific
is ever written inside the source repository.
"""

import json
import os
import threading
from pathlib import Path

APP_NAME = "Hoffle AI DJ Studio"
APP_VERSION = "0.1.0"

DEFAULT_DATA_DIR = Path.home() / ".hoffle-dj"
DATA_DIR = Path(os.environ.get("HOFFLE_DATA_DIR") or DEFAULT_DATA_DIR).expanduser().resolve()

BRAIN_DIR = DATA_DIR / "dj_brain"
STEMS_CACHE_DIR = DATA_DIR / "stems_cache"
LOOPS_DIR = DATA_DIR / "loops"
LYRICS_DIR = DATA_DIR / "lyrics"
RECORDINGS_DIR = DATA_DIR / "recordings"
REPOS_DIR = DATA_DIR / "repos"
MODELS_DIR = DATA_DIR / "models"
SETTINGS_PATH = DATA_DIR / "settings.json"
LIBRARY_PATH = DATA_DIR / "library.json"

STEMS_ENABLED = True

DEFAULT_SETTINGS = {
    "music_folders": [],
    "audio_output": "web",          # "web" (AudioWorklet low-latency stream) | "native" (PortAudio) | "both"
    "native_device": None,
    "target_lufs": -10.0,
    "lufs_enabled": True,
    "keylock_enabled": True,
    "stems_enabled": True,
    "stems_model": "htdemucs",      # "htdemucs" (fast) | "htdemucs_ft" (studio)
    "stems_extra_6s": False,        # also split guitar & piano with htdemucs_6s
    "stems_shifts": 1,
    "stems_cache_gb": 20.0,
    "stems_on_the_go": True,        # split tracks automatically in background when loaded on a deck
    "lyrics_enabled": True,
    "lyrics_lrclib": True,          # free open-source synced lyrics (no API key)
    "lyrics_whisper_enabled": True, # fallback to local Whisper when online lyrics are missing
    "whisper_model": "small",       # tiny | base | small | medium | large-v3-turbo
    "lyrics_mms_align": True,       # word/letter forced alignment on vocal stem when available
    "musixmatch_api_key": "",       # optional user-provided RapidAPI key
    "musixmatch_host": "musixmatch-lyrics-songs.p.rapidapi.com",
    "genius_api_key": "",           # optional user-provided Genius token
    "custom_lyrics_url": "",        # optional custom user scraper/endpoint URL
    "recording_format": "flac",     # flac | wav | mp3
    "data_repos": [],               # connected ai-dj-data repos [{id, name, url, path, branch, last_sync, auto_sync}]
    "auto_sync_repos": True,        # pull & merge connected ai-dj-data Git repos on startup
    "active_export_repo": None,
    "ui_mode": "pro",               # simple | pro | club
    "language": "auto",             # auto | en | tr
}

_lock = threading.RLock()
_cache = None


def ensure_dirs():
    for d in (DATA_DIR, BRAIN_DIR, STEMS_CACHE_DIR, LOOPS_DIR, LYRICS_DIR, RECORDINGS_DIR, REPOS_DIR, MODELS_DIR):
        d.mkdir(parents=True, exist_ok=True)


def load_settings() -> dict:
    global _cache
    with _lock:
        ensure_dirs()
        if _cache is not None:
            return dict(_cache)
        merged = dict(DEFAULT_SETTINGS)
        if SETTINGS_PATH.exists():
            try:
                raw = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    merged.update(raw)
            except (OSError, ValueError):
                pass
        _cache = merged
        return dict(_cache)


def save_settings(updates: dict) -> dict:
    global _cache
    with _lock:
        ensure_dirs()
        current = load_settings()
        for key, value in (updates or {}).items():
            if key in DEFAULT_SETTINGS:
                current[key] = value
        tmp = SETTINGS_PATH.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, SETTINGS_PATH)
        _cache = current
        return dict(_cache)


def reload_settings():
    global _cache
    with _lock:
        _cache = None
    return load_settings()
