"""What the DJ is about to do: where the booth is told the change will be, and a person's word in it."""

import asyncio
import random

import numpy as np
import pytest

from backend.engine import ahead, dj, djbrain, realdj

SR = 48_000
BEAT = 0.5                      # 120 bpm: a bar is two seconds
LABELS = [("intro", 0), ("verse", 8), ("chorus", 24), ("verse", 40), ("chorus", 56), ("bridge", 72), ("chorus", 80), ("outro", 96)]
BARS = 104


class Crate:
    def __init__(self, *items):
        self.queue = [dict(i) for i in items]

    def items(self):
        return [dict(i) for i in self.queue]

    async def take(self, index=0):
        return self.queue.pop(index) if index < len(self.queue) else None

    async def put_back(self, item):
        self.queue.insert(0, item)


def line(bar):
    return bar * 4 * BEAT


def load(deck, title, bpm=120.0):
    deck.audio = np.zeros((int(line(BARS) * SR), 2), np.int16)
    deck.meta = {"bpm": bpm, "bpm_confidence": 0.9, "first_beat": 0.0, "music_end": line(BARS), "camelot": "8A", "energy": 0.6}
    deck.info = {"title": title, "keys": [f"yt:{title}"]}
    deck.wave_id = deck.wave_id + 1 if deck.wave_id else 1
    deck.ended = False


@pytest.fixture
def session(monkeypatch):
    """Real DJ playing 'one' on deck A, 'two' waiting on B, and its plan: a 32-beat blend that is over with the second chorus."""
    monkeypatch.setattr(djbrain, "sections", lambda keys: [{"label": n, "at": line(b), "energy": None} for n, b in LABELS])
    monkeypatch.setattr(djbrain, "downbeats", lambda keys: [line(b) for b in range(BARS)])
    monkeypatch.setattr(realdj, "plan_transition", lambda out, inn, current, styles, rng, vibe: realdj.Plan("blend", 32, 256, line(8), why="test"))
    s = dj.DJSession.__new__(dj.DJSession)
    s.engine, s.key, s.kind = dj.DJEngine(), "test", "local"
    s.auto, s.mode, s.vibe, s.paused, s.moves, s.three, s.station = True, "real", "club", False, False, False, None
    s.history, s.load_tasks, s.wish, s.notice, s.autoplay = [], {}, None, None, False
    s.crate = Crate({"title": "three", "keys": ["yt:three"]})
    s.loaded = []
    monkeypatch.setattr(s, "_loading", lambda name: None, raising=False)
    monkeypatch.setattr(s, "load_in_background", lambda name, item: s.loaded.append((name, item["title"])), raising=False)
    s.real = realdj.RealDJ(s, rng=random.Random(1))
    s.real._flourish = lambda *a: None
    a, b = s.engine.decks["A"], s.engine.decks["B"]
    load(a, "one")
    load(b, "two")
    a.playing, s.engine.master_name = True, "A"
    return s


def tick(session):
    ahead.follow(session)
    asyncio.run(session.real.tick())
    ahead.follow(session)


def ask(session, what):
    asyncio.run(ahead.ask(session, what))


def go_to(session, bar, beats=0.0):
    session.engine.decks["A"].seek(line(bar) + beats * BEAT)


def test_the_booth_is_told_where_the_change_will_be(session):
    go_to(session, 60)
    assert ahead.of(session)["into"] is None                     # nothing planned yet
    tick(session)
    s = ahead.of(session)
    assert (s["out"], s["into"], s["move"], s["bars"]) == ("A", "B", "blend", 8)
    assert (s["start"], s["leaves"], s["end"]) == (line(64), line(72), line(72))
    assert (s["in_start"], s["in_at"], s["rate"]) == (line(64), line(8), 1.0)
    assert not s["asked"] and not s["fixed"] and set(s["can"]) == {"now", "end", "stay", "again", "other"}


def test_a_song_at_another_tempo_is_drawn_at_the_speed_it_will_play(session):
    session.engine.decks["B"].meta["bpm"] = 114.0
    go_to(session, 60)
    tick(session)
    assert ahead.of(session)["rate"] == pytest.approx(120 / 114, abs=1e-4)


def test_stay_moves_it_a_part_further_each_time(session):
    go_to(session, 60)
    tick(session)
    ask(session, "stay")
    s = ahead.of(session)
    assert (s["leaves"], s["start"], s["asked"]) == (line(80), line(72), True)
    tick(session)
    ask(session, "stay")
    assert ahead.of(session)["leaves"] == line(96)
    assert "stay" not in ahead.of(session)["can"]                # only the outro is left
    with pytest.raises(ValueError):
        ask(session, "stay")


