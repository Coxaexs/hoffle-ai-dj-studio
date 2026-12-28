"""Hoffle AI DJ Studio — FastAPI & WebSocket Backend Server.

Serves:
  - REST API for Live Booth, Library, Queue/Crate, Smart Playlists, Prep Lab,
    Lyrics/Whisper, Mix Editor + Preview, Live Set Recording, Data Repos, and Settings.
  - /ws/state  : 15 Hz real-time booth, visualizer lights, and prep status JSON stream.
  - /ws/audio  : 48 kHz stereo PCM (s16le, 20 ms frames) binary WebSocket for AudioWorklet playback.
  - Static React production bundle (frontend/dist) when built.
"""

import asyncio
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config
from .engine import ahead, club, dj, djbrain, hands, mixes, parts, realdj, stations, stem_mixes, stems
from .services import audio_out, data_repo, library, lyrics_service, prep_pipeline, system_caps

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("HoffleStudio.Server")

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"


class AppRuntime:
    def __init__(self):
        config.ensure_dirs()
        self.library = library.MusicLibrary()
        self.crate = library.LocalCrate(self.library)
        self.session = dj.DJSession("local", "local", self.crate, auto=True)
        self.session.live = True
        self.session.mode = "real"
        self.session.real = realdj.RealDJ(self.session, vibe=self.session.vibe)
        self.session.engine.light = club.Feed()
        self.session.engine.light.wanted = True
        self.audio = audio_out.LiveAudioManager(self.session)
        self.prep = prep_pipeline.PrepPipeline(self.library)
        dj.refill = library.local_refill
        dj.sessions["local"] = self.session

    def start(self, loop: asyncio.AbstractEventLoop):
        self.audio.start(loop)
        self.session.start_ticking()
        self.prep.start()

    async def stop(self):
        self.audio.stop()
        await self.session.stop(forget=False)


runtime: Optional[AppRuntime] = None


def get_runtime() -> AppRuntime:
    assert runtime is not None, "Server runtime not initialized"
    return runtime


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global runtime
    runtime = AppRuntime()
    loop = asyncio.get_running_loop()
    runtime.start(loop)
    # Kick off a quick non-blocking folder scan if music folders are configured
    settings = config.load_settings()
    folders = settings.get("music_folders") or []
    if folders:
        loop.run_in_executor(None, runtime.library.scan_folders, folders)
    # Non-blocking startup pull & merge for connected ai-dj-data repos with auto_sync enabled
    if settings.get("auto_sync_repos", True) and (settings.get("data_repos") or []):
        loop.run_in_executor(None, data_repo.sync_auto_repos)
    logger.info("Hoffle AI DJ Studio ready (data_dir=%s)", config.DATA_DIR)
    try:
        yield
    finally:
        await runtime.stop()


