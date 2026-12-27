"""Real-time 48 kHz audio pump, WebSocket PCM streamer, native PortAudio output,
live set recorder (FLAC/WAV/MP3), and Club Visualizer envelope feed."""

import asyncio
import logging
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Optional

from .. import config
from ..engine import club, dj

logger = logging.getLogger("HoffleStudio.AudioOut")

SR = dj.SR          # 48_000
BLOCK = dj.BLOCK    # 960 samples (20 ms)
BLOCK_S = BLOCK / SR


class LiveAudioManager:
    """Drives DJEngine.render() on a precise 20 ms clock and distributes PCM to:
      1. Connected WebSocket AudioWorklet clients (zero-dependency playback on macOS/Linux/Windows)
      2. Optional native PortAudio output (sounddevice)
      3. Optional live set recorder (ffmpeg -> FLAC / WAV / MP3)
      4. Reactive Club Visualizer frame snapshots
    """

    def __init__(self, session: dj.DJSession):
        self.session = session
        self.engine = session.engine
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._loop: Optional[asyncio.AbstractEventLoop] = None

        # WebSocket audio subscribers: set of (loop, asyncio.Queue)
        self._ws_lock = threading.Lock()
        self._ws_queues: set[asyncio.Queue] = set()

        # Optional native sounddevice output
        self._native_stream = None
        self._native_mode = config.load_settings().get("audio_output", "web")
        self._native_device = config.load_settings().get("native_device")

        # Live set recording state
        self._rec_lock = threading.Lock()
        self._rec_proc: Optional[subprocess.Popen] = None
        self._rec_info: Optional[dict] = None

        # Latest reactive club light frame for the visualizer UI
        self._light_lock = threading.Lock()
        self.latest_light = {
            "kick": 0.0, "snare": 0.0, "bass": 0.0, "vocals": 0.0, "melody": 0.0, "level": 0.0,
            "beat": 0.0, "bpm": 120.0, "stems": False, "notes": [0, 0, 0],
        }

    def start(self, loop: asyncio.AbstractEventLoop):
        self._loop = loop
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self.session.live = True
        self._configure_native_output()
        self._thread = threading.Thread(target=self._pump_loop, name="hoffle-audio-pump", daemon=True)
        self._thread.start()
        logger.info("Real-time 48 kHz audio pump started (output=%s)", self._native_mode)

    def stop(self):
        self._stop.set()
        self.stop_recording()
        self._close_native_output()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def subscribe_ws(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=24)
        with self._ws_lock:
            self._ws_queues.add(q)
        return q

    def unsubscribe_ws(self, q: asyncio.Queue):
        with self._ws_lock:
            self._ws_queues.discard(q)

    def configure_output(self, mode: str, device=None):
        self._native_mode = mode
        self._native_device = device
        self._configure_native_output()

    def list_native_devices(self) -> list[dict]:
        try:
            import sounddevice as sd
            out = []
            for idx, dev in enumerate(sd.query_devices()):
                if dev.get("max_output_channels", 0) >= 2:
                    out.append({
                        "index": idx,
                        "name": dev["name"],
                        "channels": dev["max_output_channels"],
                        "samplerate": int(dev["default_samplerate"]),
                    })
            return out
        except Exception:
            return []

    def _close_native_output(self):
        stream, self._native_stream = self._native_stream, None
        if stream is not None:
            try:
                stream.stop()
                stream.close()
            except Exception:
                pass

    def _configure_native_output(self):
        self._close_native_output()
        if self._native_mode not in ("native", "both"):
            return
        try:
            import sounddevice as sd
            self._native_stream = sd.RawOutputStream(
                samplerate=SR,
                blocksize=BLOCK,
                channels=2,
                dtype="int16",
                device=self._native_device,
                latency="low",
            )
            self._native_stream.start()
            logger.info("Native PortAudio output active (device=%s)", self._native_device)
        except Exception as exc:
            logger.warning("Native PortAudio output unavailable (%s); staying on WebAudio stream", exc)
            self._native_stream = None

    # ---- Live set recording ----

    def recording_state(self) -> dict:
        with self._rec_lock:
            if not self._rec_info:
                return {"recording": False}
            return {
                "recording": True,
                "path": self._rec_info["path"],
                "filename": os.path.basename(self._rec_info["path"]),
                "format": self._rec_info["format"],
                "seconds": round(time.time() - self._rec_info["started_at"], 1),
            }

    def start_recording(self, fmt: Optional[str] = None, name: Optional[str] = None) -> dict:
        with self._rec_lock:
            if self._rec_proc is not None:
                return self.recording_state()
            config.ensure_dirs()
            fmt = (fmt or config.load_settings().get("recording_format") or "flac").lower()
            if fmt not in ("flac", "wav", "mp3"):
                fmt = "flac"
            stamp = time.strftime("%Y%m%d-%H%M%S")
            safe = "".join(c for c in (name or "hoffle-set") if c.isalnum() or c in "-_ ")[:40].strip() or "hoffle-set"
            out_path = config.RECORDINGS_DIR / f"{safe}-{stamp}.{fmt}"
            codec = {"flac": ["-c:a", "flac"], "wav": ["-c:a", "pcm_s16le"], "mp3": ["-c:a", "libmp3lame", "-b:a", "320k"]}[fmt]
            cmd = [
                "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
                "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
                *codec, str(out_path),
            ]
            self._rec_proc = subprocess.Popen(
                cmd,
                stdin=subprocess.PIPE,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            self._rec_info = {"path": str(out_path), "format": fmt, "started_at": time.time()}
            logger.info("Started live set recording -> %s", out_path)
            return {
                "recording": True,
                "path": str(out_path),
                "filename": out_path.name,
                "format": fmt,
                "seconds": 0.0,
            }

    def stop_recording(self) -> Optional[dict]:
        with self._rec_lock:
            proc, self._rec_proc = self._rec_proc, None
            info, self._rec_info = self._rec_info, None
        if proc is not None:
            try:
                if proc.stdin:
                    proc.stdin.close()
                proc.wait(timeout=10)
            except Exception:
                proc.kill()
        if info:
            info["seconds"] = round(time.time() - info["started_at"], 1)
            info["size_bytes"] = Path(info["path"]).stat().st_size if Path(info["path"]).exists() else 0
            logger.info("Stopped live set recording: %s (%.1fs)", info["path"], info["seconds"])
        return info

    def list_recordings(self) -> list[dict]:
        config.ensure_dirs()
        out = []
        for p in sorted(config.RECORDINGS_DIR.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
            if p.is_file() and p.suffix.lower() in (".flac", ".wav", ".mp3"):
                st = p.stat()
                out.append({
                    "filename": p.name,
                    "path": str(p),
                    "format": p.suffix.lstrip(".").lower(),
                    "size_bytes": st.st_size,
                    "created_at": st.st_mtime,
                })
        return out[:50]

    # ---- Pump loop ----

    def _compute_light_frame(self):
        try:
            with self.engine.lock:
                playing = any(d.playing for d in self.engine.decks.values())
                if not playing or self.engine.paused:
                    with self._light_lock:
                        for k in ("kick", "snare", "bass", "vocals", "melody", "level"):
                            self.latest_light[k] = round(self.latest_light[k] * 0.8, 3)
                    return
                values, notes, beat, bpm, lit_by_stems = club.frame(self.engine)
            with self._light_lock:
                self.latest_light = {
                    "kick": round(float(values[0]), 3),
                    "snare": round(float(values[1]), 3),
                    "bass": round(float(values[2]), 3),
                    "vocals": round(float(values[3]), 3),
                    "melody": round(float(values[4]), 3),
                    "level": round(float(values[5]), 3),
                    "beat": round(float(beat), 3),
                    "bpm": round(float(bpm or 120.0), 2),
                    "stems": bool(lit_by_stems),
                    "notes": [int(n) for n in notes],
                }
        except Exception:
            pass

    def _broadcast_ws(self, pcm_bytes: bytes):
        if not self._loop or self._loop.is_closed():
            return
        with self._ws_lock:
            if not self._ws_queues:
                return
            targets = list(self._ws_queues)

        def _push():
            for q in targets:
                if q.full():
                    try:
                        q.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                try:
                    q.put_nowait(pcm_bytes)
                except asyncio.QueueFull:
                    pass

        self._loop.call_soon_threadsafe(_push)

    def _pump_loop(self):
        next_tick = time.perf_counter()
        frame_count = 0
        while not self._stop.is_set():
            try:
                pcm_bytes = self.engine.render()
            except Exception:
                logger.exception("DJEngine.render error")
                pcm_bytes = bytes(dj.FRAME_BYTES)

            frame_count += 1
            if frame_count % 2 == 0:  # 25 Hz light visualizer update
                self._compute_light_frame()

            if self._native_mode in ("web", "both"):
                self._broadcast_ws(pcm_bytes)

            if self._native_stream is not None:
                try:
                    self._native_stream.write(pcm_bytes)
                except Exception:
                    pass

            with self._rec_lock:
                proc = self._rec_proc
            if proc is not None and proc.stdin:
                try:
                    proc.stdin.write(pcm_bytes)
                except Exception:
                    self.stop_recording()

            next_tick += BLOCK_S
            now = time.perf_counter()
            delay = next_tick - now
            if delay > 0:
                time.sleep(delay)
            elif delay < -0.2:
                # Re-sync after sleep/suspend
                next_tick = now
