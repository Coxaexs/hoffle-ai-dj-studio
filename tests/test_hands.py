"""The hands-on tools: on the beat, in place of the song without a gap, and gone again by themselves."""

import asyncio
import subprocess

import numpy as np
import pytest

from backend.engine import ahead, dj, djbrain, hands, keylock, parts, stems

SR = 48_000
FIRST, BAR = 0.25, 2.0          # seconds: 120 bpm


class Crate:
    channel_id = None

    def items(self):
        return []


@pytest.fixture
def session(monkeypatch, tmp_path):
    """A set with a song on deck A: noise for the voice, the drums and the rest, intro 8 bars, verse 16, chorus 16, verse 24."""
    monkeypatch.setattr(djbrain, "sections", lambda keys: [
        {"label": n, "at": FIRST + b * BAR, "energy": None} for n, b in (("intro", 0), ("verse", 8), ("chorus", 24), ("verse", 40))])
    monkeypatch.setattr(djbrain, "downbeats", lambda keys: [FIRST + b * BAR for b in range(64)])
    monkeypatch.setattr(keylock, "available", lambda: False)
    monkeypatch.setattr(hands.config, "DATA_DIR", tmp_path)
    s = dj.DJSession("t", "local", Crate())
    s.hands.missing = set(hands.ADDS)
    deck = s.engine.decks["A"]
    n = int((FIRST + 64 * BAR) * SR)
    rng = np.random.default_rng(3)
    deck.stems = rng.integers(-3000, 3000, (3, n, 2)).astype(np.int16)
    deck.audio = (deck.stems.sum(axis=0) + rng.integers(-3000, 3000, (n, 2))).astype(np.int16)
    deck.stems_status, deck.wave_id = "ready", 1
    deck.meta = {"bpm": 120.0, "bpm_confidence": 0.9, "first_beat": FIRST, "music_end": n / SR, "camelot": "8A"}
    deck.info = {"title": "Song", "keys": ["yt:t"]}
    s.engine.master_name = "A"
    s.engine.xfader = -1.0
    deck.playing, deck.rate_now = True, 1.0
    s.hands.song = ("A", 1)
    return s


def raw(session, seconds, tick=True):
    """What the decks and the hands make together, before the limiter: rendered block by block."""
    e, out = session.engine, []
    for i in range(int(round(seconds * 50))):
        if tick and i % 12 == 0:
            session.hands.tick()
        with e.lock:
            e.frames += 1
            hands.before(e, dj.BLOCK)
            mix = np.zeros((dj.BLOCK, 2), np.float32)
            for d in e.decks.values():
                x = d.read(dj.BLOCK, 0.0)
                if x is not None:
                    mix += x
            hands.render(e, mix)
            out.append(mix)
    return np.concatenate(out)


def do(session, **body):
    asyncio.run(hands.do(session, body))


def at_bar(session, bar, beat=0.0):
    d = session.engine.decks["A"]
    d.seek(FIRST + bar * BAR + beat * 0.5)
    return d


def song(d, a, b, *without):
    i, j = int(round(a * SR)), int(round(b * SR))
    x = d.audio[i:j].astype(np.float32)
    for name in without:
        x = x - d.stems[stems.NAMES.index(name), i:j]
    return x / 32768


def test_a_loop_begins_on_its_bar_and_goes_on_after_it(session):
    d = at_bar(session, 10, 1.3)
    do(session, do="loop", beats=4)
    assert (d.loop_in, d.loop_out) == (pytest.approx(FIRST + 10 * BAR), pytest.approx(FIRST + 11 * BAR))
    raw(session, 5)
    assert d.loop_in <= d.seconds < d.loop_out
    do(session, do="loop", beats=4)
    raw(session, 3)
    assert not d.loop_on and d.seconds > FIRST + 11 * BAR and session.hands.loop is None


def test_a_forgotten_loop_lets_go(session):
    d = at_bar(session, 10)
    do(session, do="loop", beats=2)
    raw(session, 31)
    assert d.loop_on
    raw(session, 3)
    assert not d.loop_on and session.hands.loop is None


def test_the_part_and_the_end_of_the_part(session):
    d = at_bar(session, 30)
    do(session, do="loop", beats="part")
    assert (d.loop_in, d.loop_out) == (pytest.approx(FIRST + 24 * BAR), pytest.approx(FIRST + 40 * BAR))
    do(session, do="loop", beats="part")
    do(session, do="loop", beats=4, when="end")
    assert not d.loop_on and session.hands.loop["on"] is False
    d.seek(FIRST + 38.9 * BAR)
    raw(session, 4)
    assert d.loop_on and d.loop_in == pytest.approx(FIRST + 39 * BAR) and d.loop_in <= d.seconds < d.loop_out


