"""Unified background preparation pipeline (Batch Pre-Analysis & On-The-Go Prep).

Stages (each independently selectable):
  - analyze : Fast DSP BPM, Albrecht-Shanahan Camelot key, energy, beat grid, 3-band waveform, EBU R128 LUFS
  - stems   : Demucs stem separation (htdemucs / htdemucs_ft + optional htdemucs_6s guitar/piano),
              kick-onset beat grid refinement (beatgrid.refine), and vocal melody pitch tracking (melody.py)
  - lyrics  : Open-source LRCLIB / optional user APIs -> local Whisper / MMS word-level alignment
  - brain   : Sound similarity embedding (CLAP when installed), All-In-One structure sections (when installed),
              and Mood Station classification (automatic DSP fallback when ML models aren't installed)
"""

import asyncio
import importlib.util
import json
import logging
import os
import subprocess
import time
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from .. import config
from ..engine import beatgrid, dj, djbrain, lufs, melody, mixer, stems
from . import library as lib_mod
from . import lyrics_service

logger = logging.getLogger("HoffleStudio.Prep")


@dataclass
class PrepJob:
    id: str
    track_id: str
    title: str
    stages: list[str]
    status: str = "queued"      # queued | running | done | failed | cancelled
    current_stage: Optional[str] = None
    completed_stages: list[str] = field(default_factory=list)
    progress: float = 0.0
    error: Optional[str] = None
    created_at: float = field(default_factory=time.time)
    started_at: Optional[float] = None
    finished_at: Optional[float] = None

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "track_id": self.track_id,
            "title": self.title,
            "stages": self.stages,
            "status": self.status,
            "current_stage": self.current_stage,
            "completed_stages": self.completed_stages,
            "progress": round(self.progress, 2),
            "error": self.error,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
        }


