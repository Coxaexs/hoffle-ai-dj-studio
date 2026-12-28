"""What the DJ is about to do, for the booth to show, and a person's word in it.

of(session) says where the playing song hands over to the next one, all on one clock: the seconds of the song that is playing.

  start, leaves, end   the change begins; the old song is gone; the change is over
  in_at, in_start      the new song is at `in_at` seconds when the old one is at `in_start`, and runs `rate` seconds per second of it
  move, bars           what kind of change (a style of dj.STYLES, a routine, "made_..." for one prepared as sound), how long
  asked                a person moved it; fixed: too late to move it now; can: which wishes make sense now

ask(session, what) is a wish to Real DJ. It stays the DJ: it picks the change and plays it, only the place is given.

  "end"    leave when the part that is playing ends          "stay"   leave one part later than planned (16 bars in a long one)
  "again"  the chorus once more, when this part ends         "other"  another song next
  "now"    leave from the next bar (DJSession.skip)

follow(session) runs around RealDJ.tick and holds the plan to the wish, whatever the DJ plans meanwhile. It also looks after a
jump to another part (parts.go): a change that lay before the jump, or was jumped over, moves to a place that makes sense.
"""

import bisect
import logging
import math

from . import mixer
from . import mixes
from . import parts
from . import realdj

logger = logging.getLogger("MusicBot.Ahead")

SR = 48_000
SOON_S = 1.6                 # a change this close (seconds) is as good as begun: RealDJ.tick sets it up at 1.2
SPARE = 4                    # beats between now and a change that was moved here
FAR = 256                    # beats past the end of the song: where a change waits while a jump is still to come
LONGER = 64                  # beats: a part much longer than this is not waited for by "stay"
QUICK = {"echo": 0, "cut": 0, "brake": 2, "spinback": 2}       # beats after which the old song is gone; the others: all of them


def _pair(session):
    engine = session.engine
    m = engine.master()
    if m is None or m.name not in ("A", "B") or not m.loaded:
        return None, None
    return m, engine.decks["B" if m.name == "A" else "A"]


def _is_real(session):
    return bool(session.auto and session.mode == "real" and session.real is not None)


def _plan(session, other):
    """Real DJ's plan for the song on `other`, or None."""
    real = session.real
    plan = real.plan if real is not None else None
    return plan if plan is not None and real.plan_for and real.plan_for[:2] == (other.name, other.wave_id) else None


def _lead(change):
    """Beats from the start of a change (a Plan or a Transition) until the old song is gone."""
    if change.style == "top":
        return getattr(change, "gap", None) or min(4, change.beats)
    return QUICK.get(change.style, change.beats)


def _soon(m):
    """The first beat a change can still be moved to."""
    if m.leap:
        return m.beat_at(m.leap["to"] / SR) + SPARE
    return m.beat_at(m.seconds) + max(SPARE, 2.2 * m.base_rate() / m.beat_seconds)


def _last(m):
    """The latest beat on which the old song may be gone: two bars before its music ends, so that nobody hears it run dry."""
    return math.floor(m.beat_at(m.music_end()) / 4) * 4 - 8


# --------------------------------------------------------------------------
# Wishes
# --------------------------------------------------------------------------

def _settle(session, wish, plan, m, other):
    """Under the lock: put a fresh plan where the wish says. A change with no room left becomes a shorter one."""
    from . import dj
    land, first = wish["land"], _soon(m)
    session.real.ride_from = None                    # a tempo walk that had begun goes on from where it is
    start = land - _lead(plan)
    if start < first:
        room = math.floor((land - first) / 4) * 4
        style = dj.choose_style(m, other) if room >= 8 else "echo"
        if style in QUICK or style == "top":
            style, beats, start = "echo", 8, max(land, math.ceil(first / 4) * 4)
        else:
            beats = min(dj.STYLES[style][1], room)
            start = land - beats
        cue, shape = plan.in_cue, realdj.structure(other)
        if shape and other.bpm:
            # The new song's first big part begins as the old one is gone, like RealDJ's own plans.
            beat = math.floor(max(0, shape["first_big_beat"] - (0 if style == "echo" else beats)) / 4) * 4
            at = other.time_of_beat(beat)
            cue = at if 0 <= at <= other.duration * 0.5 else cue
        moved = realdj.Plan(style, beats, start, cue, why=f"{style}: moved to where it was asked for")
        session.real.plan = plan = moved
        other.cue = other.snap(cue, force=True) if other.bpm else cue
        other.seek(other.cue)
    elif start - m.beat_at(m.seconds) < realdj.PHRASE:
        plan.ride = 0.0                              # no room to walk the tempo over: the key lock does it
    if start != plan.start_beat or plan.hooks or plan.loops:
        plan.hooks, plan.loops = [], []              # they were picked for the words and notes of the old place
    wish["start"], wish["plan"] = start, plan


