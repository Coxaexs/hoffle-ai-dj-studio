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

    # Verify secret scanner blocks accidental API keys
    fake_token = "ghp_" + "x" * 36
    (config.BRAIN_DIR / "songs.json").write_text(
        json.dumps({"leak": fake_token}), encoding="utf-8"
    )
    with pytest.raises(RuntimeError, match="secret"):
        data_repo.export_to_repo(str(tmp_path / "blocked_export"), init_git=False)
