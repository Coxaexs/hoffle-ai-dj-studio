"""Open-source local lyrics, Whisper transcription, and MMS word-level forced alignment.

Pipeline priority (all local or user-configured):
  1. Cached word-timed lyrics (<stem_hash>.words.json) or cached track lyrics (lyrics/<id>.json)
  2. LRCLIB (free, open-source synced lyrics API — no API key required)
  3. Optional user-configured APIs: Musixmatch (RapidAPI) / Genius / custom endpoint
  4. Local Whisper (`faster-whisper`) transcription on vocal stem (or mix) with word timestamps!
  5. Optional MMS Forced Alignment (`torchaudio.pipelines.MMS_FA` + `uroman`) to snap synced/plain
     lyrics word-by-word and letter-by-letter to the track's own vocal stem for Real DJ's
     FOLLOW LYRICS mode and karaoke display.
"""

import asyncio
import json
import logging
import os
import re
import subprocess
import time
import unicodedata
from pathlib import Path
from typing import Optional

import aiohttp
import numpy as np

from .. import config
from ..engine import stems, words

logger = logging.getLogger("HoffleStudio.Lyrics")

LRC_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
LRCLIB_URL = "https://lrclib.net/api"
SR_16K = 16_000
FRAME_S = 320 / SR_16K
SPECIAL_CHARS = {"ı": "i", "ß": "ss", "ø": "o", "æ": "ae", "œ": "oe", "ł": "l", "đ": "d", "ð": "d", "þ": "th"}

_whisper_cache = {"model_name": None, "model": None}
_mms_cache = {"aligner": None}
_uroman_instance = None


def parse_lrc(lrc_text: str) -> list[list]:
    """Parse LRC synced lyrics -> sorted [[seconds, text], ...]."""
    out = []
    for raw in (lrc_text or "").splitlines():
        stamps = LRC_RE.findall(raw)
        text = LRC_RE.sub("", raw).strip()
        if not stamps:
            continue
        for m, s, frac in stamps:
            sec = int(m) * 60 + int(s)
            if frac:
                sec += int(frac) / (10 ** len(frac))
            out.append([round(sec, 2), text or "♪"])
    out.sort(key=lambda x: x[0])
    return out


def _lyrics_cache_path(track_id: str) -> Path:
    config.ensure_dirs()
    return config.LYRICS_DIR / f"{track_id}.json"


def load_cached_lyrics(track: dict) -> Optional[dict]:
    """Return cached word-timed or line-timed lyrics for a track."""
    # 1. Word-timed words.json from stems cache (highest precision)
    digest = track.get("stem_digest") or stems.lookup(track.get("keys") or ())
    if digest:
        wdata = words.load(digest)
        if wdata and wdata.get("lines"):
            return {
                "source": wdata.get("source") or ("whisper" if wdata.get("mode") == "heard" else "aligned"),
                "mode": wdata.get("mode", "aligned"),
                "offset": wdata.get("offset", 0.0),
                "word_timed": True,
                "lines": wdata["lines"],
            }
    # 2. Local track lyrics cache
    path = _lyrics_cache_path(track["id"])
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict) and (data.get("lines") or data.get("plain")):
                return data
        except (OSError, ValueError):
            pass
    return None


def save_cached_lyrics(track_id: str, data: dict):
    path = _lyrics_cache_path(track_id)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def adjust_offset(track: dict, delta_seconds: float) -> dict:
    """Shift cached lyrics timestamps by delta_seconds and persist."""
    delta = max(-60.0, min(60.0, float(delta_seconds)))
    digest = track.get("stem_digest") or stems.lookup(track.get("keys") or ())
    if digest:
        wpath = Path(words.words_path(digest))
        if wpath.exists():
            data = json.loads(wpath.read_text(encoding="utf-8"))
            for line in data.get("lines") or []:
                if line.get("at") is not None:
                    line["at"] = round(max(0.0, float(line["at"]) + delta), 3)
                if line.get("end") is not None:
                    line["end"] = round(max(0.0, float(line["end"]) + delta), 3)
                for w in line.get("words") or []:
                    if len(w) >= 2 and w[0] is not None and w[1] is not None:
                        w[0] = round(max(0.0, float(w[0]) + delta), 3)
                        w[1] = round(max(0.0, float(w[1]) + delta), 3)
            data["offset"] = round(float(data.get("offset") or 0.0) + delta, 3)
            tmp = wpath.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, wpath)
            words._cache.pop(str(wpath), None)
            return load_cached_lyrics(track) or data

    cached = load_cached_lyrics(track)
    if not cached:
        raise ValueError("No cached lyrics found to shift.")
    for line in cached.get("lines") or []:
        if isinstance(line, dict):
            if line.get("at") is not None:
                line["at"] = round(max(0.0, float(line["at"]) + delta), 3)
            if line.get("end") is not None:
                line["end"] = round(max(0.0, float(line["end"]) + delta), 3)
            for w in line.get("words") or []:
                if len(w) >= 2 and w[0] is not None and w[1] is not None:
                    w[0] = round(max(0.0, float(w[0]) + delta), 3)
                    w[1] = round(max(0.0, float(w[1]) + delta), 3)
    cached["offset"] = round(float(cached.get("offset") or 0.0) + delta, 3)
    save_cached_lyrics(track["id"], cached)
    return cached