app = FastAPI(title=config.APP_NAME, version=config.APP_VERSION, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------------
# Pydantic Request Models
# --------------------------------------------------------------------------

class FolderRequest(BaseModel):
    path: str


class PathsRequest(BaseModel):
    paths: list[str]
    enqueue: bool = False
    load_deck: Optional[str] = None
    auto_prep: bool = True


class QueueAddRequest(BaseModel):
    track_ids: list[str]
    play_next: bool = False
    clear_first: bool = False


class QueueReorderRequest(BaseModel):
    from_index: int
    to_index: int


class PrepRequest(BaseModel):
    track_ids: list[str]
    stages: list[str] = ["analyze"]


class LyricsOffsetRequest(BaseModel):
    delta: float


class MixPreviewRequest(BaseModel):
    out_deck: str = "A"
    in_deck: str = "B"
    mix: dict[str, Any]


class RepoConnectRequest(BaseModel):
    source: str
    name: Optional[str] = None
    branch: str = ""
    import_now: bool = True


class RepoAutoSyncRequest(BaseModel):
    auto_sync: bool


class RepoExportRequest(BaseModel):
    target_path: str
    commit_message: str = "Update Hoffle AI DJ Studio data"
    push: bool = False
    init_git: bool = False
    remote_url: str = ""


class RecordStartRequest(BaseModel):
    format: Optional[str] = None
    name: Optional[str] = None


# --------------------------------------------------------------------------
# Health, System Capabilities & Settings
# --------------------------------------------------------------------------

@app.get("/api/health")
def api_health():
    rt = get_runtime()
    return {
        "ok": True,
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "data_dir": str(config.DATA_DIR),
        "tracks": len(rt.library.tracks),
        "live": rt.session.live,
    }


@app.get("/api/system/capabilities")
def api_capabilities():
    rt = get_runtime()
    caps = system_caps.capabilities()
    caps["native_devices"] = rt.audio.list_native_devices()
    caps["brain_summary"] = data_repo.local_brain_summary()
    return caps


@app.post("/api/system/install/{extra_name}")
async def api_install_extra(extra_name: str):
    try:
        return await system_caps.install_extra(extra_name)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/settings")
def api_get_settings():
    return config.load_settings()


@app.put("/api/settings")
def api_put_settings(payload: dict[str, Any]):
    rt = get_runtime()
    updated = config.save_settings(payload)
    if "audio_output" in payload or "native_device" in payload:
        rt.audio.configure_output(updated.get("audio_output", "web"), updated.get("native_device"))
    if "stems_enabled" in payload:
        stems.reset_enabled_cache()
        rt.session.set_stems(bool(updated.get("stems_enabled", True)) and stems.enabled())
    return updated


# --------------------------------------------------------------------------
# Artwork & Local Track Audio
# --------------------------------------------------------------------------

@app.get("/api/artwork/{filename}")
def api_artwork(filename: str):
    safe = Path(filename).name
    path = library.ARTWORK_DIR / safe
    if not path.is_file():
        raise HTTPException(404, "Artwork not found")
    return FileResponse(path)


# --------------------------------------------------------------------------
# Booth State & Live Controls
# --------------------------------------------------------------------------

def _build_booth_payload(rt: AppRuntime, full: bool = False) -> dict:
    st = rt.session.state(full=full)
    # Enrich decks with cached lyrics availability & sections from djbrain
    with rt.session.engine.lock:
        for dname in ("A", "B"):
            d = rt.session.engine.decks[dname]
            dstate = st["decks"][dname]
            if d.loaded:
                keys = d.info.get("keys") or []
                dstate["parts"] = parts.of(d)
                dstate["leap"] = parts.waiting(d)
                dstate["mood"] = djbrain.mood(keys)
                track = rt.library.get_by_keys(keys)
                if track:
                    dstate["track_id"] = track["id"]
                    dstate["has_lyrics"] = track.get("has_lyrics", False)
        st["ahead"] = ahead.of(rt.session)
        st["hands"] = rt.session.hands.state()
    st["catalog"] = dj.catalog()
    st["lights"] = dict(rt.audio.latest_light)
    st["recording"] = rt.audio.recording_state()
    st["prep"] = {
        "running": rt.prep.state()["running"],
        "counts": rt.prep.state()["counts"],
    }
    return st


@app.get("/api/booth/state")
def api_booth_state(full: bool = Query(False)):
    return _build_booth_payload(get_runtime(), full=full)


@app.post("/api/booth/command")
async def api_booth_command(body: dict[str, Any]):
    rt = get_runtime()
    op = str(body.get("op") or "")
    # Convenience: load a library track directly by track_id
    if op == "load_track":
        deck_name = str(body.get("deck") or "A").upper()
        track_id = str(body.get("track_id") or "")
        track = rt.library.get(track_id)
        if not track:
            raise HTTPException(404, "Track not found in library")
        item = rt.library.to_crate_item(track)
        play = bool(body.get("play", False))
        rt.session.load_in_background(deck_name, item, play=play)
        # On-the-go lyrics prefetch in background if enabled
        if config.load_settings().get("lyrics_enabled", True) and not track.get("has_lyrics"):
            asyncio.create_task(_safe_prefetch_lyrics(track))
        return _build_booth_payload(rt, full=False)

    if op == "start_set":
        # One-click Start AI DJ Set: if crate is empty, fill from library; switch to Real DJ & play!
        if not rt.crate.items():
            await library.local_refill(rt.session)
        if not rt.crate.items() and not any(d.loaded for d in rt.session.engine.decks.values()):
            raise HTTPException(400, "Add some audio files or a music folder first to start a set.")
        rt.session.auto = True
        if body.get("mode") in ("auto", "real"):
            rt.session.mode = body["mode"]
            rt.session.real = realdj.RealDJ(rt.session, vibe=rt.session.vibe) if rt.session.mode == "real" else None
        if rt.session.paused:
            rt.session.resume()
        return _build_booth_payload(rt, full=False)

    try:
        await rt.session.handle(body)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc))
    return _build_booth_payload(rt, full=False)


