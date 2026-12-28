"""A word of the singer as an instrument, and the songs that are suggested next."""

import asyncio

import numpy as np
import pytest
from scipy import signal

from backend.engine import ahead, hands, ideas, keylock, mixer, tune
from tests.test_hands import BAR, FIRST, at_bar, do, raw, session  # noqa: F401 -- session is a fixture

SR = 48_000


def sung(hz, seconds):
    """Something like a held vowel."""
    t = np.arange(int(seconds * SR)) / SR
    x = sum(np.sin(2 * np.pi * hz * k * t) / k for k in range(1, 9)) * 0.12
    x[:480] *= np.linspace(0, 1, 480)
    x[-480:] *= np.linspace(1, 0, 480)
    return np.stack([x, x], axis=1).astype(np.float32)


def heard(audio):
    small = signal.resample_poly(audio.mean(axis=1), 1, 4).astype(np.float32)
    notes, unclear = tune.pitches(small)
    return float(np.median(notes[unclear < tune.CLEAR]))


@pytest.fixture
def singing(session):  # noqa: F811
    """The song's voice is silent but for one held A (220 Hz) in bar 11."""
    d = at_bar(session, 12, 0.5)
    d.stems[2] = 0
    a = int((FIRST + 11 * BAR + 0.3) * SR)
    note = (sung(220, 0.6) * 32767).astype(np.int16)
    d.stems[2, a:a + len(note)] = note
    d.audio = d.stems.sum(axis=0).astype(np.int16)
    return session


def test_the_held_note_is_caught(singing):
    word = tune.catch(singing.engine.decks["A"])
    assert word["note"] == pytest.approx(57, abs=0.1) and 0.5 < len(word["audio"]) / SR < 0.75
    singing.engine.decks["A"].stems[2] = 0
    assert tune.catch(singing.engine.decks["A"]) is None


def test_the_pads_are_the_notes_of_the_key(singing):
    assert tune.scale(57.2, "8B") == [53, 55, 57, 59, 60, 62, 64, 65]            # C major: F G A B C D E F
    assert tune.scale(57.2, "8A") == tune.scale(57.2, "8B")                      # A minor has the same ones
    word = {"audio": sung(226, 0.6), "note": 57.47}                              # a little sharp: the pads are not
    for note, sound in zip((53, 57, 64), tune.tones(word, (53, 57, 64), hands.Hands.moved)):
        assert heard(sound) == pytest.approx(note, abs=0.12) and abs(len(sound) - len(word["audio"])) < 5


def test_a_pad_plays_on_a_quarter_and_the_singer_waits(singing):
    d = singing.engine.decks["A"]
    do(singing, do="tune", note=2)
    v = singing.engine.hands[0]
    assert (v.start * 4) % 1 == 0 and v.start - d.beat_at(d.seconds) <= 0.4 and v.mutes == ("vocals",)
    assert singing.hands.state()["tune"]["notes"][2] == 57
    out = raw(singing, 0.6)
    assert heard(out - (song_without_voice(d, 0.6))) == pytest.approx(57, abs=0.15)
    do(singing, do="tune", note=5)
    raw(singing, 0.4)
    assert [x.part for x in singing.engine.hands] == ["5"]                       # one voice: the note before is over
    raw(singing, 2.5)
    assert not singing.engine.hands


def song_without_voice(d, seconds):
    b = int(round(d.pos))
    x = (d.audio[b - int(seconds * SR):b].astype(np.float32) - d.stems[2, b - int(seconds * SR):b]) / 32768
    return x


def test_what_was_played_goes_round(singing):
    do(singing, do="tune", keep=True)
    raw(singing, 1.8)
    voice = singing.engine.hands[0]
    assert voice.what == "line" and voice.mutes == () and not voice.audio.any()
    do(singing, do="tune", note=3)
    raw(singing, 0.6)
    do(singing, do="tune", note=0)
    state = singing.hands.state()["tune"]
    assert len(state["line"]) == 2 and voice.audio.any() and voice.mutes == ("vocals",) and len(singing.engine.hands) == 1
    do(singing, do="tune", undo=True)
    assert [p for _, p in singing.hands.state()["tune"]["line"]] == [3]
    do(singing, do="tune", clear=True)
    assert not voice.audio.any() and voice.mutes == ()
    do(singing, do="tune", keep=False)
    raw(singing, 2.2)
    assert not singing.engine.hands


def test_a_line_is_one_voice():
    sounds = [np.ones((10_000, 2), np.float32)] * 8
    out = tune.line(sounds, {0: 1, 2: 4, 31: 2}, 1000)[:, 0]
    assert len(out) == 32_000 and out.max() <= 1.0001                            # never two at once
    assert out[1500] == 1 and out[1999] < 0.05 and out[11_900] > 0 and out[12_100] == 0 and out[31_500] == 1 and out[31_999] < 0.05


class Queue:
    channel_id = None

    def __init__(self, *items):
        self.queue = list(items)

    def items(self):
        return list(self.queue)

    async def take(self, index):
        return self.queue.pop(index)

    async def put_back(self, item):
        self.queue.insert(0, item)


def test_the_suggestions_say_why_and_one_comes_next(session, monkeypatch):  # noqa: F811
    d = at_bar(session, 12)
    d.meta["energy"] = 0.5
    metas = {"yt:far": {"bpm": 150, "camelot": "3B", "energy": 0.1}, "yt:fit": {"bpm": 121, "camelot": "8A", "energy": 0.55},
             "yt:up": {"bpm": 126, "camelot": "9A", "energy": 0.8}}
    monkeypatch.setattr(mixer.cache, "get", lambda *keys: metas.get(keys[0]) if keys else None)
    session.crate = Queue(*({"title": k, "keys": [k], "file": "/x"} for k in metas), {"title": "Song", "keys": ["yt:t"]})
    session.hands.tick()
    found = session.hands.state()["ideas"]
    assert [i["id"] for i in found] == ["yt:fit", "yt:up", "yt:far"]             # and not the song that is playing
    assert found[0]["why"] == ["tempo", "key"] and "up" in found[1]["why"] and found[2]["why"] == ["down"]
    assert "file" not in found[0] and "keys" not in found[0]
    b = session.engine.decks["B"]
    b.audio, b.meta, b.wave_id, b.info = d.audio, dict(d.meta), 5, {"title": "Old next", "keys": ["yt:old"]}
    loaded = []
    monkeypatch.setattr(session, "load_in_background", lambda deck, item, **_: loaded.append((deck, item["title"])))
    do(session, do="next", id="yt:up")
    assert loaded == [("B", "yt:up")] and [i["title"] for i in session.crate.queue] == ["Old next", "yt:far", "yt:fit", "Song"]
    with pytest.raises(ValueError):
        do(session, do="next", id="yt:up")
    monkeypatch.setattr(ahead, "_fixed", lambda *_: True)
    with pytest.raises(ValueError, match="begun"):
        do(session, do="next", id="yt:fit")


def test_ideas_need_a_beat(session):  # noqa: F811
    d = at_bar(session, 12)
    d.meta = {}
    assert ideas.of(session, d) == []


def test_nobody_plays_without_a_word(session):  # noqa: F811
    d = at_bar(session, 12)
    d.stems[2] = 0
    with pytest.raises(ValueError, match="clear note"):
        asyncio.run(hands.do(session, {"do": "tune", "note": 1}))
    assert keylock.available() is False