async def fetch_lrclib(title: str, artist: str = "", album: str = "", duration: float = 0.0) -> Optional[dict]:
    """Query the free, open-source LRCLIB API (no API key required)."""
    headers = {"User-Agent": f"HoffleAIDJStudio/{config.APP_VERSION} (https://github.com/Coxaexs/hoffle-ai-dj-studio)"}
    timeout = aiohttp.ClientTimeout(total=12)
    async with aiohttp.ClientSession(headers=headers, timeout=timeout) as http:
        if artist and title:
            params = {"track_name": title, "artist_name": artist}
            if album:
                params["album_name"] = album
            if duration and duration > 10:
                params["duration"] = str(int(round(duration)))
            try:
                async with http.get(f"{LRCLIB_URL}/get", params=params) as resp:
                    if resp.status == 200:
                        item = await resp.json()
                        parsed = _lrclib_item_to_doc(item)
                        if parsed:
                            return parsed
            except Exception as exc:
                logger.debug("LRCLIB /get failed: %s", exc)

        q = f"{artist} {title}".strip() if artist else title
        if not q:
            return None
        try:
            async with http.get(f"{LRCLIB_URL}/search", params={"q": q}) as resp:
                if resp.status != 200:
                    return None
                items = await resp.json()
                if not isinstance(items, list) or not items:
                    return None
                # Prefer synced lyrics whose duration is closest to our track
                def score(it):
                    has_sync = 1 if it.get("syncedLyrics") else 0
                    dur = float(it.get("duration") or 0)
                    dur_pen = abs(dur - duration) if (dur and duration) else 15.0
                    return (-has_sync, dur_pen)

                items.sort(key=score)
                for it in items[:5]:
                    parsed = _lrclib_item_to_doc(it)
                    if parsed:
                        return parsed
        except Exception as exc:
            logger.debug("LRCLIB /search failed: %s", exc)
    return None


def _lrclib_item_to_doc(item: dict) -> Optional[dict]:
    if not isinstance(item, dict) or item.get("instrumental"):
        return None
    synced = item.get("syncedLyrics") or ""
    plain = (item.get("plainLyrics") or "").strip()
    if synced:
        raw_lines = parse_lrc(synced)
        if raw_lines:
            lines = []
            for idx, (at, text) in enumerate(raw_lines):
                nxt = raw_lines[idx + 1][0] if idx + 1 < len(raw_lines) else at + 4.0
                lines.append({"at": at, "end": round(max(at + 0.3, nxt), 2), "text": text, "words": []})
            return {
                "source": "lrclib",
                "mode": "synced",
                "word_timed": False,
                "offset": 0.0,
                "lines": lines,
                "plain": plain,
            }
    if plain:
        lines = [{"at": None, "end": None, "text": ln.strip(), "words": []} for ln in plain.splitlines() if ln.strip()]
        if lines:
            return {"source": "lrclib", "mode": "plain", "word_timed": False, "offset": 0.0, "lines": lines, "plain": plain}
    return None


