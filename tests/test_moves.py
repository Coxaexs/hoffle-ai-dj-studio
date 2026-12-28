"""Real DJ's own moves: prepared in a process of their own, for local files, and played by the deck on the very sample."""

import asyncio
import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from backend.engine import dj, djmoves, moves_process, stems

SR = dj.SR


def make_parts(seconds=64, bpm=120):
    """(audio, stems) of a plain song: drums all along but for a break, a bass, a voice in the second half of each 16 beats."""
    n, beat = SR * seconds, 60 / bpm
    t = np.arange(n, dtype=np.float32) / SR
    inside, at = t % beat, t / beat
    drums = 0.5 * np.sin(2 * np.pi * 60 * inside) * np.exp(-inside * 18) * ((at < 48) | (at >= 64))
    bass = 0.15 * np.sin(2 * np.pi * 110 * t)
    voice = 0.2 * np.sin(2 * np.pi * 440 * t) * ((at % 16) >= 8)
    music = 0.12 * np.sin(2 * np.pi * 330 * t)
    parts = (np.stack([np.stack([x, x], axis=1) for x in (drums, bass, voice, music)]) * 32767).astype(np.int16)
    return parts.astype(np.int32).sum(axis=0).astype(np.int16), parts


def test_a_local_file_goes_by_its_fingerprint():
    assert djmoves.song_id(["sha:0011223344556677", "file:/music/a.mp3"]) == "0011223344556677"
    assert djmoves.song_id(["yt:dQw4w9WgXcQ", "sha:0011223344556677"]) == "dQw4w9WgXcQ"
    assert djmoves.song_id(["file:/music/a.mp3"]) is None
    assert djmoves.song_id(["sha:../../etc"]) is None
    assert "sha:0011223344556677" in moves_process.all_keys(["yt:0011223344556677"])


def test_free_memory_is_a_sensible_number():
    assert 0 < djmoves.spare_mb() < 2 ** 24


def test_another_song_is_heard_in_every_third_at_most():
    others = {"not:guest", "not:say", "not:bed", "not:twist"}
    assert djmoves.too_soon(()) == ()
    assert others <= set(djmoves.too_soon((("bed", "abc"), (None, None))))
    assert not others <= set(djmoves.too_soon((("bed", "abc"), (None, None), (None, None))))


def test_moves_are_prepared_for_a_local_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    audio, parts = make_parts()
    song, cache = tmp_path / "song.wav", tmp_path / "stems"
    cache.mkdir()
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", str(song)],
                   input=audio.tobytes(), check=True, timeout=60)
    monkeypatch.setattr(stems, "CACHE_DIR", str(cache))
    monkeypatch.setenv("DJ_STEMS_CACHE", str(cache))
    monkeypatch.setenv("HOFFLE_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setattr(djmoves.config, "DATA_DIR", tmp_path / "data")
    monkeypatch.setattr(djmoves, "enabled", lambda: True)
    monkeypatch.setattr(djmoves, "spare_mb", lambda: 10 ** 6)
    digest = stems.track_hash(audio)
    np.save(stems.stems_path(digest), parts)
    Path(stems.source_path(digest)).write_text(str(song), encoding="utf-8")
    keys = ["sha:0011223344556677", f"file:{song}"]
    stems.remember(keys, digest, "Song")

    moves = asyncio.run(djmoves.prepare(audio, keys))
    assert moves is not None                                # it ran through; a song this plain may well get none
    for m in moves:
        assert m["name"] and m["sound"].shape[1] == 2 and 0 <= m["from"] < len(audio)


def test_a_prepared_move_belongs_to_one_recording(tmp_path: Path):
    audio, _ = make_parts(8)
    path = str(tmp_path / "moves.npz")
    sound = np.zeros((SR, 2), np.float32)
    said = {"moves": [{"move": "breath", "from": 2 * SR, "at": 2.0, "until": 3.0}], "lively": 0.5}
    np.savez(path, print=np.int64(djmoves.fingerprint(audio)), sound0=sound, moves=json.dumps(said))
    assert djmoves.read(path, audio)[0]["name"] == "a breath"
    assert djmoves.read(path, audio[::-1].copy()) is None
