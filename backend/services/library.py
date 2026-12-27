"""Local audio library scanner (MP3/FLAC/OGG/WAV/M4A/OPUS/AIFF), metadata & artwork
extractor, harmonic search, and LocalCrate queue for DJSession."""

import hashlib
import json
import logging
import os
import random
import re
import threading
import time
import unicodedata
from pathlib import Path
from typing import Optional

from mutagen import File as MutagenFile

from .. import config
from ..engine import djbrain, lufs, mixer, stations, stems, words

logger = logging.getLogger("HoffleStudio.Library")

AUDIO_EXTS = {".mp3", ".flac", ".ogg", ".opus", ".wav", ".m4a", ".aac", ".aiff", ".aif", ".wma", ".webm"}
YT_ID_RE = re.compile(r"\[([A-Za-z0-9_-]{11})\]")
ARTWORK_DIR = config.DATA_DIR / "artwork"


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text or ""))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.casefold().replace("ı", "i")
    text = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", text)
    return " ".join(re.findall(r"[a-z0-9]+", text))


def fast_file_sha(path: Path) -> str:
    """Fast, content-based 16-hex fingerprint (head + mid + tail + size)."""
    st = path.stat()
    h = hashlib.blake2b(digest_size=8)
    h.update(str(st.st_size).encode())
    chunk = 65536
    with path.open("rb") as f:
        h.update(f.read(chunk))
        if st.st_size > chunk * 3:
            f.seek(st.st_size // 2)
            h.update(f.read(chunk))
            f.seek(max(0, st.st_size - chunk))
            h.update(f.read(chunk))
    return h.hexdigest()


def _parse_filename(stem: str) -> tuple[str, str]:
    clean = YT_ID_RE.sub("", stem).strip(" -_")
    clean = re.sub(r"^NA\s*-\s*", "", clean)
    if " - " in clean:
        artist, title = clean.split(" - ", 1)
        return artist.strip(), title.strip()
    return "", clean.strip() or stem


def _extract_artwork(audio_file, track_id: str) -> Optional[str]:
    ARTWORK_DIR.mkdir(parents=True, exist_ok=True)
    for ext in (".jpg", ".png", ".webp"):
        existing = ARTWORK_DIR / f"{track_id}{ext}"
        if existing.exists():
            return f"/api/artwork/{existing.name}"
    raw_bytes = None
    mime = "image/jpeg"
    try:
        # MP3 ID3 APIC
        if hasattr(audio_file, "tags") and audio_file.tags:
            for k, v in audio_file.tags.items():
                if str(k).startswith("APIC") and getattr(v, "data", None):
                    raw_bytes = v.data
                    mime = getattr(v, "mime", "image/jpeg") or "image/jpeg"
                    break
            # MP4 / M4A covr
            if raw_bytes is None and "covr" in audio_file.tags:
                covr = audio_file.tags["covr"]
                if covr:
                    raw_bytes = bytes(covr[0])
                    mime = "image/png" if getattr(covr[0], "imageformat", 0) == 14 else "image/jpeg"
        # FLAC pictures
        if raw_bytes is None and hasattr(audio_file, "pictures") and audio_file.pictures:
            pic = audio_file.pictures[0]
            raw_bytes = pic.data
            mime = pic.mime or "image/jpeg"
    except Exception:
        return None
    if not raw_bytes or len(raw_bytes) < 128:
        return None
    ext = ".png" if "png" in mime.lower() else ".webp" if "webp" in mime.lower() else ".jpg"
    target = ARTWORK_DIR / f"{track_id}{ext}"
    try:
        target.write_bytes(raw_bytes)
        return f"/api/artwork/{target.name}"
    except OSError:
        return None


def _tag_str(tags, *names) -> str:
    if not tags:
        return ""
    for name in names:
        val = tags.get(name)
        if val:
            if isinstance(val, list):
                val = val[0]
            text = str(val).strip()
            if text:
                return text
    return ""


def read_track_metadata(path: Path) -> dict:
    st = path.stat()
    sha = fast_file_sha(path)
    yt_match = YT_ID_RE.search(path.name)
    yt_id = yt_match.group(1) if yt_match else None
    fn_artist, fn_title = _parse_filename(path.stem)

    title = fn_title
    artist = fn_artist
    album = ""
    genre = ""
    duration = 0.0
    bitrate = 0
    samplerate = 0
    artwork = None

    try:
        mf = MutagenFile(str(path), easy=False)
        if mf is not None:
            info = getattr(mf, "info", None)
            if info is not None:
                duration = float(getattr(info, "length", 0.0) or 0.0)
                bitrate = int(getattr(info, "bitrate", 0) or 0)
                samplerate = int(getattr(info, "sample_rate", 0) or 0)
            artwork = _extract_artwork(mf, sha)
        mf_easy = MutagenFile(str(path), easy=True)
        if mf_easy is not None and mf_easy.tags:
            t = _tag_str(mf_easy.tags, "title")
            a = _tag_str(mf_easy.tags, "artist", "albumartist")
            al = _tag_str(mf_easy.tags, "album")
            g = _tag_str(mf_easy.tags, "genre")
            if t:
                title = t
            if a:
                artist = a
            if al:
                album = al
            if g:
                genre = g
    except Exception as exc:
        logger.debug("Mutagen failed on %s: %s", path.name, exc)

    full_title = f"{artist} - {title}" if artist and title and artist.lower() not in title.lower() else title
    keys = [f"sha:{sha}", f"file:{str(path.resolve())}"]
    if yt_id:
        keys.insert(0, f"yt:{yt_id}")
    if full_title:
        keys.append(f"title:{full_title}")
    if title and title != full_title:
        keys.append(f"title:{title}")

    return {
        "id": sha,
        "path": str(path.resolve()),
        "filename": path.name,
        "format": path.suffix.lstrip(".").lower(),
        "size_bytes": st.st_size,
        "mtime": st.st_mtime,
        "title": title or path.stem,
        "artist": artist,
        "album": album,
        "genre": genre,
        "display_title": full_title or path.stem,
        "duration": round(duration, 2),
        "bitrate": bitrate,
        "samplerate": samplerate,
        "thumbnail": artwork,
        "yt_id": yt_id,
        "keys": keys,
        "added_at": time.time(),
    }


def _auto_stations(track: dict, meta: dict) -> list[str]:
    """Fallback mood-station tags from BPM, key, energy, and genre when stations.json has no entry."""
    bpm = meta.get("bpm") or 0
    energy = meta.get("energy")
    camelot = meta.get("camelot") or ""
    is_minor = camelot.endswith("A")
    genre = (track.get("genre") or "").lower()
    text = f"{track.get('title', '')} {track.get('artist', '')} {genre}".lower()

    out = []
    if any(w in text for w in ("metal", "hard rock", "punk", "grunge", "heavy", "rock")) and (energy or 0.5) >= 0.6:
        out.append("heavy")
    if any(w in text for w in ("indie", "alt", "alternative")):
        out.append("indie")
    if any(ch in text for ch in ("ş", "ğ", "ı", "ç", "ö", "ü")) or "turk" in text:
        out.append("turkish")
    if energy is not None:
        if energy >= 0.72 and bpm >= 105:
            out.append("party")
        if energy <= 0.42 and is_minor:
            out.append("sad")
        if energy <= 0.45:
            out.append("chill")
        if 0.35 <= energy <= 0.62 and (bpm <= 112 or "dream" in text or "ambient" in text):
            out.append("dreamy")
        if 0.50 <= energy <= 0.78 and not out:
            out.append("pop")
    # deduplicate preserving order
    seen = []
    for s in out:
        if s not in seen and s in stations.STATIONS:
            seen.append(s)
    return seen[:3]


class MusicLibrary:
    """Thread-safe local music library with incremental scanning and live AI status enrichment."""

    def __init__(self):
        self._lock = threading.RLock()
        self.tracks: dict[str, dict] = {}
        self._load()

    def _load(self):
        config.ensure_dirs()
        if config.LIBRARY_PATH.exists():
            try:
                raw = json.loads(config.LIBRARY_PATH.read_text(encoding="utf-8"))
                if isinstance(raw, dict) and isinstance(raw.get("tracks"), dict):
                    self.tracks = raw["tracks"]
            except (OSError, ValueError):
                self.tracks = {}

    def save(self):
        with self._lock:
            config.ensure_dirs()
            tmp = config.LIBRARY_PATH.with_suffix(".json.tmp")
            tmp.write_text(json.dumps({"tracks": self.tracks, "updated_at": time.time()}, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(tmp, config.LIBRARY_PATH)

    def add_file(self, file_path: str | Path) -> Optional[dict]:
        p = Path(file_path).expanduser().resolve()
        if not p.is_file() or p.suffix.lower() not in AUDIO_EXTS:
            return None
        with self._lock:
            # Skip unchanged file already indexed by path
            for existing in self.tracks.values():
                if existing.get("path") == str(p) and abs((existing.get("mtime") or 0) - p.stat().st_mtime) < 0.01:
                    return existing
        meta = read_track_metadata(p)
        with self._lock:
            prev = self.tracks.get(meta["id"])
            if prev:
                meta["added_at"] = prev.get("added_at", meta["added_at"])
            self.tracks[meta["id"]] = meta
        self.save()
        return meta

    def scan_folders(self, folders: Optional[list[str]] = None) -> dict:
        target_folders = folders if folders is not None else config.load_settings().get("music_folders", [])
        added = 0
        updated = 0
        total = 0
        seen_paths = set()
        for folder in target_folders:
            root = Path(folder).expanduser()
            if not root.exists():
                continue
            for dirpath, _dirnames, filenames in os.walk(root):
                for fn in filenames:
                    p = Path(dirpath) / fn
                    if p.suffix.lower() not in AUDIO_EXTS:
                        continue
                    total += 1
                    rp = str(p.resolve())
                    seen_paths.add(rp)
                    with self._lock:
                        existing = next((t for t in self.tracks.values() if t.get("path") == rp), None)
                    try:
                        mtime = p.stat().st_mtime
                    except OSError:
                        continue
                    if existing and abs((existing.get("mtime") or 0) - mtime) < 0.01:
                        continue
                    try:
                        rec = read_track_metadata(p)
                    except Exception:
                        continue
                    with self._lock:
                        if rec["id"] in self.tracks:
                            updated += 1
                        else:
                            added += 1
                        self.tracks[rec["id"]] = rec
        # Prune tracks whose files no longer exist
        removed = 0
        with self._lock:
            for tid in list(self.tracks):
                if not Path(self.tracks[tid]["path"]).exists():
                    del self.tracks[tid]
                    removed += 1
        self.save()
        return {"scanned": total, "added": added, "updated": updated, "removed": removed, "total": len(self.tracks)}

    def remove_track(self, track_id: str) -> bool:
        with self._lock:
            if track_id in self.tracks:
                del self.tracks[track_id]
                self.save()
                return True
        return False

    def get(self, track_id: str) -> Optional[dict]:
        with self._lock:
            t = self.tracks.get(track_id)
            return self.enrich(t) if t else None

    def get_by_keys(self, keys: list[str]) -> Optional[dict]:
        key_set = set(keys or ())
        with self._lock:
            for t in self.tracks.values():
                if key_set & set(t.get("keys") or ()):
                    return self.enrich(t)
        return None

    def enrich(self, track: dict) -> dict:
        t = dict(track)
        keys = t.get("keys") or []
        meta = mixer.cache.get(*keys) or {}
        brain_meta = djbrain.lookup(keys) or {}
        st_digest = stems.lookup(keys)
        lufs_rec = lufs._table().get(lufs.song_key(t.get("path", ""))) or {}
        has_words = bool(st_digest and words.load(st_digest))
        lyrics_file = config.LYRICS_DIR / f"{t['id']}.json"
        has_lyrics = has_words or lyrics_file.exists()

        bpm = meta.get("bpm") or brain_meta.get("bpm")
        camelot = meta.get("camelot") or brain_meta.get("camelot")
        energy = meta.get("energy") if meta.get("energy") is not None else brain_meta.get("energy")

        # Mood stations: dj_brain/stations.json first, fallback DSP heuristic
        track_stations = []
        for sid in stations.STATIONS:
            if stations.rank(keys, sid) is not None:
                track_stations.append(sid)
        if not track_stations and meta:
            track_stations = _auto_stations(t, meta)

        struct = djbrain.structure(keys)
        t.update({
            "analyzed": bool(meta.get("bpm") or meta.get("duration")),
            "bpm": round(float(bpm), 1) if bpm else None,
            "key": meta.get("key"),
            "camelot": camelot,
            "energy": round(float(energy), 3) if energy is not None else None,
            "loudness_db": meta.get("loudness_db"),
            "lufs": lufs_rec.get("lufs"),
            "duration": t.get("duration") or meta.get("duration") or 0.0,
            "has_stems": bool(st_digest),
            "has_extra_stems": bool(st_digest and (os.path.exists(stems.extra_path(st_digest)) or os.path.exists(stems.extra_flac_path(st_digest)))),
            "stem_digest": st_digest,
            "has_lyrics": has_lyrics,
            "has_words": has_words,
            "has_brain": bool(brain_meta or struct or djbrain.plan(keys)),
            "sections": [s[2] for s in (struct or {}).get("segments") or []][:12],
            "stations": track_stations,
        })
        return t

    def list_tracks(
        self,
        q: str = "",
        station: Optional[str] = None,
        min_bpm: Optional[float] = None,
        max_bpm: Optional[float] = None,
        stems_only: bool = False,
        ref_bpm: Optional[float] = None,
        ref_camelot: Optional[str] = None,
    ) -> list[dict]:
        with self._lock:
            items = [self.enrich(t) for t in self.tracks.values()]

        query = q.strip().lower()
        out = []
        for t in items:
            if query:
                hay = f"{t.get('title', '')} {t.get('artist', '')} {t.get('album', '')} {t.get('genre', '')} {t.get('camelot', '')}".lower()
                if query not in hay:
                    continue
            if station and station not in (t.get("stations") or []):
                continue
            if stems_only and not t.get("has_stems"):
                continue
            if min_bpm is not None and (not t.get("bpm") or t["bpm"] < min_bpm):
                continue
            if max_bpm is not None and (not t.get("bpm") or t["bpm"] > max_bpm):
                continue

            # Harmonic & tempo compatibility score against currently playing deck
            if ref_bpm or ref_camelot:
                compat = 100
                if ref_bpm and t.get("bpm"):
                    ratio = mixer.tempo_ratio(ref_bpm, t["bpm"])
                    gap = abs(1.0 - ratio) if ratio else 0.5
                    compat -= int(min(60, gap * 500))
                if ref_camelot and t.get("camelot"):
                    dist = mixer.key_distance(ref_camelot, t["camelot"])
                    compat -= (0, 8, 25, 40)[min(dist, 3)]
                t["compat"] = max(0, compat)
            out.append(t)

        if ref_bpm or ref_camelot:
            out.sort(key=lambda x: (-x.get("compat", 0), x.get("display_title", "").lower()))
        else:
            out.sort(key=lambda x: x.get("added_at", 0), reverse=True)
        return out

    def to_crate_item(self, track: dict, play_next: bool = False) -> dict:
        return {
            "id": track["id"],
            "title": track.get("title") or track.get("display_title"),
            "artist": track.get("artist") or "",
            "thumbnail": track.get("thumbnail"),
            "duration": track.get("duration"),
            "file": track["path"],
            "query": track["path"],
            "keys": list(track.get("keys") or []),
            "bpm": track.get("bpm"),
            "camelot": track.get("camelot"),
            "energy": track.get("energy"),
            "has_stems": track.get("has_stems", False),
            "next": bool(play_next),
        }


class LocalCrate:
    """Drop-in Crate implementation for DJSession backed by the user's local library."""

    def __init__(self, library: MusicLibrary):
        self.library = library
        self._lock = threading.RLock()
        self.queue: list[dict] = []

    def items(self) -> list[dict]:
        with self._lock:
            return [dict(item) for item in self.queue[:150]]

    async def take(self, index: int = 0) -> Optional[dict]:
        with self._lock:
            if not 0 <= index < len(self.queue):
                return None
            return self.queue.pop(index)

    async def put_back(self, item: dict):
        if not item:
            return
        restored = dict(item, next=False)
        with self._lock:
            self.queue.insert(0, restored)

    def enqueue_track(self, track_id: str, play_next: bool = False) -> dict:
        track = self.library.get(track_id)
        if not track:
            raise ValueError("Track not found in library.")
        item = self.library.to_crate_item(track, play_next=play_next)
        with self._lock:
            if play_next:
                self.queue.insert(0, item)
            else:
                self.queue.append(item)
        return item

    def enqueue_tracks(self, track_ids: list[str], clear_first: bool = False) -> int:
        added = 0
        with self._lock:
            if clear_first:
                self.queue.clear()
            for tid in track_ids:
                track = self.library.get(tid)
                if track:
                    self.queue.append(self.library.to_crate_item(track))
                    added += 1
        return added

    def remove(self, index: int) -> bool:
        with self._lock:
            if 0 <= index < len(self.queue):
                self.queue.pop(index)
                return True
        return False

    def reorder(self, from_idx: int, to_idx: int) -> bool:
        with self._lock:
            if not (0 <= from_idx < len(self.queue) and 0 <= to_idx < len(self.queue)):
                return False
            item = self.queue.pop(from_idx)
            self.queue.insert(to_idx, item)
            return True

    def clear(self):
        with self._lock:
            self.queue.clear()

    def smart_reorder(self) -> list[dict]:
        with self._lock:
            if len(self.queue) < 3:
                return self.items()
            metas = []
            for item in self.queue:
                m = mixer.cache.get(*(item.get("keys") or ())) or {
                    "bpm": item.get("bpm"),
                    "camelot": item.get("camelot"),
                    "energy": item.get("energy"),
                }
                metas.append(m)
            order = mixer.smart_order(metas)
            self.queue = [self.queue[i] for i in order]
            return self.items()

    async def add(self, query: str, requester=None) -> str:
        # Local file path or search match in library
        p = Path(query).expanduser()
        if p.is_file() and p.suffix.lower() in AUDIO_EXTS:
            t = self.library.add_file(p)
            if t:
                self.enqueue_track(t["id"])
                return t["display_title"]
        matches = self.library.list_tracks(q=query)
        if not matches:
            raise RuntimeError(f"No matching song in your library for {query!r}.")
        self.enqueue_track(matches[0]["id"])
        return matches[0]["display_title"]


async def local_refill(session) -> int:
    """Autoplay refill callback for DJSession: pulls unplayed songs from the local library
    matching the active mood station (or whole library) into the crate."""
    crate: LocalCrate = session.crate
    library: MusicLibrary = crate.library
    station = session.station
    tracks = library.list_tracks(station=station) if station else library.list_tracks()
    if not tracks and station:
        tracks = library.list_tracks()
    if not tracks:
        return 0

    in_queue = {item.get("id") for item in crate.items()}
    played = set(session.played or ())
    candidates = [
        t for t in tracks
        if t["id"] not in in_queue and (t.get("title") or "").lower() not in played
    ]
    if not candidates:
        # Start a fresh lap if every track in library was played
        candidates = [t for t in tracks if t["id"] not in in_queue]
    if not candidates:
        return 0

    # Prefer stemmed & analyzed tracks, with gentle shuffle
    random.shuffle(candidates)
    candidates.sort(key=lambda t: (not t.get("has_stems"), not t.get("analyzed")))
    pick = candidates[:10]
    for t in pick:
        crate.enqueue_track(t["id"])
    return len(pick)
