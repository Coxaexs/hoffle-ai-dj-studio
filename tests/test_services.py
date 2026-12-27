"""Tests for MusicLibrary, LocalCrate, Lyrics LRC/offset, PrepPipeline, and DataRepo sync + privacy guard."""

import json
from pathlib import Path

import pytest

from backend import config
from backend.services import data_repo, library, lyrics_service
from tests.test_engine import make_beat_track


def test_library_scan_crate_and_lyrics_offset(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "data"
    monkeypatch.setattr(config, "DATA_DIR", data_dir)
    monkeypatch.setattr(config, "BRAIN_DIR", data_dir / "dj_brain")
    monkeypatch.setattr(config, "STEMS_CACHE_DIR", data_dir / "stems_cache")
    monkeypatch.setattr(config, "LOOPS_DIR", data_dir / "loops")
    monkeypatch.setattr(config, "LYRICS_DIR", data_dir / "lyrics")
    monkeypatch.setattr(config, "RECORDINGS_DIR", data_dir / "recordings")
    monkeypatch.setattr(config, "REPOS_DIR", data_dir / "repos")
    monkeypatch.setattr(config, "MODELS_DIR", data_dir / "models")
    monkeypatch.setattr(config, "SETTINGS_PATH", data_dir / "settings.json")
    monkeypatch.setattr(config, "LIBRARY_PATH", data_dir / "library.json")
    monkeypatch.setattr(library, "ARTWORK_DIR", data_dir / "artwork")
    config.reload_settings()

    music_dir = tmp_path / "music"
    music_dir.mkdir()
    make_beat_track(music_dir / "Daft Punk - Club Test [abcdefghijk].mp3", bpm=122.0, seconds=8.0)
    make_beat_track(music_dir / "Justice - Bassline.flac", bpm=124.0, seconds=8.0)
    make_beat_track(music_dir / "Floating Points - Groove.ogg", bpm=120.0, seconds=8.0)

    lib = library.MusicLibrary()
    stats = lib.scan_folders([str(music_dir)])
    assert stats["added"] == 3
    assert stats["total"] == 3

    tracks = lib.list_tracks()
    assert len(tracks) == 3
    yt_track = next(t for t in tracks if t["yt_id"] == "abcdefghijk")
    assert "yt:abcdefghijk" in yt_track["keys"]
    assert yt_track["artist"] == "Daft Punk"

    crate = library.LocalCrate(lib)
    crate.enqueue_tracks([t["id"] for t in tracks])
    assert len(crate.items()) == 3
    assert crate.reorder(0, 2) is True

    # Lyrics LRC parsing, caching & timing shift
    parsed = lyrics_service.parse_lrc("[00:01.50] First line\n[00:04.25] Second line")
    assert parsed == [[1.5, "First line"], [4.25, "Second line"]]
    doc = {
        "source": "lrclib",
        "mode": "synced",
        "word_timed": False,
        "offset": 0.0,
        "lines": [{"at": 1.5, "end": 4.25, "text": "First line", "words": []}],
    }
    lyrics_service.save_cached_lyrics(yt_track["id"], doc)
    shifted = lyrics_service.adjust_offset(yt_track, 0.5)
    assert shifted["lines"][0]["at"] == 2.0
    assert shifted["offset"] == 0.5


def test_data_repo_import_export_and_secret_guard(tmp_path: Path, monkeypatch):
    data_dir = tmp_path / "user_data"
    monkeypatch.setattr(config, "DATA_DIR", data_dir)
    monkeypatch.setattr(config, "BRAIN_DIR", data_dir / "dj_brain")
    monkeypatch.setattr(config, "STEMS_CACHE_DIR", data_dir / "stems_cache")
    monkeypatch.setattr(config, "LOOPS_DIR", data_dir / "loops")
    monkeypatch.setattr(config, "LYRICS_DIR", data_dir / "lyrics")
    monkeypatch.setattr(config, "RECORDINGS_DIR", data_dir / "recordings")
    monkeypatch.setattr(config, "REPOS_DIR", data_dir / "repos")
    monkeypatch.setattr(config, "MODELS_DIR", data_dir / "models")
    monkeypatch.setattr(config, "SETTINGS_PATH", data_dir / "settings.json")
    monkeypatch.setattr(config, "LIBRARY_PATH", data_dir / "library.json")
    config.reload_settings()

    # Build a mock hoffle-ai-dj-data style repo
    src_repo = tmp_path / "sample-ai-dj-data"
    (src_repo / "booth" / "dj_brain").mkdir(parents=True)
    (src_repo / "booth" / "stems_cache").mkdir(parents=True)
    (src_repo / "booth" / "dj_brain" / "songs.json").write_text(
        json.dumps({"abcdefghijk": {"title": "Club Test", "bpm": 122.0, "camelot": "8A", "energy": 0.72}}),
        encoding="utf-8",
    )
    (src_repo / "booth" / "dj_mixes.json").write_text(
        json.dumps({"yt:a\nyt:b": {"out": "A", "in": "B", "mix": {"beats": 16, "lanes": {}}}}),
        encoding="utf-8",
    )
    (src_repo / "booth" / "stems_cache" / "deadbeef.words.json").write_text(
        json.dumps({"mode": "aligned", "lines": [{"at": 1.0, "end": 2.0, "text": "hello", "words": []}]}),
        encoding="utf-8",
    )

    res = data_repo.connect_repo(str(src_repo), name="Sample Brain", import_now=True)
    assert res["imported"]["songs"] == 1
    assert res["imported"]["mixes"] == 1
    assert res["imported"]["word_and_melody_files"] == 1
    assert (config.BRAIN_DIR / "songs.json").exists()

    # Put a dummy mp3 inside stems_cache and verify export NEVER copies audio files
    (config.STEMS_CACHE_DIR / "should_never_export.mp3").write_bytes(b"fake audio")
    export_dir = tmp_path / "exported_repo"
    exp = data_repo.export_to_repo(str(export_dir), init_git=True, push=False)
    assert exp["written"] >= 3
    assert exp["committed"] is True
    assert not (export_dir / "booth" / "stems_cache" / "should_never_export.mp3").exists()

    # Verify auto-sync toggle & batch sync_auto_repos
    repo_id = res["repo"]["id"]
    updated = data_repo.set_repo_auto_sync(repo_id, True)
    assert updated["auto_sync"] is True
    (src_repo / "booth" / "dj_brain" / "songs.json").write_text(
        json.dumps({
            "abcdefghijk": {"title": "Club Test", "bpm": 122.0, "camelot": "8A", "energy": 0.72},
            "zzzzzzzzzzz": {"title": "New Rule Track", "bpm": 128.0, "camelot": "9A", "energy": 0.84},
        }),
        encoding="utf-8",
    )
    auto_results = data_repo.sync_auto_repos()
    assert len(auto_results) == 1
    assert auto_results[0]["ok"] is True
    assert auto_results[0]["imported"]["songs"] == 1

    # Verify secret scanner blocks accidental API keys
    fake_token = "ghp_" + "x" * 36
    (config.BRAIN_DIR / "songs.json").write_text(
        json.dumps({"leak": fake_token}), encoding="utf-8"
    )
    with pytest.raises(RuntimeError, match="secret"):
        data_repo.export_to_repo(str(tmp_path / "blocked_export"), init_git=False)


def test_windows_compatibility_helpers(monkeypatch, tmp_path: Path):
    from backend.engine import loops, stems

    monkeypatch.setattr(loops.sys, "platform", "win32")
    assert loops._low_prio_prefix(15) == []

    fake_data = tmp_path / "data"
    win_py = fake_data / "stems-env" / "Scripts" / "python.exe"
    win_py.parent.mkdir(parents=True)
    win_py.write_text("", encoding="utf-8")
    monkeypatch.setattr(stems._cfg, "DATA_DIR", fake_data)
    assert stems._default_stems_python() == str(win_py)


def test_sync_upstream_rewrite_imports_and_3way_merge(tmp_path: Path):
    import importlib.util
    import subprocess

    script_path = Path(__file__).resolve().parents[1] / "scripts" / "sync_upstream.py"
    spec = importlib.util.spec_from_file_location("sync_upstream", script_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    src = "import realdj\nimport mixer, djbrain\nfrom stems import enabled\nimport config\nimport os\n"
    rewritten = mod.rewrite_imports(src, {"realdj", "mixer", "djbrain", "stems"})
    assert "from . import realdj\n" in rewritten
    assert "from . import mixer, djbrain\n" in rewritten
    assert "from .stems import enabled\n" in rewritten
    assert "from .. import config\n" in rewritten
    assert "import os\n" in rewritten

    # End-to-end 3-way merge test with a synthetic upstream git repository
    up = tmp_path / "upstream"
    up.mkdir()
    subprocess.run(["git", "init", "-b", "main"], cwd=up, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@hoffle.online"], cwd=up, check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=up, check=True)

    (up / "realdj.py").write_text(
        "import mixer\n\nVIBES = {\n    'chill': {'flourish': 0.15},\n    'club': {'flourish': 0.50},\n}\n\n"
        "def helper():\n    return 'base'\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "add", "realdj.py"], cwd=up, check=True)
    subprocess.run(["git", "commit", "-m", "base"], cwd=up, check=True, capture_output=True)
    base_sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=up, check=True, capture_output=True, text=True).stdout.strip()

    # Upstream updates DJ rule ('club' flourish -> 0.65)
    (up / "realdj.py").write_text(
        "import mixer\n\nVIBES = {\n    'chill': {'flourish': 0.15},\n    'club': {'flourish': 0.65},\n}\n\n"
        "def helper():\n    return 'base'\n",
        encoding="utf-8",
    )
    subprocess.run(["git", "commit", "-am", "tune club flourish rule"], cwd=up, check=True, capture_output=True)

    # Studio has local adaptation in helper()
    studio_engine = tmp_path / "studio_engine"
    studio_engine.mkdir()
    (studio_engine / "realdj.py").write_text(
        "from . import mixer\n\nVIBES = {\n    'chill': {'flourish': 0.15},\n    'club': {'flourish': 0.50},\n}\n\n"
        "def helper():\n    return 'studio-windows-safe'\n",
        encoding="utf-8",
    )
    state_file = tmp_path / ".upstream-sync.json"
    state_file.write_text(
        json.dumps({
            "upstream_repo": "Coxaexs/hoffle-ai-dj",
            "upstream_branch": "main",
            "last_synced_sha": base_sha,
            "tracked_files": ["realdj.py"],
        }),
        encoding="utf-8",
    )

    mod.STATE_FILE = state_file
    mod.ENGINE_DIR = studio_engine
    old_argv = mod.sys.argv
    try:
        mod.sys.argv = ["sync_upstream.py", "--upstream-dir", str(up)]
        rc = mod.main()
    finally:
        mod.sys.argv = old_argv

    assert rc == 0
    merged = (studio_engine / "realdj.py").read_text(encoding="utf-8")
    assert "from . import mixer" in merged
    assert "'club': {'flourish': 0.65}" in merged
    assert "return 'studio-windows-safe'" in merged
