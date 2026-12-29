"""A song's parts: what they are, and that a jump to one of them lands on the bar line, to the sample."""

import time

import numpy as np
import pytest

from backend.engine import dj, djbrain, keylock, parts

SR = 48_000
BEAT = 0.5                      # 120 bpm
BLOCK = 960


def make_deck(bars=64, first=0.25, keys=("yt:test",)):
    """A deck with noise on it, so that every place in the song sounds like no other."""
    deck = dj.DJEngine().decks["A"]
    seconds = first + bars * 4 * BEAT
    rng = np.random.default_rng(7)
    deck.audio = rng.integers(-9000, 9000, (int(seconds * SR), 2)).astype(np.int16)
    deck.meta = {"bpm": 120.0, "bpm_confidence": 0.9, "first_beat": first, "music_end": seconds}
    deck.info = {"title": "Test", "keys": list(keys)}
    deck.wave_id = 1
    return deck


@pytest.fixture
def analysed(monkeypatch):
    """Intro 8 bars, verse 8 + 8, chorus 8, a one-bar break, verse 15, chorus 16, times a little beside the grid."""
    line = lambda bar: 0.25 + bar * 2.0
    starts = [("intro", 0), ("verse", 8), ("verse", 16), ("chorus", 24), ("break", 32), ("verse", 33), ("chorus", 48)]
    monkeypatch.setattr(djbrain, "sections", lambda keys: [{"label": n, "at": line(b) + 0.03, "energy": None} for n, b in starts])
    monkeypatch.setattr(djbrain, "downbeats", lambda keys: [line(b) + 0.02 for b in range(64)])


def play(deck, seconds):
    return np.concatenate([deck.read(BLOCK, time.monotonic()) for _ in range(int(seconds * SR / BLOCK))])


def test_parts_are_merged_named_and_on_bar_lines(analysed):
    found = parts.of(make_deck())
    assert [(p["label"], p["nth"], p["of"], p["bars"]) for p in found] == [
        ("intro", 1, 1, 8), ("verse", 1, 2, 16), ("chorus", 1, 2, 9), ("verse", 2, 2, 15), ("chorus", 2, 2, 16)]
    assert [p["at"] for p in found] == [0.25, 16.25, 48.25, 66.25, 96.25]
    assert all(a["end"] == b["at"] for a, b in zip(found, found[1:]))
    assert not any(p["guess"] for p in found)


def test_a_drifting_drummer_keeps_his_own_bar_lines(monkeypatch):
    real = [0.4 + b * 2.03 for b in range(60)]
    monkeypatch.setattr(djbrain, "downbeats", lambda keys: real)
    lines = parts.bar_lines(make_deck())
    beside = [(a, b) for a, b in zip(lines, real) if abs(a - b) > parts.ON_GRID]
    assert len(lines) == len(real) and not beside


def test_an_unknown_song_gets_a_guess(monkeypatch):
    monkeypatch.setattr(djbrain, "sections", lambda keys: [])
    monkeypatch.setattr(djbrain, "downbeats", lambda keys: [])
    loud = [False, False, True, False, True, True, False]
    voice = [0.0, 0.5, 0.6, 0.5, 0.6, 0.6, 0.0]
    phrases = [{"big": b, "vocals": v, "energy": 0.4 + b * 0.5, "start": 0.25 + i * 16.0} for i, (b, v) in enumerate(zip(loud, voice))]
    monkeypatch.setattr(parts.realdj, "structure", lambda deck: {"phrases": phrases})
    found = parts.of(make_deck())
    assert [p["label"] for p in found] == ["intro", "verse", "chorus", "verse", "chorus", "outro"]
    assert all(p["guess"] for p in found)


def test_no_beat_no_parts():
    deck = make_deck()
    deck.meta["bpm_confidence"] = 0.0
    assert parts.of(deck) == []


@pytest.mark.parametrize("when, line", [("bar", 22.25), ("end", 48.25)])
def test_a_jump_lands_on_its_line_to_the_sample(analysed, when, line):
    deck = make_deck()
    start = 20.5 if when == "bar" else 47.0
    deck.seek(start)
    deck.playing, deck.rate_now = True, 1.0
    parts.go(deck, 4, when)
    assert parts.waiting(deck) == {"part": 4, "at": line}
    out = play(deck, 3.0)
    assert deck.leap is None
    at, song = round((line - start) * SR), deck.audio / 32768.0
    before, after = round(start * SR), round(96.25 * SR)
    np.testing.assert_allclose(out[:at - dj.LEAP_FADE], song[before:before + at - dj.LEAP_FADE], atol=1e-4)
    np.testing.assert_allclose(out[at:], song[after:after + len(out) - at], atol=1e-4)
    assert deck.seconds == pytest.approx(96.25 + 3.0 - (line - start), abs=1e-6)


@pytest.mark.skipif(not keylock.available(), reason="Rubber Band is not installed")
def test_a_jump_under_key_lock_never_restarts_the_stretcher(analysed, monkeypatch):
    primed = []
    monkeypatch.setattr(keylock.DeckStretch, "_prime", lambda self, *a, real=keylock.DeckStretch._prime: (primed.append(1), real(self, *a))[1])
    deck = make_deck()
    deck.seek(20.5)
    deck.pitch, deck.playing, deck.rate_now = 4.0, True, 1.04
    play(deck, 0.2)
    parts.go(deck, 4)
    play(deck, 3.0)
    assert primed == [1]
    assert deck.seconds == pytest.approx(96.25 + 3.2 * 1.04 - (22.25 - 20.5), abs=0.01)


def test_the_same_pad_again_a_seek_or_a_loop_calls_it_off(analysed):
    deck = make_deck()
    deck.seek(20.5)
    deck.playing, deck.rate_now = True, 1.0
    parts.go(deck, 2)
    parts.go(deck, 2)
    assert deck.leap is None
    parts.go(deck, 2)
    deck.seek(30.0)
    assert deck.leap is None
    parts.go(deck, 2)
    deck.loop_in, deck.loop_out, deck.loop_on = 30.25, 32.25, True
    play(deck, 0.1)
    assert deck.leap is None and 30.0 < deck.seconds < 30.2


def test_a_standing_deck_starts_there_at_once(analysed):
    deck = make_deck()
    parts.go(deck, 3)
    assert deck.playing and deck.leap is None and deck.seconds == pytest.approx(66.25)
    with pytest.raises(ValueError):
        parts.go(deck, 9)