def _wish(session, m, land, what):
    session.wish = {"song": (m.name, m.wave_id), "land": min(land, _last(m)), "start": None, "plan": None, "what": what}


def follow(session):
    """Before and after every RealDJ.tick, and after a jump. Holds the plan to the wish; never raises."""
    try:
        with session.engine.lock:
            _follow(session)
    except Exception:
        logger.warning("A wish for the change could not be kept", exc_info=True)
        session.wish = None


def _follow(session):
    wish = getattr(session, "wish", None)
    m, other = _pair(session)
    if not _is_real(session) or m is None or not m.bpm or session.engine.transition:
        session.wish = None
        return
    real = session.real
    if wish and wish["song"] != (m.name, m.wave_id):
        wish = session.wish = None
    plan = _plan(session, other)
    if wish is None:
        if not m.leap or plan is None:
            return
        # A jump is waiting. Is the change before it, or would the jump land past it?
        to = m.beat_at(m.leap["to"] / SR)
        if m.beat_at(m.leap["at"] / SR) < plan.start_beat and to + SPARE <= plan.start_beat:
            return
        land = round(plan.start_beat + _lead(plan))
        if land < to + 8:
            land = round(m.beat_at(parts.of(m)[m.leap["part"]]["end"]))
        _wish(session, m, land, "part")
        wish = session.wish
    real.change = None                               # a change prepared as sound fits one place only
    if plan is None:
        return
    if plan.made:
        real.plan = real.plan_for = None             # the next tick plans one that can be moved
        return
    if wish["plan"] is not plan:
        _settle(session, wish, plan, m, other)
        plan = real.plan
    # The song passes the place more than once when it jumps back: not before the jump.
    plan.start_beat = _last(m) + FAR if m.leap else wish["start"]


def make_room(session):
    """The song was held in a loop, or sent another way: a change that would begin at once, or lies behind, moves on. Under the lock."""
    m, other = _pair(session)
    if m is None or not m.bpm or not _is_real(session) or session.engine.transition:
        return
    plan = _plan(session, other)
    if plan is None or m.leap or plan.start_beat >= _soon(m):
        return
    now = round(_soon(m))
    _wish(session, m, _later(m, now) or now + 8, "loop")
    follow(session)


def after_leap(session):
    """Another jump was set while a wish stands (hands.Hands._drive): the change comes after it, in a part that has room."""
    m, wish = _pair(session)[0], getattr(session, "wish", None)
    if wish and m is not None and m.leap and wish["song"] == (m.name, m.wave_id):
        if wish["land"] < m.beat_at(m.leap["to"] / SR) + 8:
            wish["land"] = min(round(m.beat_at(parts.of(m)[m.leap["part"]]["end"])), _last(m))
        wish["plan"] = None
    follow(session)


def _landing(session, m, other):
    """The beat on which the old song will be gone, as things stand, or None."""
    wish = getattr(session, "wish", None)
    if wish and wish["song"] == (m.name, m.wave_id):
        return wish["land"]
    plan = _plan(session, other)
    return round(plan.start_beat + _lead(plan)) if plan else None


def _fixed(session, m, other):
    if session.engine.transition or m.made:
        return True
    if m.loop_on and session.hands.loop:
        return False                                 # the DJ waits while somebody holds the song in a loop
    plan = _plan(session, other)
    return bool(plan and m.bpm and (plan.start_beat - m.beat_at(m.seconds)) * m.beat_seconds / max(0.05, m.base_rate()) < SOON_S)