@app.post("/api/pads/sound")
async def api_pad_sound(request: Request, name: str = Query("", max_length=80)):
    """A sound of one's own for the pads (hands.py): the body is an audio file or a recording from the page."""
    data = b""
    async for piece in request.stream():
        data += piece
        if len(data) > 4 * 1024 * 1024:
            raise HTTPException(413, "That sound is too long.")
    rt = get_runtime()
    try:
        await asyncio.to_thread(hands.keep_sound, rt.session, data, name)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return _build_booth_payload(rt, full=False)


async def _safe_prefetch_lyrics(track: dict):
    try:
        await lyrics_service.fetch_or_transcribe(track, force_whisper=False)
    except Exception:
        pass


# --------------------------------------------------------------------------
# Mix Editor & Preview
# --------------------------------------------------------------------------

@app.post("/api/booth/mix/preview")
async def api_mix_preview(req: MixPreviewRequest):
    rt = get_runtime()
    engine = rt.session.engine
    with engine.lock:
        out_d = engine.decks.get(req.out_deck.upper())
        in_d = engine.decks.get(req.in_deck.upper())
        if not out_d or not in_d or not out_d.loaded or not in_d.loaded:
            raise HTTPException(400, "Load songs on both Deck A and Deck B to preview a mix.")
    try:
        clean = mixes.clean(req.mix)
        wav_bytes = await asyncio.get_running_loop().run_in_executor(
            None, dj.preview_mix, out_d, in_d, clean
        )
        return Response(content=wav_bytes, media_type="audio/wav")
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/mixes")
def api_list_saved_mixes():
    data = mixes._load()
    out = []
    for pair_key, val in data.items():
        if isinstance(val, dict):
            out.append({"pair": pair_key, **val})
    out.sort(key=lambda x: x.get("at") or 0, reverse=True)
    return {"mixes": out}


# --------------------------------------------------------------------------
# Live Set Recording
# --------------------------------------------------------------------------

@app.get("/api/recordings")
def api_recordings():
    rt = get_runtime()
    return {"state": rt.audio.recording_state(), "files": rt.audio.list_recordings()}


@app.post("/api/recordings/start")
def api_record_start(req: RecordStartRequest):
    rt = get_runtime()
    return rt.audio.start_recording(fmt=req.format, name=req.name)


@app.post("/api/recordings/stop")
def api_record_stop():
    rt = get_runtime()
    stopped = rt.audio.stop_recording()
    return {"stopped": stopped, "files": rt.audio.list_recordings()}


@app.get("/api/recordings/download/{filename}")
def api_record_download(filename: str):
    safe = Path(filename).name
    path = config.RECORDINGS_DIR / safe
    if not path.is_file():
        raise HTTPException(404, "Recording not found")
    return FileResponse(path, filename=safe)


# --------------------------------------------------------------------------
# Library, Folders, Drag-and-Drop Uploads & Smart Playlists
# --------------------------------------------------------------------------

@app.get("/api/library")
def api_library(
    q: str = "",
    station: Optional[str] = None,
    min_bpm: Optional[float] = None,
    max_bpm: Optional[float] = None,
    stems_only: bool = False,
    match_deck: Optional[str] = None,
):
    rt = get_runtime()
    ref_bpm = ref_camelot = None
    if match_deck and match_deck.upper() in ("A", "B"):
        with rt.session.engine.lock:
            d = rt.session.engine.decks[match_deck.upper()]
            if d.loaded:
                ref_bpm = d.live_bpm() or d.bpm
                ref_camelot = d.meta.get("camelot")
    tracks = rt.library.list_tracks(
        q=q, station=station, min_bpm=min_bpm, max_bpm=max_bpm,
        stems_only=stems_only, ref_bpm=ref_bpm, ref_camelot=ref_camelot,
    )
    return {
        "tracks": tracks,
        "folders": config.load_settings().get("music_folders") or [],
        "stations": stations.catalog(),
    }


@app.post("/api/library/folders")
async def api_add_folder(req: FolderRequest):
    rt = get_runtime()
    p = Path(req.path).expanduser().resolve()
    if not p.is_dir():
        raise HTTPException(400, f"Folder not found: {p}")
    settings = config.load_settings()
    folders = list(settings.get("music_folders") or [])
    if str(p) not in folders:
        folders.append(str(p))
        config.save_settings({"music_folders": folders})
    stats = await asyncio.get_running_loop().run_in_executor(None, rt.library.scan_folders, folders)
    return {"folders": folders, "scan": stats}


