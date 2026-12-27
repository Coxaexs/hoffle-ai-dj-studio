"""Even out library songs in Hoffle rooms with their measured loudness.

Hoffle rooms decode each file as it is (huddle_voice has no loudnorm), and the
library spans about -31 to -5 LUFS (median -10): one song is quiet, the next
blares. Oracle's prep worker measures every song once (EBU R128 loudness and
true peak, huddle scripts/oracle-prep), and prep_sync.py drops the results
here as music_lufs.json, keyed by the YouTube id in the file name.

filters_for(path) gives the ffmpeg filters that bring one file to TARGET_LUFS:
a fixed gain for the whole song (so its own dynamics stay), plus a peak
limiter only when that gain would push peaks over the ceiling. The target is
the library's median, so songs streamed from YouTube (not measured, played as
they are) sit at about the same level as the ones from disk.

MUSIC_LUFS=0 turns it off; MUSIC_TARGET_LUFS moves the target.
"""

import hashlib
import json
import logging
import os
import re
import time

import subprocess
from .. import config as _cfg

HERE = str(_cfg.DATA_DIR)
FILE = os.environ.get("MUSIC_LUFS_FILE") or str(_cfg.DATA_DIR / "music_lufs.json")
MUSICS_DIR = os.path.join(HERE, "musics")
ENABLED = os.environ.get("MUSIC_LUFS", "1").strip() != "0"
TARGET_LUFS = float(os.environ.get("MUSIC_TARGET_LUFS") or -10.0)
MAX_CUT_DB = 9.0
MAX_BOOST_DB = 6.0
#: Peaks above this after the gain get the limiter.
CEILING_DB = -1.0
#: ~-1.5 dBFS (a sample-peak limiter: leaves room for inter-sample peaks); level=disabled
#: stops alimiter from turning the result back up.
LIMITER = "alimiter=limit=0.841:attack=5:release=60:level=disabled"
#: Seconds between looks at the file's mtime.
RECHECK_SECONDS = 60

logger = logging.getLogger("MusicBot.Lufs")
_ID = re.compile(r"\[([A-Za-z0-9_-]{6,20})\]")
_state = {"checked": 0.0, "mtime": None, "data": {}}


def _table() -> dict:
    now = time.monotonic()
    if now - _state["checked"] < RECHECK_SECONDS:
        return _state["data"]
    _state["checked"] = now
    try:
        mtime = os.stat(FILE).st_mtime
    except OSError:
        _state["mtime"], _state["data"] = None, {}
        return _state["data"]
    if mtime != _state["mtime"]:
        try:
            with open(FILE, encoding="utf-8") as fh:
                data = json.load(fh)
            _state["data"] = data if isinstance(data, dict) else {}
            _state["mtime"] = mtime
        except (OSError, ValueError) as error:
            logger.warning("Could not read %s: %s", FILE, error)
    return _state["data"]


def song_key(path: str) -> str | None:
    """The music_lufs.json key for a file (YouTube [id] if present, else stable path hash), or None for a URL."""
    if not path or "://" in path or path.startswith("library:"):
        return None
    full = os.path.abspath(path)
    match = _ID.search(os.path.basename(full))
    if match:
        return match.group(1)
    return hashlib.sha1(full.encode("utf-8")).hexdigest()[:12]


def measure_lufs(path: str) -> dict | None:
    """Measure integrated EBU R128 loudness (LUFS) and true peak (dBTP) using ffmpeg."""
    try:
        proc = subprocess.run(
            ["ffmpeg", "-nostdin", "-i", str(path), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
            capture_output=True, text=True, timeout=120, encoding="utf-8", errors="replace",
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        text = proc.stderr or ""
        i_matches = re.findall(r"^\s*I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", text, re.MULTILINE)
        tp_matches = re.findall(r"^\s*Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", text, re.MULTILINE)
        lra_matches = re.findall(r"^\s*LRA:\s*(\d+(?:\.\d+)?)\s*LU", text, re.MULTILINE)
        if not i_matches:
            return None
        rec = {"lufs": round(float(i_matches[-1]), 2)}
        if tp_matches:
            rec["true_peak_db"] = round(float(tp_matches[-1]), 2)
        if lra_matches:
            rec["lra"] = round(float(lra_matches[-1]), 2)
        return rec
    except Exception as error:
        logger.debug("LUFS measurement failed for %s: %s", path, error)
        return None


def save_record(key: str, record: dict):
    """Persist a measured LUFS record to music_lufs.json."""
    if not key or not isinstance(record, dict):
        return
    data = dict(_table())
    data[key] = record
    os.makedirs(os.path.dirname(FILE), exist_ok=True)
    tmp = FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)
    os.replace(tmp, FILE)
    _state["data"] = data
    _state["mtime"] = os.stat(FILE).st_mtime


def gain_db(record: dict) -> float | None:
    lufs = record.get("lufs") if isinstance(record, dict) else None
    if not isinstance(lufs, (int, float)) or lufs < -70:
        return None
    return max(-MAX_CUT_DB, min(MAX_BOOST_DB, TARGET_LUFS - float(lufs)))


def filters_for(path: str) -> list:
    """ffmpeg -af filters that level this file, or [] (unknown song, a stream, or turned off)."""
    if not ENABLED:
        return []
    key = song_key(path)
    record = _table().get(key) if key else None
    gain = gain_db(record) if record else None
    if gain is None:
        return []
    peak = record.get("true_peak_db")
    needs_limiter = not isinstance(peak, (int, float)) or peak + gain > CEILING_DB
    if abs(gain) < 0.3 and not needs_limiter:
        return []
    filters = [f"volume={gain:.2f}dB"]
    if needs_limiter:
        filters.append(LIMITER)
    return filters