async def fetch_user_musixmatch(title: str, artist: str, settings: dict) -> Optional[dict]:
    """Optional user-configured Musixmatch RapidAPI lookup (only if user supplied their own key)."""
    api_key = (settings.get("musixmatch_api_key") or "").strip()
    host = (settings.get("musixmatch_host") or "musixmatch-lyrics-songs.p.rapidapi.com").strip()
    if not api_key or not title:
        return None
    headers = {"x-rapidapi-key": api_key, "x-rapidapi-host": host}
    params = {"t": title, "a": artist or "", "type": "json"}
    timeout = aiohttp.ClientTimeout(total=12)
    try:
        async with aiohttp.ClientSession(headers=headers, timeout=timeout) as http:
            async with http.get(f"https://{host}/songs/lyrics", params=params) as resp:
                if resp.status != 200:
                    return None
                payload = await resp.json()
                if isinstance(payload, list):
                    lines = []
                    for item in payload:
                        if not isinstance(item, dict):
                            continue
                        text = (item.get("text") or "").strip()
                        at = (item.get("time") or {}).get("total")
                        if text and at is not None:
                            lines.append({"at": round(float(at), 2), "end": round(float(at) + 3.0, 2), "text": text, "words": []})
                    if lines:
                        return {"source": "musixmatch", "mode": "synced", "word_timed": False, "offset": 0.0, "lines": lines}
    except Exception as exc:
        logger.debug("User Musixmatch lookup failed: %s", exc)
    return None


async def fetch_custom_endpoint(title: str, artist: str, settings: dict) -> Optional[dict]:
    """Optional user-configured custom lyrics endpoint (GET ?artist=...&title=...)."""
    url = (settings.get("custom_lyrics_url") or "").strip()
    if not url or not title:
        return None
    timeout = aiohttp.ClientTimeout(total=12)
    try:
        async with aiohttp.ClientSession(timeout=timeout) as http:
            async with http.get(url, params={"title": title, "artist": artist or ""}) as resp:
                if resp.status != 200:
                    return None
                ctype = resp.headers.get("content-type", "")
                if "json" in ctype:
                    data = await resp.json()
                    if isinstance(data, dict) and data.get("syncedLyrics"):
                        return _lrclib_item_to_doc(data)
                    if isinstance(data, dict) and data.get("lines"):
                        return {"source": "custom", "mode": "synced", "word_timed": False, "offset": 0.0, "lines": data["lines"]}
                else:
                    text = await resp.text()
                    parsed = parse_lrc(text)
                    if parsed:
                        lines = [{"at": at, "end": at + 3.0, "text": txt, "words": []} for at, txt in parsed]
                        return {"source": "custom", "mode": "synced", "word_timed": False, "offset": 0.0, "lines": lines}
    except Exception as exc:
        logger.debug("Custom lyrics endpoint failed: %s", exc)
    return None


def _decode_16k_mono(audio_path: str, stem_digest: Optional[str] = None) -> np.ndarray:
    """Decode vocal stem (if separated!) or full audio file to mono 16 kHz float32."""
    if stem_digest and stems.has_stems(stem_digest):
        raw = stems.stems_path(stem_digest)
        if os.path.exists(raw):
            vocals = np.load(raw, mmap_mode="r")[stems.NAMES.index("vocals")]
            mono = vocals.astype(np.float32).mean(axis=1) / 32768.0
            n = len(mono) // 3 * 3
            return mono[:n].reshape(-1, 3).mean(axis=1).astype(np.float32)
        flac = stems.stems_flac_path(stem_digest)
        if os.path.exists(flac):
            ch = stems.NAMES.index("vocals") * 2
            res = subprocess.run(
                ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", flac,
                 "-af", f"pan=mono|c0=0.5*c{ch}+0.5*c{ch + 1}",
                 "-ar", str(SR_16K), "-f", "f32le", "pipe:1"],
                capture_output=True, timeout=180,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if res.returncode == 0 and len(res.stdout) > 1000:
                return np.frombuffer(res.stdout, dtype="<f4").copy()
    res = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(audio_path), "-vn",
         "-ac", "1", "-ar", str(SR_16K), "-f", "f32le", "pipe:1"],
        capture_output=True, timeout=180,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    arr = np.frombuffer(res.stdout, dtype="<f4").copy()
    if len(arr) < SR_16K * 2:
        raise RuntimeError("Could not decode audio for Whisper/alignment.")
    return arr


def _romanise(word: str) -> str:
    global _uroman_instance
    text = word.lower()
    if any(ord(c) > 0x24F for c in text):
        try:
            if _uroman_instance is None:
                import uroman
                _uroman_instance = uroman.Uroman()
            text = _uroman_instance.romanize_string(text).lower()
        except Exception:
            pass
    text = "".join(SPECIAL_CHARS.get(c, c) for c in text)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.replace("’", "'").replace("‘", "'")
    return re.sub(r"[^a-z']", "", text).strip("'")