@app.delete("/api/library/folders")
async def api_remove_folder(path: str = Query(...)):
    settings = config.load_settings()
    folders = [f for f in (settings.get("music_folders") or []) if f != path]
    config.save_settings({"music_folders": folders})
    return {"folders": folders}


@app.post("/api/library/scan")
async def api_scan_library():
    rt = get_runtime()
    stats = await asyncio.get_running_loop().run_in_executor(None, rt.library.scan_folders)
    return {"scan": stats}


@app.post("/api/library/import-paths")
async def api_import_paths(req: PathsRequest):
    """Import dropped local file or folder paths directly (zero copy — plays from original disk location)."""
    rt = get_runtime()
    imported = []
    folders_to_scan = []
    for raw in req.paths:
        p = Path(raw).expanduser().resolve()
        if p.is_dir():
            folders_to_scan.append(str(p))
        elif p.is_file() and p.suffix.lower() in library.AUDIO_EXTS:
            rec = rt.library.add_file(p)
            if rec:
                imported.append(rt.library.enrich(rec))
    if folders_to_scan:
        settings = config.load_settings()
        folders = list(settings.get("music_folders") or [])
        for f in folders_to_scan:
            if f not in folders:
                folders.append(f)
        config.save_settings({"music_folders": folders})
        await asyncio.get_running_loop().run_in_executor(None, rt.library.scan_folders, folders_to_scan)

    if req.enqueue:
        for t in imported:
            rt.crate.enqueue_track(t["id"])
    if req.load_deck and req.load_deck.upper() in ("A", "B") and imported:
        rt.session.load_in_background(req.load_deck.upper(), rt.library.to_crate_item(imported[0]))
    if req.auto_prep and imported:
        rt.prep.enqueue([t["id"] for t in imported if not t.get("analyzed")], stages=["analyze"])
    return {"imported": imported, "count": len(imported)}


@app.post("/api/library/upload")
async def api_upload_audio(
    files: list[UploadFile] = File(...),
    enqueue: bool = Query(False),
    load_deck: Optional[str] = Query(None),
):
    """Browser fallback upload when running in --web mode without Electron native file paths."""
    rt = get_runtime()
    uploads_dir = config.DATA_DIR / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    imported = []
    for uf in files:
        fname = Path(uf.filename or "track.mp3").name
        ext = Path(fname).suffix.lower()
        if ext not in library.AUDIO_EXTS:
            continue
        dest = uploads_dir / fname
        if dest.exists():
            dest = uploads_dir / f"{dest.stem}-{int(time.time())}{ext}"
        data = await uf.read()
        dest.write_bytes(data)
        rec = rt.library.add_file(dest)
        if rec:
            imported.append(rt.library.enrich(rec))
    if enqueue:
        for t in imported:
            rt.crate.enqueue_track(t["id"])
    if load_deck and load_deck.upper() in ("A", "B") and imported:
        rt.session.load_in_background(load_deck.upper(), rt.library.to_crate_item(imported[0]))
    if imported:
        rt.prep.enqueue([t["id"] for t in imported if not t.get("analyzed")], stages=["analyze"])
    return {"imported": imported, "count": len(imported)}


@app.delete("/api/library/tracks/{track_id}")
def api_delete_track(track_id: str):
    rt = get_runtime()
    if not rt.library.remove_track(track_id):
        raise HTTPException(404, "Track not found")
    return {"ok": True}


@app.get("/api/library/smart-mixes")
def api_smart_mixes():
    """Generate automatic harmonic & vibe playlists using Hoffle's stem_mixes engine."""
    rt = get_runtime()
    tracks = rt.library.list_tracks()
    # Build stem_mixes-compatible records
    songs = [
        {
            "id": t["id"],
            "title": t["display_title"],
            "url": t["id"],
            "bpm": t.get("bpm"),
            "camelot": t.get("camelot"),
            "energy": t.get("energy"),
            "duration": t.get("duration"),
            "stemmed": bool(t.get("has_stems") or t.get("analyzed")),
            "karaoke": bool(t.get("has_stems")),
        }
        for t in tracks
        if t.get("bpm")
    ]
    # Also relax MIN_SIZE when user has a small starter library
    old_min = stem_mixes.MIN_SIZE
    try:
        stem_mixes.MIN_SIZE = min(old_min, max(2, len(songs)))
        mixes_out = stem_mixes.build(songs)
    finally:
        stem_mixes.MIN_SIZE = old_min
    return {"playlists": mixes_out}