def _later(m, land):
    """Where a song that may stay longer leaves (beat): with the next part that ends, but no more than LONGER beats on. None: nowhere."""
    found = parts.of(m)
    if len(found) > 1 and found[-1]["label"] == "outro":
        found = found[:-1]                           # a fading outro is nothing to stay for
    end = next((beat for beat in (min(_last(m), round(m.beat_at(p["end"]))) for p in found) if beat > land + 7), None)
    return end if end is None or end <= land + 1.5 * LONGER else land + LONGER


def _chorus(m):
    """The chorus to go back to: the one that plays or played last. Before the first one: that."""
    found = [i for i, p in enumerate(parts.of(m)) if p["label"] in ("chorus", "drop")]
    if not found:
        return None
    now = parts.playing(m)
    return max((i for i in found if now is not None and i <= now), default=found[0])


def _can(session, m, other):
    if _fixed(session, m, other) or not m.playing:
        return []
    can = ["now"]
    if _is_real(session):
        found, now = parts.of(m), parts.playing(m)
        land = _landing(session, m, other)
        if now is not None and not m.leap:
            can.append("end")
        if land is not None and _later(m, land) is not None:
            can.append("stay")
        if found and _chorus(m) is not None:
            can.append("again")
        if other.loaded and not other.playing and not other.ended and not session._loading(other.name):
            can.append("other")
    return can


async def ask(session, what):
    """A person's wish (see above). Raises ValueError with a sentence for the booth."""
    if what == "now":
        with session.engine.lock:
            m, _ = _pair(session)
            if m is not None:
                m.leap = None
            session.wish = None
        await session.skip()
        return
    if what not in ("end", "stay", "again", "other"):
        raise ValueError("Unknown wish.")
    if session.paused:
        session.resume()
    with session.engine.lock:
        m, other = _pair(session)
        if m is None or not m.playing:
            raise ValueError("Nothing is playing.")
        if not _is_real(session):
            raise ValueError("Switch Real DJ on first.")
        if _fixed(session, m, other):
            raise ValueError("The change to the next song has begun.")
        if what not in _can(session, m, other):
            raise ValueError({"stay": "There is nothing left of this song to stay for.", "again": "No chorus was found in this song.",
                              "end": "This song's parts are not known.", "other": "The next song is still being loaded."}[what])
        if what == "end":
            land = round(m.beat_at(parts.of(m)[parts.playing(m)]["end"]))
            if land < _soon(m):
                lines = [m.beat_at(at) for at in parts.bar_lines(m)]
                i = bisect.bisect_left(lines, _soon(m))
                land = round(lines[i]) if i < len(lines) else math.ceil(_soon(m))
            _wish(session, m, land, what)
        elif what == "stay":
            _wish(session, m, _later(m, _landing(session, m, other)), what)
        elif what == "again":
            waiting = bool(m.leap)
            parts.go(m, _chorus(m), "end")
            if waiting and not m.leap and getattr(session, "wish", None):
                session.wish["plan"] = None          # called off: see whether the change still has room
        follow(session)
    if what == "other":
        await _other(session, m, other)


async def choose(session, name):
    """One of the queue's songs (mixes.song_id) comes next; the one that stood there goes back to the queue. Raises ValueError."""
    with session.engine.lock:
        m, other = _pair(session)
        if m is None or not m.playing:
            raise ValueError("Nothing is playing.")
        if _fixed(session, m, other) or other.playing:
            raise ValueError("The change to the next song has begun.")
        if session._loading(other.name):
            raise ValueError("The next song is still being loaded.")
    index = next((i for i, item in enumerate(session.crate.items()) if mixes.song_id(item) == name), None)
    item = await session.crate.take(index) if index is not None else None
    if item is None:
        raise ValueError("That song is no longer in the queue.")
    bumped = dict(other.info or {}) if other.loaded and not other.ended else {}
    real = session.real
    if real is not None:
        real.plan = real.plan_for = real.change = real.teased = None
        real.next_title = item.get("title")
    session.load_in_background(other.name, item)
    put_back = getattr(session.crate, "put_back", None)
    if put_back and bumped.get("keys"):
        await put_back(bumped)