def run_whisper_sync(audio_path: str, stem_digest: Optional[str] = None, model_name: str = "small") -> dict:
    """Transcribe audio locally using faster-whisper with word-level timestamps."""
    from faster_whisper import WhisperModel

    if _whisper_cache["model"] is None or _whisper_cache["model_name"] != model_name:
        config.ensure_dirs()
        _whisper_cache["model"] = WhisperModel(
            model_name,
            device="auto",
            compute_type="int8",
            download_root=str(config.MODELS_DIR / "whisper"),
        )
        _whisper_cache["model_name"] = model_name

    audio = _decode_16k_mono(audio_path, stem_digest)
    segments, info = _whisper_cache["model"].transcribe(
        audio,
        word_timestamps=True,
        vad_filter=True,
        beam_size=5,
    )
    lines = []
    for seg in segments:
        text = (seg.text or "").strip()
        if not text:
            continue
        wlist = []
        for w in (seg.words or []):
            wt = (w.word or "").strip()
            if not wt:
                continue
            start, end = round(float(w.start), 3), round(float(w.end), 3)
            # Even letter timing approximation when MMS is not run
            dur_ms = max(10, int((end - start) * 1000))
            letters = [int(dur_ms * (i + 1) / max(1, len(wt))) for i in range(len(wt))]
            wlist.append([start, end, wt, letters, round(float(getattr(w, "probability", 0.5) or 0.5), 3)])
        lines.append({
            "at": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "text": text,
            "words": wlist,
        })
    return {
        "source": f"whisper:{model_name}",
        "mode": "heard",
        "language": getattr(info, "language", None),
        "word_timed": True,
        "offset": 0.0,
        "lines": lines,
    }


def run_mms_alignment_sync(audio_path: str, raw_lines: list[dict], stem_digest: Optional[str] = None) -> Optional[dict]:
    """Word- and letter-level forced alignment using torchaudio MMS_FA (Hoffle hq_words algorithm)."""
    import torch
    import torchaudio
    from torchaudio.pipelines import MMS_FA

    if _mms_cache["aligner"] is None:
        os.environ.setdefault("TORCH_HOME", str(config.MODELS_DIR / "torch"))
        model = MMS_FA.get_model(with_star=True).eval()
        labels = MMS_FA.get_labels(star="*")
        _mms_cache["aligner"] = (model, labels, {c: i for i, c in enumerate(labels)})
    model, _labels, index = _mms_cache["aligner"]

    audio = _decode_16k_mono(audio_path, stem_digest)
    wav = torch.from_numpy(np.ascontiguousarray(audio))
    peak = float(wav.abs().max()) or 1.0
    wav = wav * min(1.0 / peak, 8.0) * 0.9

    chunk = 30 * SR_16K
    pad = 2 * SR_16K
    frames = []
    with torch.inference_mode():
        for start in range(0, len(wav), chunk):
            a, b = max(0, start - pad), min(len(wav), start + chunk + pad)
            out, _ = model(wav[a:b][None])
            skip = round((start - a) / 320)
            keep = round((min(len(wav), start + chunk) - start) / 320)
            frames.append(out[0, skip:skip + keep])
    emission = torch.cat(frames)

    plan = ["*"]
    where = []
    for li, line in enumerate(raw_lines):
        text = str(line.get("text") or "").strip()
        for wi, word in enumerate(re.split(r"\s+", text)):
            if not word:
                continue
            r = _romanise(word)
            where.append((li, wi, word, len(plan) if r else None))
            if r:
                plan.append(r)
        plan.append("*")

    tokens = [index[c] for w in plan for c in w if c in index]
    if not tokens or emission.shape[0] < len(tokens) * 1.05:
        return None
    targets = torch.tensor([tokens], dtype=torch.int32)
    path, scores = torchaudio.functional.forced_align(emission[None], targets, blank=0)
    spans = torchaudio.functional.merge_tokens(path[0], scores[0].exp())

    timed = []
    cursor = 0
    for w in plan:
        wlen = sum(1 for c in w if c in index)
        mine = spans[cursor:cursor + wlen]
        cursor += wlen
        if w == "*" or not mine:
            timed.append(None)
        else:
            sc = sum(s.score * (s.end - s.start) for s in mine) / max(1, sum(s.end - s.start for s in mine))
            timed.append((mine[0].start, mine[-1].end, [s.end for s in mine], sc))

    aligned_lines = [{"at": line.get("at"), "end": line.get("end"), "text": line.get("text", ""), "words": []} for line in raw_lines]
    for li, _wi, word, k in where:
        hit = timed[k] if k is not None and k < len(timed) else None
        if hit:
            f0, f1, ends, sc = hit
            s0, s1 = f0 * FRAME_S, f1 * FRAME_S
            aligned_lines[li]["words"].append([
                round(s0, 3), round(s1, 3), word,
                [round((e - f0) * FRAME_S * 1000) for e in ends],
                round(float(sc), 3),
            ])
        else:
            aligned_lines[li]["words"].append([None, None, word, [], 0.0])

    for line in aligned_lines:
        tw = [w for w in line["words"] if w[0] is not None]
        if tw:
            line["at"], line["end"] = tw[0][0], tw[-1][1]

    return {
        "source": "mms_aligned",
        "mode": "aligned",
        "word_timed": True,
        "offset": 0.0,
        "lines": aligned_lines,
    }