# --------------------------------------------------------------------------
# Queue / Crate
# --------------------------------------------------------------------------

@app.get("/api/queue")
def api_get_queue():
    rt = get_runtime()
    return {"items": rt.crate.items()}


@app.post("/api/queue/add")
def api_queue_add(req: QueueAddRequest):
    rt = get_runtime()
    if req.play_next and len(req.track_ids) == 1:
        rt.crate.enqueue_track(req.track_ids[0], play_next=True)
    else:
        rt.crate.enqueue_tracks(req.track_ids, clear_first=req.clear_first)
    return {"items": rt.crate.items()}


@app.post("/api/queue/reorder")
def api_queue_reorder(req: QueueReorderRequest):
    rt = get_runtime()
    if not rt.crate.reorder(req.from_index, req.to_index):
        raise HTTPException(400, "Invalid queue indices")
    return {"items": rt.crate.items()}


@app.post("/api/queue/smart-order")
def api_queue_smart_order():
    rt = get_runtime()
    return {"items": rt.crate.smart_reorder()}


@app.delete("/api/queue/{index}")
def api_queue_remove(index: int):
    rt = get_runtime()
    if not rt.crate.remove(index):
        raise HTTPException(404, "Queue item not found")
    return {"items": rt.crate.items()}


@app.delete("/api/queue")
def api_queue_clear():
    rt = get_runtime()
    rt.crate.clear()
    return {"items": []}


# --------------------------------------------------------------------------
# Prep Lab (Batch Pre-Analysis, Stems, Lyrics, Whisper, Brain)
# --------------------------------------------------------------------------

@app.get("/api/prep/status")
def api_prep_status():
    return get_runtime().prep.state()


@app.post("/api/prep/enqueue")
def api_prep_enqueue(req: PrepRequest):
    rt = get_runtime()
    jobs = rt.prep.enqueue(req.track_ids, req.stages)
    return {"enqueued": len(jobs), "jobs": jobs, "state": rt.prep.state()}


@app.post("/api/prep/all")
def api_prep_all(stages: list[str] = Query(default=["analyze"])):
    rt = get_runtime()
    ids = [t["id"] for t in rt.library.list_tracks()]
    jobs = rt.prep.enqueue(ids, stages)
    return {"enqueued": len(jobs), "state": rt.prep.state()}


@app.post("/api/prep/pause")
def api_prep_pause(paused: bool = Query(True)):
    rt = get_runtime()
    rt.prep.paused = paused
    return rt.prep.state()


@app.post("/api/prep/cancel")
def api_prep_cancel():
    rt = get_runtime()
    cancelled = rt.prep.cancel_pending()
    return {"cancelled": cancelled, "state": rt.prep.state()}


@app.post("/api/prep/clear")
def api_prep_clear():
    rt = get_runtime()
    rt.prep.clear_finished()
    return rt.prep.state()


# --------------------------------------------------------------------------
# Lyrics & Local Whisper
# --------------------------------------------------------------------------

@app.get("/api/tracks/{track_id}/lyrics")
async def api_get_lyrics(
    track_id: str,
    fetch: bool = Query(False),
    force_whisper: bool = Query(False),
    refresh: bool = Query(False),
):
    rt = get_runtime()
    track = rt.library.get(track_id)
    if not track:
        raise HTTPException(404, "Track not found")
    if not fetch and not force_whisper and not refresh:
        cached = lyrics_service.load_cached_lyrics(track)
        if cached:
            return cached
        return {"source": "none", "mode": "none", "word_timed": False, "offset": 0.0, "lines": []}
    try:
        return await lyrics_service.fetch_or_transcribe(track, force_whisper=force_whisper, force_refresh=refresh)
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/tracks/{track_id}/lyrics/offset")
def api_shift_lyrics(track_id: str, req: LyricsOffsetRequest):
    rt = get_runtime()
    track = rt.library.get(track_id)
    if not track:
        raise HTTPException(404, "Track not found")
    try:
        return lyrics_service.adjust_offset(track, req.delta)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


