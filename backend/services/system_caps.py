"""Hardware and optional open-source dependency detection + on-demand installer."""

import asyncio
import importlib.util
import os
import platform
import shutil
import subprocess
import sys
import time
from pathlib import Path

from ..engine import keylock, stems

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _has_pkg(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def _detect_gpu() -> dict:
    info = {"accelerator": "cpu", "name": platform.processor() or platform.machine()}
    if platform.system() == "Darwin" and platform.machine() == "arm64":
        info["apple_silicon"] = True
        info["name"] = "Apple Silicon (MPS)"
    if _has_pkg("torch"):
        try:
            import torch
            if torch.cuda.is_available():
                info["accelerator"] = "cuda"
                info["name"] = torch.cuda.get_device_name(0)
            elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                info["accelerator"] = "mps"
                info["name"] = "Apple Silicon GPU (MPS)"
        except Exception:
            pass
    elif shutil.which("nvidia-smi"):
        try:
            out = subprocess.run(
                ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
                capture_output=True, text=True, timeout=5,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if out.returncode == 0 and out.stdout.strip():
                info["accelerator"] = "cuda-ready"
                info["name"] = out.stdout.strip().splitlines()[0]
        except Exception:
            pass
    return info


def capabilities() -> dict:
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")
    git_path = shutil.which("git")
    uv_path = shutil.which("uv")
    has_torch = _has_pkg("torch")
    has_demucs = _has_pkg("demucs") and has_torch
    has_whisper = _has_pkg("faster_whisper")
    has_torchaudio = _has_pkg("torchaudio") and has_torch
    has_uroman = _has_pkg("uroman")
    has_transformers = _has_pkg("transformers") and has_torch
    has_allin1 = _has_pkg("allin1") or _has_pkg("allin1_infer")
    has_sounddevice = _has_pkg("sounddevice")

    sys_name = platform.system()
    ffmpeg_hint = (
        "brew install ffmpeg"
        if sys_name == "Darwin"
        else "winget install Gyan.FFmpeg"
        if sys_name == "Windows"
        else "sudo apt install ffmpeg"
    )
    rb_hint = (
        "brew install rubberband"
        if sys_name == "Darwin"
        else "Optional on Windows: place rubberband.dll in %USERPROFILE%\\.hoffle-dj\\bin (decks work in varispeed without it)"
        if sys_name == "Windows"
        else "sudo apt install librubberband2"
    )

    return {
        "os": sys_name.lower(),
        "arch": platform.machine(),
        "python": platform.python_version(),
        "cpu_cores": os.cpu_count() or 2,
        "gpu": _detect_gpu(),
        "tools": {
            "ffmpeg": {"installed": bool(ffmpeg_path), "path": ffmpeg_path, "hint": ffmpeg_hint},
            "ffprobe": {"installed": bool(ffprobe_path), "path": ffprobe_path},
            "git": {"installed": bool(git_path), "path": git_path},
            "uv": {"installed": bool(uv_path), "path": uv_path},
            "rubberband": {
                "installed": keylock.available(),
                "hint": rb_hint,
            },
        },
        "extras": {
            "stems": {
                "installed": has_demucs,
                "label": "Demucs Stem Separation",
                "description": "4-stem (drums/bass/vocals/other) & 6-stem (guitar/piano) live AI isolation.",
                "size_hint": "~1.8 GB (PyTorch + Demucs)",
            },
            "lyrics-ai": {
                "installed": has_whisper,
                "mms_align": has_torchaudio and has_uroman,
                "label": "Whisper & Word-Level Alignment",
                "description": "Local faster-whisper transcription + word-by-word vocal alignment.",
                "size_hint": "~500 MB + model weights",
            },
            "brain": {
                "installed": has_transformers or has_allin1,
                "clap": has_transformers,
                "allin1": has_allin1,
                "label": "AI Sound Brain (CLAP + Structure)",
                "description": "Deep sound similarity embeddings & beat/chorus section detection.",
                "size_hint": "~1.2 GB",
            },
            "native-audio": {
                "installed": has_sounddevice,
                "label": "Native Audio Device Output",
                "description": "Direct PortAudio hardware output (optional; WebAudio works out of the box).",
                "size_hint": "~5 MB",
            },
        },
        "install_jobs": dict(_install_jobs),
    }


_install_jobs: dict[str, dict] = {}


async def install_extra(extra_name: str) -> dict:
    """Install one optional dependency group into the current Python environment."""
    allowed = {"stems", "lyrics-ai", "brain", "native-audio"}
    if extra_name not in allowed:
        raise ValueError(f"Unknown extra: {extra_name}")
    current = _install_jobs.get(extra_name)
    if current and current.get("status") == "running":
        return current

    job = {
        "extra": extra_name,
        "status": "running",
        "started_at": time.time(),
        "finished_at": None,
        "log": [],
        "error": None,
    }
    _install_jobs[extra_name] = job

    async def _run():
        uv = shutil.which("uv")
        if uv:
            cmd = [uv, "pip", "install", "--python", sys.executable, "-e", f"{PROJECT_ROOT}[{extra_name}]"]
        else:
            cmd = [sys.executable, "-m", "pip", "install", "-e", f"{PROJECT_ROOT}[{extra_name}]"]
        job["log"].append(f"$ {' '.join(cmd)}")
        try:
            extra_kwargs = {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)} if sys.platform == "win32" else {}
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                **extra_kwargs,
            )
            assert proc.stdout is not None
            while True:
                line = await proc.stdout.readline()
                if not line:
                    break
                text = line.decode(errors="replace").rstrip()
                if text:
                    job["log"] = (job["log"] + [text])[-80:]
            rc = await proc.wait()
            if rc == 0:
                job["status"] = "done"
                stems.reset_enabled_cache()
            else:
                job["status"] = "failed"
                job["error"] = f"Installer exited with code {rc}"
        except Exception as exc:
            job["status"] = "failed"
            job["error"] = str(exc)
        finally:
            job["finished_at"] = time.time()

    asyncio.create_task(_run())
    return job