def _persist_words_json(stem_digest: str, doc: dict, track: dict):
    """Write <hash>.words.json so Real DJ FOLLOW LYRICS (words.py) immediately uses it."""
    if not stem_digest or not doc.get("lines"):
        return
    os.makedirs(stems.CACHE_DIR, exist_ok=True)
    pair_lines = [[ln.get("at"), ln.get("text", "")] for ln in doc["lines"] if ln.get("text")]
    payload = {
        "fp": words.fingerprint(pair_lines) if doc.get("mode") == "aligned" else None,
        "mode": doc.get("mode", "heard"),
        "source": doc.get("source"),
        "title": track.get("display_title") or track.get("title"),
        "duration": track.get("duration"),
        "offset": doc.get("offset", 0.0),
        "fit": 1.0 if doc.get("mode") == "aligned" else None,
        "lines": doc["lines"],
        "at": int(time.time()),
    }
    wpath = words.words_path(stem_digest)
    tmp = wpath + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    os.replace(tmp, wpath)
    words._cache.pop(wpath, None)


async def fetch_or_transcribe(track: dict, force_whisper: bool = False, force_refresh: bool = False) -> dict:
    """Resolve lyrics for a local track: Cache -> LRCLIB -> User APIs -> Local Whisper -> Optional MMS Alignment."""
    settings = config.load_settings()
    if not force_refresh and not force_whisper:
        cached = load_cached_lyrics(track)
        if cached:
            return cached

    digest = track.get("stem_digest") or stems.lookup(track.get("keys") or ())
    doc = None

    if not force_whisper:
        if settings.get("lyrics_lrclib", True):
            doc = await fetch_lrclib(
                track.get("title") or "",
                track.get("artist") or "",
                track.get("album") or "",
                float(track.get("duration") or 0.0),
            )
        if not doc and settings.get("musixmatch_api_key"):
            doc = await fetch_user_musixmatch(track.get("title") or "", track.get("artist") or "", settings)
        if not doc and settings.get("custom_lyrics_url"):
            doc = await fetch_custom_endpoint(track.get("title") or "", track.get("artist") or "", settings)

    loop = asyncio.get_running_loop()

    # Optional MMS forced alignment if we got text/synced lyrics AND torchaudio is installed
    if doc and doc.get("lines") and settings.get("lyrics_mms_align", True):
        try:
            import importlib.util
            if importlib.util.find_spec("torchaudio") and importlib.util.find_spec("torch"):
                aligned = await loop.run_in_executor(
                    None, run_mms_alignment_sync, track["path"], doc["lines"], digest
                )
                if aligned:
                    aligned["source"] = f"{doc['source']}+mms"
                    doc = aligned
        except Exception as exc:
            logger.debug("MMS alignment skipped for %s: %s", track.get("title"), exc)

    # Local Whisper fallback (or forced Whisper transcription)
    if (not doc or force_whisper) and (settings.get("lyrics_whisper_enabled", True) or force_whisper):
        try:
            import importlib.util
            if importlib.util.find_spec("faster_whisper") is None:
                if force_whisper:
                    raise RuntimeError("faster-whisper is not installed yet. Install 'Whisper & Word-Level Alignment' in Prep Lab.")
            else:
                model_name = settings.get("whisper_model") or "small"
                doc = await loop.run_in_executor(
                    None, run_whisper_sync, track["path"], digest, model_name
                )
        except Exception as exc:
            if force_whisper:
                raise
            logger.warning("Local Whisper fallback failed for %s: %s", track.get("title"), exc)

    if not doc:
        return {"source": "none", "mode": "none", "word_timed": False, "offset": 0.0, "lines": []}

    save_cached_lyrics(track["id"], doc)
    if digest and doc.get("word_timed"):
        _persist_words_json(digest, doc, track)
    return doc
