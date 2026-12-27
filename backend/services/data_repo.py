"""Shareable ai-dj-data Git Repository Sync (compatible with hoffle-ai-dj-data).

Anyone can:
  1. Connect a local folder or Git/GitHub repository URL (public or private) containing
     pre-analyzed DJ brain data (songs.json, emb.npy, sound.npy, structure.json, plans.json,
     stations.json, reviews.json, dj_mixes.json, music_lufs.json, mix_analysis.json,
     stems_cache/*.words.json, stems_cache/*.melody.json, loops/*.json).
  2. Pull & Merge it into their local Hoffle AI DJ Studio brain without clobbering newer edits.
  3. Export, Privacy-Scan, Commit & Push their own analyzed library brain, custom mixes,
     beat grids, LUFS, and word timings to their own GitHub repository.

Privacy & Secret Guardrails (inspired by hoffle-ai-dj-data/backup.py):
  - Audio binaries (.mp3/.flac/.wav/.ogg/.m4a/.opus/.webm) are NEVER exported.
  - Files larger than 95 MB (GitHub limit) are skipped automatically.
  - Files matching secret/credential patterns (API keys, private keys, tokens, .env) are blocked.
"""

import fnmatch
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import time
from pathlib import Path
from typing import Optional

import numpy as np

from .. import config
from ..engine import djbrain, lufs, mixer, mixes, stations, words

logger = logging.getLogger("HoffleStudio.DataRepo")

NEVER_EXPORT = (
    "*.key", "*.pem", "*cookies*", "*token*", ".env", ".env.*", "*secret*",
    "*.sqlite*", "*.log", "__pycache__", "*.pyc",
    "*.mp3", "*.ogg", "*.flac", "*.wav", "*.m4a", "*.opus", "*.webm", "*.aiff",
    "*.pt", "*.pth", "*.safetensors", "*.gguf", "*.raw",
)
SECRET_RE = re.compile(
    rb"BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}"
    rb"|AIza[0-9A-Za-z_-]{35}|\bsk-[A-Za-z0-9_-]{24,}|xox[bap]-[A-Za-z0-9-]{10,}"
    rb"|\bAKIA[0-9A-Z]{16}\b|discord(?:app)?\.com/api/webhooks/\d"
    rb"|(?i:(?:password|passwd|api_?key|client_secret|auth_token)[\"']?\s*[:=]\s*[\"'][A-Za-z0-9+/_=-]{16,}[\"'])"
)
MAX_FILE_BYTES = 95 * 1024 * 1024


def _run_git(repo_dir: Path, *args: str, timeout: int = 120) -> str:
    proc = subprocess.run(
        ["git", "-C", str(repo_dir), *args],
        capture_output=True, text=True, timeout=timeout,
        encoding="utf-8", errors="replace",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or f"git {' '.join(args)} failed")
    return proc.stdout.strip()