async def _other(session, m, other):
    """The next song goes back to the queue and Real DJ picks another one."""
    real = session.real
    if not session.crate.items():
        await session.refill_crate()
    if not session.crate.items():
        raise ValueError("There is no other song in the queue.")
    with session.engine.lock:
        if session.engine.transition or other.playing:
            raise ValueError("The change to the next song has begun.")
        bumped = dict(other.info or {})
        real.plan = real.plan_for = real.change = real.teased = None
    await real._load_next(other, m)
    put_back = getattr(session.crate, "put_back", None)
    if put_back and bumped.get("keys"):
        await put_back(bumped)


# --------------------------------------------------------------------------
# What the booth shows
# --------------------------------------------------------------------------

def _speed(m, other, ride=0.0):
    """Seconds of the new song in one second of the old one, once they play together. ride: the tempo (%) the old one is walked to."""
    ratio = mixer.tempo_ratio(m.bpm, other.bpm) if other.sync and m.bpm and other.bpm else None
    return ratio or 1 / max(0.05, 1 + ride / 100 if ride else m.base_rate())


def of(session):
    """See the top. None while nothing plays. Call it under the engine's lock."""
    engine = session.engine
    tr = engine.transition
    if tr is not None and not tr.done and tr.started:
        m, other = tr.out, tr.inn
    else:
        m, other = _pair(session)
    if m is None or not m.loaded or not (m.playing or session.paused):
        return None
    out = {"out": m.name, "into": None, "at": round(m.seconds, 3), "started": False, "asked": False, "fixed": False, "can": [],
           "again": _chorus(m) if m.bpm else None}
    if tr is not None and not tr.done and tr.started:
        beat = m.beat_seconds if m.bpm else 0.5
        # A loop, a brake or a cut stops the old song; the change's own clock goes on.
        at = m.seconds if tr.made else (m.time_of_beat(tr.start_beat) if tr.start_beat is not None and m.bpm
                                        else m.seconds - tr.elapsed * beat) + tr.elapsed * beat
        start = tr.made["from"] / SR if tr.made else at - tr.elapsed * beat
        leaves = (tr.made["from"] + tr.made["hand"]) / SR if tr.made else start + _lead(tr) * beat
        if other.playing:
            in_start, in_at = at, other.seconds
        else:
            in_start, in_at = leaves if tr.made else start + tr.in_delay * beat, tr.made["new"] / SR if tr.made else other.cue
        rate = max(0.05, other.base_rate()) / max(0.05, m.base_rate()) if other.playing and not tr.made else 1.0 if tr.made else _speed(m, other)
        out.update(into=other.name, at=round(at, 3), started=True, fixed=True, start=round(start, 3), leaves=round(leaves, 3),
                   end=round(start + tr.beats * beat, 3), in_start=round(in_start, 3), in_at=round(in_at, 3), rate=round(rate, 5),
                   bars=max(1, round(tr.beats / 4)), move=getattr(tr, "move", None) or tr.style)
        return out
    out["can"] = _can(session, m, other)
    if not m.bpm or not other.loaded or other.playing or other.ended:
        return out
    wish = getattr(session, "wish", None)
    if tr is not None and not tr.done:
        change, first = tr, tr.start_beat
        delay = tr.in_delay
    else:
        change = _plan(session, other) if _is_real(session) else None
        first = wish["start"] if change and wish and wish["plan"] is change else change.start_beat if change else None
        delay = (change.in_delay if change.gap else change.beats if change.style == "loop_roll" else
                 2 if change.style in ("brake", "spinback") else 0) if change else 0
        if change and change.saved:
            delay = change.saved["mix"].get("in_start") or 0
    if change is None or first is None:
        return out
    made = getattr(change, "made", None)
    start = made["from"] / SR if made else m.time_of_beat(first)
    leaves = (made["from"] + made["hand"]) / SR if made else start + _lead(change) * m.beat_seconds
    out.update(into=other.name, asked=bool(wish and wish["song"] == (m.name, m.wave_id)), fixed=_fixed(session, m, other),
               start=round(start, 3), leaves=round(leaves, 3), end=round(start + change.beats * m.beat_seconds, 3),
               in_start=round(leaves if made else start + delay * m.beat_seconds, 3), in_at=round(made["new"] / SR if made else other.cue, 3),
               rate=1.0 if made else round(_speed(m, other, getattr(change, "ride", 0.0)), 5), bars=max(1, round(change.beats / 4)),
               move=getattr(change, "move", None) or change.style)
    return out