# --------------------------------------------------------------------------
# Data Repos (hoffle-ai-dj-data Git Sync & Sharing)
# --------------------------------------------------------------------------

@app.get("/api/data-repos")
def api_list_data_repos():
    return {
        "repos": data_repo.list_repos(),
        "local": data_repo.local_brain_summary(),
        "data_dir": str(config.DATA_DIR),
    }


@app.post("/api/data-repos/connect")
async def api_connect_data_repo(req: RepoConnectRequest):
    try:
        return await asyncio.get_running_loop().run_in_executor(
            None, data_repo.connect_repo, req.source, req.name, req.branch, req.import_now
        )
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/data-repos/{repo_id}/sync")
async def api_sync_data_repo(repo_id: str, pull: bool = Query(True), overwrite: bool = Query(False)):
    try:
        res = await asyncio.get_running_loop().run_in_executor(
            None, data_repo.import_from_repo, repo_id, pull, overwrite
        )
        return {"imported": res, "local": data_repo.local_brain_summary(), "repos": data_repo.list_repos()}
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/data-repos/sync-all")
async def api_sync_all_data_repos():
    results = await asyncio.get_running_loop().run_in_executor(None, data_repo.sync_auto_repos)
    return {"results": results, "local": data_repo.local_brain_summary(), "repos": data_repo.list_repos()}


@app.patch("/api/data-repos/{repo_id}")
def api_patch_data_repo(repo_id: str, req: RepoAutoSyncRequest):
    try:
        updated = data_repo.set_repo_auto_sync(repo_id, req.auto_sync)
        return {"repo": updated, "repos": data_repo.list_repos()}
    except ValueError as exc:
        raise HTTPException(404, str(exc))


@app.delete("/api/data-repos/{repo_id}")
def api_delete_data_repo(repo_id: str, delete_clone: bool = Query(False)):
    if not data_repo.remove_repo(repo_id, delete_clone=delete_clone):
        raise HTTPException(404, "Repository not found")
    return {"ok": True, "repos": data_repo.list_repos()}


@app.post("/api/data-repos/export")
async def api_export_data_repo(req: RepoExportRequest):
    try:
        return await asyncio.get_running_loop().run_in_executor(
            None,
            data_repo.export_to_repo,
            req.target_path,
            req.commit_message,
            req.push,
            req.init_git,
            req.remote_url,
        )
    except Exception as exc:
        raise HTTPException(400, str(exc))


# --------------------------------------------------------------------------
# WebSockets: Real-Time Booth State & 48 kHz Audio PCM Stream
# --------------------------------------------------------------------------

@app.websocket("/ws/state")
async def ws_state(ws: WebSocket):
    await ws.accept()
    rt = get_runtime()
    last_wave_ids = {"A": -1, "B": -1}
    try:
        while True:
            with rt.session.engine.lock:
                cur_waves = {n: rt.session.engine.decks[n].wave_id for n in ("A", "B")}
            need_full = cur_waves != last_wave_ids
            payload = _build_booth_payload(rt, full=need_full)
            last_wave_ids = cur_waves
            await ws.send_text(json.dumps(payload, separators=(",", ":")))
            await asyncio.sleep(0.066)  # ~15 Hz smooth meters, jog, waveform & visualizer
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("ws_state closed: %s", exc)


@app.websocket("/ws/audio")
async def ws_audio(ws: WebSocket):
    await ws.accept()
    rt = get_runtime()
    q = rt.audio.subscribe_ws()
    try:
        while True:
            pcm_bytes = await q.get()
            await ws.send_bytes(pcm_bytes)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("ws_audio closed: %s", exc)
    finally:
        rt.audio.unsubscribe_ws(q)


# --------------------------------------------------------------------------
# Serve Pre-Built React Frontend (works in both Electron & --web browser mode)
# --------------------------------------------------------------------------

if FRONTEND_DIST.is_dir():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("ws/"):
            raise HTTPException(404, "Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
else:
    @app.get("/")
    def api_root():
        return JSONResponse({
            "app": config.APP_NAME,
            "status": "Backend running. Build frontend (`cd frontend && npm run build`) or run Vite dev server.",
        })


def main():
    import argparse
    import uvicorn

    parser = argparse.ArgumentParser(description=config.APP_NAME)
    parser.add_argument("--host", default=os.environ.get("HOFFLE_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("HOFFLE_PORT", "8742")))
    args = parser.parse_args()
    uvicorn.run("backend.server:app", host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