class PrepPipeline:
    """Async background worker queue for pre-analyzing libraries or individual tracks on the go."""

    def __init__(self, music_lib: lib_mod.MusicLibrary):
        self.library = music_lib
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self.jobs: dict[str, PrepJob] = {}
        self.order: list[str] = []
        self._worker_task: Optional[asyncio.Task] = None
        self.paused = False
        self._seq = 0
        self.logs: list[dict] = []

    def _log(self, msg: str, level: str = "info"):
        self.logs.append({"at": time.time(), "level": level, "msg": msg})
        if len(self.logs) > 120:
            self.logs = self.logs[-120:]
        getattr(logger, level, logger.info)(msg)

    def start(self):
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._run_loop())

    def enqueue(self, track_ids: list[str], stages: Optional[list[str]] = None) -> list[dict]:
        valid_stages = [s for s in (stages or ["analyze"]) if s in ("analyze", "stems", "lyrics", "brain")]
        if not valid_stages:
            valid_stages = ["analyze"]
        created = []
        for tid in track_ids:
            track = self.library.get(tid)
            if not track:
                continue
            # Avoid duplicate queued job for same track + stages
            dup = next(
                (j for j in self.jobs.values()
                 if j.track_id == tid and j.status in ("queued", "running") and set(j.stages) >= set(valid_stages)),
                None,
            )
            if dup:
                created.append(dup.to_dict())
                continue
            self._seq += 1
            jid = f"prep-{self._seq}"
            job = PrepJob(id=jid, track_id=tid, title=track["display_title"], stages=valid_stages)
            self.jobs[jid] = job
            self.order.append(jid)
            self._queue.put_nowait(jid)
            created.append(job.to_dict())
        # Keep bounded history
        if len(self.order) > 300:
            drop_ids = [jid for jid in self.order[:-250] if self.jobs[jid].status in ("done", "failed", "cancelled")]
            for jid in drop_ids:
                self.order.remove(jid)
                self.jobs.pop(jid, None)
        self.start()
        return created

    def cancel_pending(self) -> int:
        count = 0
        for job in self.jobs.values():
            if job.status == "queued":
                job.status = "cancelled"
                count += 1
        return count

    def clear_finished(self):
        for jid in list(self.order):
            if self.jobs[jid].status in ("done", "failed", "cancelled"):
                self.order.remove(jid)
                self.jobs.pop(jid, None)

    def state(self) -> dict:
        all_jobs = [self.jobs[jid].to_dict() for jid in reversed(self.order) if jid in self.jobs]
        running = next((j for j in all_jobs if j["status"] == "running"), None)
        queued = sum(1 for j in all_jobs if j["status"] == "queued")
        done = sum(1 for j in all_jobs if j["status"] == "done")
        failed = sum(1 for j in all_jobs if j["status"] == "failed")
        return {
            "paused": self.paused,
            "running": running,
            "counts": {"queued": queued, "done": done, "failed": failed, "total": len(all_jobs)},
            "jobs": all_jobs[:80],
            "logs": self.logs[-40:],
            "stems_worker": stems.status(),
        }

    async def _run_loop(self):
        while True:
            jid = await self._queue.get()
            job = self.jobs.get(jid)
            if not job or job.status != "queued":
                continue
            while self.paused:
                await asyncio.sleep(0.5)
                if job.status != "queued":
                    break
            if job.status != "queued":
                continue
            await self._execute(job)

    async def _execute(self, job: PrepJob):
        track = self.library.get(job.track_id)
        if not track:
            job.status = "failed"
            job.error = "Track removed from library."
            return
        job.status = "running"
        job.started_at = time.time()
        total = max(1, len(job.stages))
        loop = asyncio.get_running_loop()

        try:
            for idx, stage in enumerate(job.stages):
                if job.status == "cancelled":
                    return
                job.current_stage = stage
                job.progress = idx / total
                if stage == "analyze":
                    self._log(f"Analyzing BPM, key, energy & LUFS: {job.title}")
                    await loop.run_in_executor(None, self._stage_analyze, track)
                elif stage == "stems":
                    self._log(f"Separating stems (Demucs): {job.title}")
                    await self._stage_stems(track)
                elif stage == "lyrics":
                    self._log(f"Fetching/aligning lyrics: {job.title}")
                    fresh = self.library.get(track["id"]) or track
                    res = await lyrics_service.fetch_or_transcribe(fresh)
                    self._log(f"Lyrics for {job.title}: source={res.get('source')} lines={len(res.get('lines') or [])}")
                elif stage == "brain":
                    self._log(f"Building AI Brain & mood profile: {job.title}")
                    fresh = self.library.get(track["id"]) or track
                    await loop.run_in_executor(None, self._stage_brain, fresh)
                job.completed_stages.append(stage)
                job.progress = (idx + 1) / total
            job.status = "done"
            job.current_stage = None
            job.finished_at = time.time()
            self._log(f"Prepared: {job.title} ({', '.join(job.completed_stages)})")
        except Exception as exc:
            job.status = "failed"
            job.error = str(exc)[:300]
            job.finished_at = time.time()
            self._log(f"Prep failed for {job.title} ({job.current_stage}): {exc}", level="warning")

    def _stage_analyze(self, track: dict):
        keys = track.get("keys") or []
        path = track["path"]
        meta = mixer.analyze(path, *keys)
        # Measure EBU R128 LUFS loudness
        lkey = lufs.song_key(path)
        if lkey and lkey not in lufs._table():
            rec = lufs.measure_lufs(path)
            if rec:
                lufs.save_record(lkey, rec)
                meta = dict(meta, lufs=rec["lufs"])
                mixer.cache.put(meta, *keys)

    async def _stage_stems(self, track: dict):
        if not stems.enabled():
            raise RuntimeError("Demucs is not installed yet. Install 'Demucs Stem Separation' in Prep Lab.")
        keys = track.get("keys") or []
        path = track["path"]
        loop = asyncio.get_running_loop()
        audio = await loop.run_in_executor(None, dj.decode_track, path)
        digest = await loop.run_in_executor(None, stems.track_hash, audio)
        if not stems.has_stems(digest):
            result = await stems.SEPARATOR.separate(audio, background=False, title=track["display_title"])
            if result is None:
                raise RuntimeError("Stem separation returned no audio (track may exceed 6 min limit).")
            # Compress to lossless 6-channel FLAC for 3x smaller disk usage
            await loop.run_in_executor(None, self._save_stems_flac, result, digest, path)
        else:
            result = await loop.run_in_executor(None, stems.load_stems, digest)
        stems.remember(keys, digest, track["display_title"])

        # Refine beat grid directly on the isolated kick drum stem!
        meta = mixer.cache.get(*keys)
        if meta and result is not None:
            refined = await loop.run_in_executor(None, beatgrid.refine, meta, result[stems.NAMES.index("drums")])
            mixer.cache.put(refined, *keys)

        # Compute vocal melody pitch track
        await loop.run_in_executor(None, melody.melody, digest)

    def _save_stems_flac(self, parts: np.ndarray, digest: str, source_path: str):
        os.makedirs(stems.CACHE_DIR, exist_ok=True)
        flac_path = stems.stems_flac_path(digest)
        npy_path = stems.stems_path(digest)
        channels = parts.shape[0] * 2
        pcm = np.ascontiguousarray(parts.transpose(1, 0, 2).reshape(parts.shape[1], channels)).astype("<i2").tobytes()
        tmp = flac_path + ".part.flac"
        subprocess.run(
            ["ffmpeg", "-nostdin", "-loglevel", "error", "-y",
             "-f", "s16le", "-ar", str(stems.SR), "-ac", str(channels),
             "-i", "pipe:0", "-c:a", "flac", "-compression_level", "5", tmp],
            input=pcm, check=True, timeout=300,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        os.replace(tmp, flac_path)
        Path_src = stems.source_path(digest)
        with open(Path_src, "w", encoding="utf-8") as fh:
            fh.write(source_path)
        if os.path.exists(npy_path):
            try:
                os.remove(npy_path)
            except OSError:
                pass

    def _stage_brain(self, track: dict):
        """Update local dj_brain/songs.json and dj_brain/stations.json (and CLAP / All-In-One if installed)."""
        config.ensure_dirs()
        keys = track.get("keys") or []
        meta = mixer.cache.get(*keys) or mixer.analyze(track["path"], *keys)
        sid = track.get("yt_id") or track["id"]

        # 1. Update songs.json
        songs_path = config.BRAIN_DIR / "songs.json"
        songs_data = {}
        if songs_path.exists():
            try:
                songs_data = json.loads(songs_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                songs_data = {}
        songs_data[sid] = {
            "title": track.get("display_title") or track.get("title"),
            "artist": track.get("artist") or "",
            "bpm": meta.get("bpm"),
            "camelot": meta.get("camelot"),
            "energy": meta.get("energy"),
            "duration": meta.get("duration") or track.get("duration"),
        }
        tmp = songs_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(songs_data, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, songs_path)

        # 2. Update stations.json (merge auto-classified moods if not already classified)
        st_path = config.BRAIN_DIR / "stations.json"
        st_doc = {"songs": {}}
        if st_path.exists():
            try:
                st_doc = json.loads(st_path.read_text(encoding="utf-8"))
                if not isinstance(st_doc, dict) or not isinstance(st_doc.get("songs"), dict):
                    st_doc = {"songs": {}}
            except (OSError, ValueError):
                st_doc = {"songs": {}}
        if sid not in st_doc["songs"]:
            in_stations = lib_mod._auto_stations(track, meta)
            if in_stations:
                st_doc["songs"][sid] = {"in": in_stations, "title": track.get("display_title") or track.get("title")}
                st_tmp = st_path.with_suffix(".tmp")
                st_tmp.write_text(json.dumps(st_doc, ensure_ascii=False, indent=1), encoding="utf-8")
                os.replace(st_tmp, st_path)

        # 3. Optional CLAP sound fingerprint if transformers + torch are installed
        if importlib.util.find_spec("transformers") and importlib.util.find_spec("torch"):
            try:
                self._compute_clap_embedding(track, sid)
            except Exception as exc:
                logger.debug("CLAP embedding skipped for %s: %s", track.get("title"), exc)

        djbrain.reload()

    def _compute_clap_embedding(self, track: dict, sid: str):
        import torch
        from transformers import ClapModel, ClapProcessor

        res = subprocess.run(
            ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", track["path"], "-vn",
             "-ac", "1", "-ar", "48000", "-f", "f32le", "pipe:1"],
            capture_output=True, timeout=180, check=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        y = np.frombuffer(res.stdout, dtype=np.float32)
        if len(y) < 48000 * 3:
            return
        size = 10 * 48000
        if len(y) <= size:
            windows = [np.pad(y, (0, size - len(y)))]
        else:
            starts = np.linspace(0.15, 0.85, 6) * len(y) - size / 2
            windows = [y[int(a): int(a) + size] for a in np.clip(starts, 0, len(y) - size)]

        model_id = "laion/larger_clap_music_and_speech"
        model = ClapModel.from_pretrained(model_id, cache_dir=str(config.MODELS_DIR / "hf")).eval()
        proc = ClapProcessor.from_pretrained(model_id, cache_dir=str(config.MODELS_DIR / "hf"))
        try:
            inputs = proc(audio=windows, sampling_rate=48000, return_tensors="pt")
        except (TypeError, ValueError):
            inputs = proc(audios=windows, sampling_rate=48000, return_tensors="pt")
        with torch.no_grad():
            embeds = model.get_audio_features(**inputs).float().numpy()
        embeds = embeds / (np.linalg.norm(embeds, axis=1, keepdims=True) + 1e-9)
        emb = embeds.mean(axis=0)
        emb = (emb / (np.linalg.norm(emb) + 1e-9)).astype(np.float32)

        meta_path = config.BRAIN_DIR / "sound.json"
        npy_path = config.BRAIN_DIR / "sound.npy"
        ids = []
        mat = None
        if meta_path.exists() and npy_path.exists():
            try:
                data = json.loads(meta_path.read_text(encoding="utf-8"))
                ids = list(data.get("ids") or [])
                mat = np.load(npy_path).astype(np.float32)
                if len(ids) != len(mat):
                    ids, mat = [], None
            except Exception:
                ids, mat = [], None
        if sid in ids and mat is not None:
            mat[ids.index(sid)] = emb
        else:
            ids.append(sid)
            mat = emb[None, :] if mat is None else np.vstack([mat, emb[None, :]])
        np.save(npy_path, mat)
        meta_path.write_text(json.dumps({"ids": ids, "algo": "clap-mas-win6"}, ensure_ascii=False), encoding="utf-8")