def _safe_repo_id(source: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", source.rstrip("/").split("/")[-1].replace(".git", "")).strip("-").lower()
    h = hashlib.sha1(source.encode("utf-8")).hexdigest()[:8]
    return f"{slug[:24] or 'repo'}-{h}"


def _allowed_export_name(rel_path: str) -> bool:
    for part in Path(rel_path).parts:
        for pat in NEVER_EXPORT:
            if fnmatch.fnmatch(part.lower(), pat.lower()):
                return False
    return True


def scan_for_secrets(content: bytes) -> Optional[str]:
    m = SECRET_RE.search(content)
    if m:
        return f"Potential secret detected ({m.group(0)[:18].decode(errors='replace')}...)"
    return None


def _booth_root(repo_path: Path) -> Path:
    """Detect whether the repo uses hoffle-ai-dj-data's `booth/` subfolder or stores files at root."""
    if (repo_path / "booth").is_dir():
        return repo_path / "booth"
    return repo_path


def inspect_repo(repo_path: Path) -> dict:
    root = _booth_root(repo_path)
    brain = root / "dj_brain"
    stems_dir = root / "stems_cache"
    counts = {
        "brain_songs": 0,
        "plans": 0,
        "structures": 0,
        "stations": 0,
        "mixes": 0,
        "lufs": 0,
        "mix_analysis": 0,
        "words": 0,
        "melodies": 0,
        "has_embeddings": (brain / "emb.npy").exists() or (brain / "sound.npy").exists(),
    }
    try:
        if (brain / "songs.json").exists():
            counts["brain_songs"] = len(json.loads((brain / "songs.json").read_text(encoding="utf-8")))
    except Exception:
        pass
    try:
        if (brain / "plans.json").exists():
            counts["plans"] = len((json.loads((brain / "plans.json").read_text(encoding="utf-8")) or {}).get("songs") or {})
    except Exception:
        pass
    try:
        if (brain / "structure.json").exists():
            counts["structures"] = len((json.loads((brain / "structure.json").read_text(encoding="utf-8")) or {}).get("songs") or {})
    except Exception:
        pass
    try:
        if (brain / "stations.json").exists():
            counts["stations"] = len((json.loads((brain / "stations.json").read_text(encoding="utf-8")) or {}).get("songs") or {})
    except Exception:
        pass
    try:
        if (root / "dj_mixes.json").exists():
            counts["mixes"] = len(json.loads((root / "dj_mixes.json").read_text(encoding="utf-8")))
    except Exception:
        pass
    try:
        if (root / "music_lufs.json").exists():
            counts["lufs"] = len(json.loads((root / "music_lufs.json").read_text(encoding="utf-8")))
    except Exception:
        pass
    try:
        if (root / "mix_analysis.json").exists():
            counts["mix_analysis"] = len(json.loads((root / "mix_analysis.json").read_text(encoding="utf-8")))
    except Exception:
        pass
    if stems_dir.is_dir():
        for name in os.listdir(stems_dir):
            if name.endswith(".words.json"):
                counts["words"] += 1
            elif name.endswith(".melody.json"):
                counts["melodies"] += 1
    return counts


def local_brain_summary() -> dict:
    return inspect_repo(config.DATA_DIR)


def list_repos() -> list[dict]:
    settings = config.load_settings()
    repos = settings.get("data_repos") or []
    out = []
    for r in repos:
        item = dict(r)
        p = Path(item.get("path") or "")
        item["exists"] = p.is_dir()
        item["is_git"] = (p / ".git").is_dir()
        item["auto_sync"] = bool(item.get("auto_sync", bool(item.get("url"))))
        item["stats"] = inspect_repo(p) if item["exists"] else {}
        out.append(item)
    return out


def connect_repo(source: str, name: Optional[str] = None, branch: str = "", import_now: bool = True) -> dict:
    """Connect a local directory or clone a Git repository URL as an ai-dj-data source."""
    source = (source or "").strip()
    if not source:
        raise ValueError("Provide a Git repository URL or a local folder path.")
    config.ensure_dirs()
    is_url = source.startswith(("http://", "https://", "git@", "ssh://"))
    rid = _safe_repo_id(source)

    if is_url:
        target = config.REPOS_DIR / rid
        if not target.exists():
            cmd = ["git", "clone", "--depth", "1"]
            if branch:
                cmd += ["--branch", branch]
            cmd += [source, str(target)]
            proc = subprocess.run(
                cmd,
                capture_output=True, text=True, timeout=240,
                encoding="utf-8", errors="replace",
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if proc.returncode != 0:
                raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "git clone failed")
        else:
            try:
                _run_git(target, "pull", "--ff-only")
            except Exception as exc:
                logger.warning("git pull skipped on existing clone: %s", exc)
        repo_path = target
        display_name = name or source.rstrip("/").split("/")[-1].replace(".git", "")
    else:
        repo_path = Path(source).expanduser().resolve()
        if not repo_path.is_dir():
            raise ValueError(f"Folder does not exist: {repo_path}")
        display_name = name or repo_path.name

    settings = config.load_settings()
    repos = [r for r in (settings.get("data_repos") or []) if r.get("id") != rid]
    entry = {
        "id": rid,
        "name": display_name,
        "url": source if is_url else "",
        "path": str(repo_path),
        "branch": branch or "",
        "auto_sync": bool(is_url),
        "last_sync": None,
        "stats": inspect_repo(repo_path),
    }
    repos.append(entry)
    config.save_settings({"data_repos": repos})

    import_result = None
    if import_now:
        import_result = import_from_repo(rid)
    return {"repo": entry, "imported": import_result}


def remove_repo(repo_id: str, delete_clone: bool = False) -> bool:
    settings = config.load_settings()
    repos = settings.get("data_repos") or []
    target = next((r for r in repos if r.get("id") == repo_id), None)
    if not target:
        return False
    remaining = [r for r in repos if r.get("id") != repo_id]
    config.save_settings({"data_repos": remaining})
    if delete_clone and target.get("url"):
        p = Path(target.get("path") or "")
        if p.is_dir() and str(p).startswith(str(config.REPOS_DIR)):
            shutil.rmtree(p, ignore_errors=True)
    return True


def set_repo_auto_sync(repo_id: str, enabled: bool) -> dict:
    """Enable or disable automatic startup pull+merge for a connected data repo."""
    settings = config.load_settings()
    repos = settings.get("data_repos") or []
    target = next((r for r in repos if r.get("id") == repo_id), None)
    if not target:
        raise ValueError(f"Unknown data repo: {repo_id}")
    target["auto_sync"] = bool(enabled)
    config.save_settings({"data_repos": repos})
    return dict(target)


def sync_auto_repos() -> list[dict]:
    """Pull & merge all connected repos with auto_sync enabled (non-fatal on offline errors)."""
    settings = config.load_settings()
    if not settings.get("auto_sync_repos", True):
        return []
    results = []
    for entry in list(settings.get("data_repos") or []):
        if not entry.get("auto_sync", bool(entry.get("url"))):
            continue
        rid = entry.get("id")
        if not rid:
            continue
        try:
            summary = import_from_repo(rid, pull_first=bool(entry.get("url")), overwrite=False)
            results.append({"id": rid, "name": entry.get("name"), "ok": True, "imported": summary})
        except Exception as exc:
            logger.warning("Auto-sync skipped for data repo %s: %s", entry.get("name") or rid, exc)
            results.append({"id": rid, "name": entry.get("name"), "ok": False, "error": str(exc)})
    return results


def _merge_json_dict(src: Path, dst: Path, nested_key: Optional[str] = None, overwrite: bool = False) -> int:
    if not src.exists():
        return 0
    try:
        src_data = json.loads(src.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 0
    dst_data = {}
    if dst.exists():
        try:
            dst_data = json.loads(dst.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            dst_data = {}

    added = 0
    if nested_key:
        s_map = src_data.get(nested_key) if isinstance(src_data, dict) else {}
        if not isinstance(s_map, dict):
            return 0
        if not isinstance(dst_data, dict):
            dst_data = {}
        d_map = dst_data.setdefault(nested_key, {})
        for k, v in s_map.items():
            if overwrite or k not in d_map:
                d_map[k] = v
                added += 1
    else:
        if not isinstance(src_data, dict):
            return 0
        if not isinstance(dst_data, dict):
            dst_data = {}
        for k, v in src_data.items():
            if overwrite or k not in dst_data:
                dst_data[k] = v
                added += 1

    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(dst_data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, dst)
    return added


def _merge_embeddings(src_ids_path: Path, src_npy_path: Path, dst_ids_path: Path, dst_npy_path: Path, json_wrapper_key: Optional[str] = None) -> int:
    if not (src_ids_path.exists() and src_npy_path.exists()):
        return 0
    try:
        raw_src = json.loads(src_ids_path.read_text(encoding="utf-8"))
        src_ids = raw_src.get(json_wrapper_key) if json_wrapper_key else raw_src
        src_emb = np.load(src_npy_path).astype(np.float32)
        if not isinstance(src_ids, list) or src_emb.ndim != 2 or len(src_ids) != len(src_emb):
            return 0
    except Exception:
        return 0

    if not (dst_ids_path.exists() and dst_npy_path.exists()):
        dst_ids_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_ids_path, dst_ids_path)
        shutil.copy2(src_npy_path, dst_npy_path)
        return len(src_ids)

    try:
        raw_dst = json.loads(dst_ids_path.read_text(encoding="utf-8"))
        dst_ids = list(raw_dst.get(json_wrapper_key) if json_wrapper_key else raw_dst)
        dst_emb = np.load(dst_npy_path).astype(np.float32)
        if dst_emb.ndim != 2 or len(dst_ids) != len(dst_emb) or dst_emb.shape[1] != src_emb.shape[1]:
            shutil.copy2(src_ids_path, dst_ids_path)
            shutil.copy2(src_npy_path, dst_npy_path)
            return len(src_ids)
    except Exception:
        shutil.copy2(src_ids_path, dst_ids_path)
        shutil.copy2(src_npy_path, dst_npy_path)
        return len(src_ids)

    existing = set(dst_ids)
    add_ids = []
    add_rows = []
    for i, sid in enumerate(src_ids):
        if sid not in existing:
            existing.add(sid)
            add_ids.append(sid)
            add_rows.append(src_emb[i])
    if not add_ids:
        return 0
    merged_ids = dst_ids + add_ids
    merged_emb = np.vstack([dst_emb, np.stack(add_rows, axis=0)])
    np.save(dst_npy_path, merged_emb)
    if json_wrapper_key:
        out_doc = dict(raw_dst if isinstance(raw_dst, dict) else {})
        out_doc[json_wrapper_key] = merged_ids
        if isinstance(raw_src, dict) and "scale" in raw_src and "scale" not in out_doc:
            out_doc["scale"] = raw_src["scale"]
        dst_ids_path.write_text(json.dumps(out_doc, ensure_ascii=False), encoding="utf-8")
    else:
        dst_ids_path.write_text(json.dumps(merged_ids, ensure_ascii=False), encoding="utf-8")
    return len(add_ids)


def import_from_repo(repo_id: str, pull_first: bool = False, overwrite: bool = False) -> dict:
    """Import/merge all DJ Brain, mixes, LUFS, analysis, loops, and word timings from a connected repo."""
    settings = config.load_settings()
    repos = settings.get("data_repos") or []
    entry = next((r for r in repos if r.get("id") == repo_id), None)
    if not entry:
        raise ValueError(f"Unknown data repo: {repo_id}")
    repo_path = Path(entry["path"])
    if not repo_path.is_dir():
        raise ValueError(f"Repository path not found: {repo_path}")

    if pull_first and (repo_path / ".git").is_dir() and entry.get("url"):
        _run_git(repo_path, "pull", "--ff-only")

    config.ensure_dirs()
    root = _booth_root(repo_path)
    src_brain = root / "dj_brain"
    summary = {}

    summary["songs"] = _merge_json_dict(src_brain / "songs.json", config.BRAIN_DIR / "songs.json", overwrite=overwrite)
    summary["plans"] = _merge_json_dict(src_brain / "plans.json", config.BRAIN_DIR / "plans.json", nested_key="songs", overwrite=overwrite)
    summary["structure"] = _merge_json_dict(src_brain / "structure.json", config.BRAIN_DIR / "structure.json", nested_key="songs", overwrite=overwrite)
    summary["stations"] = _merge_json_dict(src_brain / "stations.json", config.BRAIN_DIR / "stations.json", nested_key="songs", overwrite=overwrite)
    if (src_brain / "reviews.json").exists():
        _merge_json_dict(src_brain / "reviews.json", config.BRAIN_DIR / "reviews.json", nested_key="moves", overwrite=overwrite)
        _merge_json_dict(src_brain / "reviews.json", config.BRAIN_DIR / "reviews.json", nested_key="grids", overwrite=overwrite)
    summary["emb"] = _merge_embeddings(src_brain / "ids.json", src_brain / "emb.npy", config.BRAIN_DIR / "ids.json", config.BRAIN_DIR / "emb.npy")
    summary["sound_emb"] = _merge_embeddings(src_brain / "sound.json", src_brain / "sound.npy", config.BRAIN_DIR / "sound.json", config.BRAIN_DIR / "sound.npy", json_wrapper_key="ids")

    summary["mixes"] = _merge_json_dict(root / "dj_mixes.json", config.DATA_DIR / "dj_mixes.json", overwrite=overwrite)
    summary["lufs"] = _merge_json_dict(root / "music_lufs.json", config.DATA_DIR / "music_lufs.json", overwrite=overwrite)
    summary["analysis"] = _merge_json_dict(root / "mix_analysis.json", config.DATA_DIR / "mix_analysis.json", overwrite=overwrite)

    # Stems cache metadata (words.json, melody.json, index.json — never raw audio)
    src_stems = root / "stems_cache"
    words_copied = 0
    if src_stems.is_dir():
        for name in os.listdir(src_stems):
            if name.endswith((".words.json", ".melody.json")):
                dst = config.STEMS_CACHE_DIR / name
                if overwrite or not dst.exists():
                    shutil.copy2(src_stems / name, dst)
                    words_copied += 1
        if (src_stems / "index.json").exists():
            _merge_json_dict(src_stems / "index.json", config.STEMS_CACHE_DIR / "index.json", nested_key="tracks", overwrite=False)
    summary["word_and_melody_files"] = words_copied

    # Loops metadata
    src_loops = root / "loops"
    if src_loops.is_dir():
        for name in ("index.json", "ratings.json"):
            if (src_loops / name).exists():
                dst = config.LOOPS_DIR / name
                if overwrite or not dst.exists():
                    shutil.copy2(src_loops / name, dst)

    # Reload live engine caches immediately!
    djbrain.reload()
    stations._state["mtime"] = None
    mixes._mtime = None
    lufs._state["mtime"] = None
    words._cache.clear()
    try:
        mixer.cache = mixer.AnalysisCache(str(config.DATA_DIR / "mix_analysis.json"))
    except Exception:
        pass

    entry["last_sync"] = time.time()
    entry["stats"] = inspect_repo(repo_path)
    config.save_settings({"data_repos": repos})
    logger.info("Imported data repo %s: %s", repo_id, summary)
    return summary


def export_to_repo(
    target_path: str,
    commit_message: str = "Update Hoffle AI DJ Studio data",
    push: bool = False,
    init_git: bool = False,
    remote_url: str = "",
) -> dict:
    """Export local analyzed DJ data into a hoffle-ai-dj-data compatible repo with secret & audio guardrails."""
    repo_dir = Path(target_path).expanduser().resolve()
    repo_dir.mkdir(parents=True, exist_ok=True)
    if init_git and not (repo_dir / ".git").is_dir():
        _run_git(repo_dir, "init")
        if remote_url:
            _run_git(repo_dir, "remote", "add", "origin", remote_url)

    booth = repo_dir / "booth"
    booth.mkdir(parents=True, exist_ok=True)

    written = 0
    skipped_big = []
    blocked_secrets = []

    def _copy_safe(src: Path, rel_dst: str):
        nonlocal written
        if not src.is_file():
            return
        if not _allowed_export_name(rel_dst):
            return
        size = src.stat().st_size
        if size > MAX_FILE_BYTES:
            skipped_big.append(rel_dst)
            return
        content = src.read_bytes()
        if src.suffix.lower() in (".json", ".jsonl", ".txt", ".md", ".tsv"):
            leak = scan_for_secrets(content)
            if leak:
                blocked_secrets.append({"file": rel_dst, "reason": leak})
                return
        dst = repo_dir / rel_dst
        if dst.exists() and dst.read_bytes() == content:
            return
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(content)
        written += 1

    # Export dj_brain/*
    if config.BRAIN_DIR.is_dir():
        for p in sorted(config.BRAIN_DIR.iterdir()):
            if p.is_file() and p.suffix.lower() in (".json", ".npy", ".npz"):
                _copy_safe(p, f"booth/dj_brain/{p.name}")

    # Export core booth JSONs
    for fn in ("dj_mixes.json", "dj_settings.json", "mix_analysis.json", "music_lufs.json"):
        _copy_safe(config.DATA_DIR / fn, f"booth/{fn}")

    # Export stems metadata (words, melody, index — never audio/npy stems)
    if config.STEMS_CACHE_DIR.is_dir():
        for p in sorted(config.STEMS_CACHE_DIR.iterdir()):
            if p.is_file() and p.name.endswith((".words.json", ".melody.json", "index.json")):
                _copy_safe(p, f"booth/stems_cache/{p.name}")

    # Export loops metadata
    if config.LOOPS_DIR.is_dir():
        for p in sorted(config.LOOPS_DIR.iterdir()):
            if p.is_file() and p.suffix.lower() == ".json":
                _copy_safe(p, f"booth/loops/{p.name}")

    # Write a helpful README if none exists
    readme = repo_dir / "README.md"
    if not readme.exists():
        readme.write_text(
            "# Hoffle AI DJ Data Repository\n\n"
            "Analyzed DJ brain, BPM/Camelot grids, LUFS loudness, custom transition mixes, "
            "and word-timed lyrics exported by **Hoffle AI DJ Studio**.\n\n"
            "No copyrighted audio files or API keys are stored here.\n",
            encoding="utf-8",
        )
        written += 1

    if blocked_secrets:
        raise RuntimeError(f"Export stopped: potential secrets detected in {blocked_secrets}")

    committed = False
    pushed = False
    git_status = ""
    if (repo_dir / ".git").is_dir():
        _run_git(repo_dir, "add", "-A")
        git_status = _run_git(repo_dir, "status", "--short")
        if git_status:
            # Ensure a commit succeeds even on fresh machines without global git user.name/email
            commit_args = []
            try:
                _run_git(repo_dir, "config", "user.name")
            except RuntimeError:
                commit_args += ["-c", "user.name=Hoffle AI DJ Studio"]
            try:
                _run_git(repo_dir, "config", "user.email")
            except RuntimeError:
                commit_args += ["-c", "user.email=studio@hoffle.local"]
            _run_git(repo_dir, *commit_args, "commit", "-m", commit_message)
            committed = True
        if push:
            _run_git(repo_dir, "push")
            pushed = True

    return {
        "path": str(repo_dir),
        "written": written,
        "skipped_big": skipped_big,
        "committed": committed,
        "pushed": pushed,
        "git_status": git_status,
    }