@pytest.mark.parametrize("part", ["vocals", "all"])
def test_a_roll_repeats_without_a_gap_and_the_song_runs_on(session, part):
    d = at_bar(session, 12)
    t0 = d.seconds
    do(session, do="roll", part=part, beats=0.5, down=True)
    out = raw(session, 2)
    v = session.engine.hands[0]
    a = FIRST + v.start * 0.5 - t0                       # where it began in what we heard
    piece = song(d, t0 + a, t0 + a + 0.25)
    if part == "vocals":
        i = int(round((t0 + a) * SR))
        piece = d.stems[2, i:i + SR // 4].astype(np.float32) / 32768
        rest = song(d, t0 + a + 0.5, t0 + a + 0.75, "vocals")
    else:
        rest = 0
    k = int(round((a + 0.5) * SR))
    assert np.allclose(out[k:k + SR // 4][50:-50], (piece + rest)[50:-50], atol=2e-3)       # the third round, on the sample
    assert np.allclose(out[: int(a * SR)], song(d, t0, t0 + a)[: int(a * SR)], atol=1e-3)
    head = int(a * SR)
    assert np.allclose(out[head:head + 960], song(d, t0, t0 + 2)[head:head + 960], atol=2e-3)   # nothing is heard of the changeover
    do(session, do="roll", down=False)
    raw(session, 0.5)
    here = d.seconds
    assert here == pytest.approx(t0 + 2.5) and not session.engine.hands
    assert np.allclose(raw(session, 0.4), song(d, here, here + 0.4), atol=1e-3)


def test_a_quick_tap_is_heard_and_a_lost_finger_is_forgotten(session):
    at_bar(session, 12)
    do(session, do="roll", part="drums", beats=0.5, down=True)
    do(session, do="roll", down=False)
    raw(session, 0.3)
    assert session.engine.hands and session.engine.hands[0].run is not None
    raw(session, 1)
    assert not session.engine.hands
    do(session, do="roll", part="drums", beats=0.5, down=True)
    raw(session, 8.5)
    assert not session.engine.hands


def test_the_voice_leaves_in_an_echo_and_comes_back_on_a_bar(session):
    d = at_bar(session, 12, 0.5)
    t0 = d.seconds
    do(session, do="echo", part="vocals")
    v = session.engine.hands[0]
    assert (v.start + v.length) % 4 == 0 and 7 <= v.length <= 11
    out = raw(session, 8)
    gone = FIRST + (v.start + 2) * 0.5 - t0 + 0.05
    a, b = int(gone * SR), int((gone + 0.4) * SR)
    left = out[a:b] - song(d, t0 + gone, t0 + gone + 0.4, "vocals")[: b - a]
    voice = d.stems[2, int((t0 + gone) * SR):int((t0 + gone) * SR) + b - a] / 32768
    assert 0.002 < np.sqrt((left ** 2).mean())                                             # the echo is there,
    assert abs(np.corrcoef(left[:, 0], voice[:, 0])[0, 1]) < 0.1                            # the voice itself is not
    back = FIRST + (v.start + v.length) * 0.5 - t0 + 0.05
    a = int(back * SR)
    assert np.allclose(out[a:], song(d, t0 + back, t0 + 8)[: len(out) - a], atol=1e-3)


def test_a_silent_voice_is_told(session):
    d = at_bar(session, 12, 0.5)
    d.stems[2] = 0
    for body in ({"do": "echo", "part": "vocals"}, {"do": "roll", "part": "vocals", "beats": 0.5, "down": True}):
        with pytest.raises(ValueError, match="silent"):
            do(session, **body)
    assert not session.engine.hands


def test_a_loop_of_another_song_starts_on_a_bar_and_leaves_on_one(session, monkeypatch):
    d = at_bar(session, 12, 0.5)
    sound = np.full((4 * SR, 2), 0.1, np.float32)
    session.hands.ready["drums"] = {"audio": sound, "beats": 8, "title": "Other", "id": "x"}
    t0 = d.seconds
    do(session, do="add", part="drums")
    out = raw(session, 3)
    a = int(round((FIRST + 13 * BAR - t0) * SR))
    assert np.allclose(out[:a - 960], song(d, t0, t0 + 3)[:a - 960], atol=1e-3)
    assert np.allclose(out[a + 960:], song(d, t0, t0 + 3, "drums")[a + 960:] + 0.1, atol=1e-3)
    do(session, do="add", part="drums")
    raw(session, 2.2)
    assert not session.engine.hands and d.held == ()


def test_everything_laid_over_is_gone_before_the_djs_change(session, monkeypatch):
    d = at_bar(session, 12)
    session.hands.ready["drums"] = {"audio": np.zeros((4 * SR, 2), np.float32), "beats": 8, "title": "Other", "id": "x"}
    do(session, do="add", part="drums")
    raw(session, 3)
    b = session.engine.decks["B"]
    b.audio, b.meta, b.wave_id = d.audio, dict(d.meta), 5
    tr = session.engine.transition = dj.Transition(d, b, "blend", 32, 56)
    raw(session, FIRST + 56 * 0.5 - d.seconds - 0.05)
    assert not session.engine.hands and not tr.started
    with pytest.raises(ValueError):
        do(session, do="echo", part="vocals")


def test_the_parts_play_in_the_order_asked_for(session):
    d = at_bar(session, 6)
    for index in (2, 1, 1):
        do(session, do="route", add=index)
    assert d.leap["part"] == 2
    seen = []
    for _ in range(int(110 / 0.24)):
        raw(session, 0.24)
        now = parts.playing(d)
        if not seen or seen[-1][0] != now or d.seconds < seen[-1][1]:
            seen.append((now, 0))
        seen[-1] = (now, d.seconds)
    assert [i for i, _ in seen][:5] == [0, 2, 1, 1, 2] and session.hands.route == []


def test_a_loop_is_kept_and_comes_back_in_time(session):
    at_bar(session, 12, 0.5)
    with pytest.raises(ValueError):
        do(session, do="save", part="drums")
    do(session, do="loop", beats=4)
    raw(session, 0.1)
    do(session, do="save", part="drums")
    pad = session.hands.state()["pads"][0]
    assert (pad["kind"], pad["part"], pad["beats"], pad["name"]) == ("loop", "drums", 4, "Song")
    assert hands.Shelf().items[0]["id"] == pad["id"]
    sound, beats = session.hands._fitted(hands.Shelf().items[0], 60.0, "8A")
    assert beats == 2 and abs(len(sound) - 2 * SR) < 5          # half time: the nearer one
    do(session, do="stop")
    do(session, do="pad", id=pad["id"])
    raw(session, 2.5)
    assert session.engine.hands[0].run is not None
    do(session, do="drop_pad", id=pad["id"])
    assert not session.hands.shelf.items and not list(hands.config.DATA_DIR.glob("pads/*.flac"))


def test_a_sound_of_ones_own(session):
    wav = subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=440:d=1", "-af", "adelay=700|700", "-f", "wav", "pipe:1"],
                         capture_output=True, check=True).stdout
    item = hands.keep_sound(session, wav, "../<b>Ha</b>")
    assert item["seconds"] < 1.1 and "/" not in item["name"] and "<" not in item["name"]
    do(session, do="pad", id=item["id"])
    assert len(session.engine.voices) == 1
    with pytest.raises(ValueError):
        hands.keep_sound(session, b"not a sound", "x")


def test_a_beat_of_ones_own(session):
    at_bar(session, 12, 0.5)
    do(session, do="grid", on=True, preset="trap")
    raw(session, 2.5)
    v = session.engine.hands[0]
    was = v.audio
    do(session, do="grid", drum="tom", step=3, value=True)
    assert v.audio is not was and len(v.audio) == len(was) and session.hands.preset is None
    do(session, do="grid", on=False)
    raw(session, 2.2)
    assert not session.engine.hands


def test_a_change_the_loop_ran_over_moves_on(session, monkeypatch):
    d = at_bar(session, 12)
    session.auto, session.mode = True, "real"
    from backend.engine import realdj
    session.real = realdj.RealDJ(session, vibe="club")
    b = session.engine.decks["B"]
    b.audio, b.meta, b.wave_id = d.audio, dict(d.meta), 5
    session.real.plan, session.real.plan_for = realdj.Plan("blend", 16, 52, 0.0), ("B", 5, None)
    do(session, do="loop", beats=8)
    raw(session, 6)
    do(session, do="loop", beats=8)
    assert session.real.plan.start_beat >= ahead._soon(d) - 1