def test_leaving_with_this_part_shortens_the_change_to_what_is_left(session):
    go_to(session, 36)                                           # four bars before the first chorus is over
    tick(session)
    ask(session, "end")
    s = ahead.of(session)
    assert s["leaves"] == line(40) and line(36) < s["start"] < line(40) and s["bars"] <= 3
    go_to(session, 38, 2)                                        # and with no room at all it is an echo on the line
    session.wish = session.real.plan = None
    tick(session)
    ask(session, "end")
    s = ahead.of(session)
    assert (s["move"], s["start"]) == ("echo", line(40))


def test_the_chorus_once_more_and_the_change_waits_for_it(session):
    go_to(session, 60)                                           # in the second chorus; the change would begin at bar 64
    tick(session)
    ask(session, "again")
    deck = session.engine.decks["A"]
    assert deck.leap["part"] == 4 and deck.leap["at"] == line(72) * SR
    assert session.real.plan.start_beat > deck.beat_at(line(BARS))           # not before the jump, whatever happens
    assert ahead.of(session)["leaves"] == line(72)
    go_to(session, 65)
    session.engine.decks["A"].leap = None                        # it has jumped, and stands in the chorus' second half again
    go_to(session, 60)
    tick(session)
    assert session.real.plan.start_beat == 256 and session.engine.transition is None


def test_a_jump_past_the_place_moves_the_change_to_the_end_of_that_part(session):
    go_to(session, 30)
    tick(session)
    asyncio.run(session.handle({"op": "part", "deck": "A", "index": 6, "when": "bar"}))
    assert ahead.of(session)["leaves"] == line(96)
    session.engine.decks["A"].leap = None
    go_to(session, 80)
    tick(session)
    assert session.engine.transition is None and session.real.plan.start_beat == 4 * 96 - 32


def test_a_jump_that_changes_nothing_leaves_the_plan_alone(session):
    go_to(session, 30)
    tick(session)
    plan = session.real.plan
    asyncio.run(session.handle({"op": "part", "deck": "A", "index": 1, "when": "bar"}))
    assert session.wish is None and session.real.plan is plan and plan.start_beat == 256


def test_a_prepared_change_gives_way_to_a_wish(session):
    go_to(session, 60)
    tick(session)
    made = {"from": int(line(66) * SR), "hand": SR, "new": int(line(10) * SR), "sound": np.zeros((2 * SR, 2), np.int16), "kind": "word", "name": "x"}
    own = realdj.Plan(dj.CUSTOM, 4, 264, line(10))
    own.made, own.move = made, "made_word"
    session.real.plan = own
    s = ahead.of(session)
    assert (s["move"], s["start"], s["leaves"], s["in_at"]) == ("made_word", line(66), line(66) + 1, line(10))
    ask(session, "stay")
    tick(session)
    tick(session)
    assert session.real.plan.made is None and ahead.of(session)["leaves"] == line(72)


def test_another_song_next(session):
    go_to(session, 40)
    tick(session)
    ask(session, "other")
    assert session.loaded == [("B", "three")] and session.real.plan is None
    assert [i["title"] for i in session.crate.items()] == ["two"]
    with pytest.raises(ValueError):
        session.crate.queue.clear()
        ask(session, "other")


def test_nothing_can_be_moved_once_it_has_begun(session):
    go_to(session, 63, 2)
    tick(session)
    assert session.engine.transition is not None
    s = ahead.of(session)
    assert s["fixed"] and s["can"] == []
    for what in ("stay", "end", "again", "other"):
        with pytest.raises(ValueError):
            ask(session, what)


def test_a_running_change_is_told_from_where_both_songs_really_are(session):
    go_to(session, 63, 2)
    tick(session)
    engine = session.engine
    engine._start_transition(engine.transition)
    engine.transition.elapsed = 8.0
    engine.decks["A"].seek(line(66))
    engine.decks["B"].seek(line(10))
    s = ahead.of(session)
    assert s["started"] and s["at"] == line(66) and (s["in_start"], s["in_at"]) == (line(66), line(10)) and s["end"] == line(72)


def test_a_wish_is_forgotten_with_its_song(session):
    go_to(session, 60)
    tick(session)
    ask(session, "stay")
    load(session.engine.decks["A"], "four")
    session.engine.decks["A"].playing = True
    ahead.follow(session)
    assert session.wish is None


def test_a_very_long_part_is_not_waited_for(session, monkeypatch):
    monkeypatch.setattr(djbrain, "sections", lambda keys: [{"label": n, "at": line(b), "energy": None} for n, b in (("intro", 0), ("verse", 8), ("chorus", 60))])
    go_to(session, 50)
    tick(session)
    ask(session, "stay")
    assert ahead.of(session)["leaves"] == line(72 + 16)
