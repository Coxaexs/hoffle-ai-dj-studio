"""A song's parts for the booth: where the verses, choruses and so on begin, and jumping to one of them on the beat.

of(deck) names the parts of the song on a deck, in order: [{label, nth, of, at, end, bars, guess}], times in seconds.

  * A song whose structure was analysed (djbrain.sections) gets its real parts. Two of the same kind in a row are one
    part, and each begins on one of the song's own bar lines.
  * Any other song gets a guess from how loud its phrases are and where somebody sings (realdj.structure), marked
    "guess": the places are right more often than the names.
  * A song without a beat gets none.

go(deck, index, when) plays a part from its first beat: "bar" leaves at the next bar line, "end" when the part that is
playing is over. The deck itself makes the jump on the exact sample (dj.Deck.read), so the count never stumbles.
"""

import bisect
import logging

import numpy as np

from . import djbrain
from . import realdj

logger = logging.getLogger("MusicBot.Parts")

SR = 48_000
MIN_BARS = 2                 # a part shorter than this belongs to its neighbour
ON_GRID = 0.09               # seconds: a bar line this close to the deck's own grid is put on it
SOON = 0.12                  # seconds: a jump needs this long to be ready, else it waits for the next bar line
SUNG = 0.08                  # share of the voice in a phrase under which nobody sings
QUIET = 0.5                  # share of the loudest phrase under which an opening counts as an intro


def bar_lines(deck):
    """Where the song's bars begin (seconds, rising). The analysed ones where they are known, put on the deck's grid where the
    two agree (a drummer who drifts keeps his own); else every fourth beat of the grid."""
    keys = (getattr(deck, "info", None) or {}).get("keys")
    known = sorted(set(djbrain.downbeats(keys)))
    if len(known) >= 8:
        out = []
        for at in known:
            grid = deck.snap(at, force=True)
            out.append(grid if abs(grid - at) <= ON_GRID else at)
        return [at for i, at in enumerate(out) if at >= 0 and (i == 0 or at - out[i - 1] > 0.2)]
    if not deck.bpm:
        return []
    bar = 4 * deck.beat_seconds
    first = deck.first_beat % bar
    return [float(first + i * bar) for i in range(int(max(0.0, deck.duration - first) // bar) + 1)]


def _nearest(lines, at):
    i = bisect.bisect_left(lines, at)
    return min(lines[max(0, i - 1):i + 1], key=lambda line: abs(line - at))


def _guess(deck):
    """[(label, start)] from the loudness of the song's 32-beat phrases, and its voice when it is split."""
    found = realdj.structure(deck)
    phrases = (found or {}).get("phrases") or []
    if len(phrases) < 3:
        return []
    big = [bool(p["big"]) for p in phrases]
    if not any(big):
        return []
    last_big = max(i for i, b in enumerate(big) if b)
    names, begun = [], False
    for i, p in enumerate(phrases):
        silent = p["vocals"] is not None and p["vocals"] < SUNG
        if big[i]:
            name = "chorus"
        elif not begun and (silent or (p["vocals"] is None and (i == 0 or p["energy"] < QUIET))):
            name = "intro"
        elif i > last_big and (silent or i == len(phrases) - 1):
            name = "outro"
        elif silent:
            name = "instrumental"
        else:
            name = "verse"
        begun = begun or name != "intro"
        names.append((name, float(p["start"])))
    return names


def _build(deck):
    lines = bar_lines(deck)
    if len(lines) < 8:
        return []
    keys = (getattr(deck, "info", None) or {}).get("keys")
    named = [(s["label"], float(s["at"])) for s in djbrain.sections(keys)]
    guess = len(named) < 3
    if guess:
        named = _guess(deck)
    over = deck.music_end() or deck.duration
    parts = []
    for label, at in sorted(named, key=lambda x: x[1]):
        at = _nearest(lines, at)
        if at >= over - 1.0:
            continue
        if parts and at <= parts[-1]["at"]:
            parts[-1]["label"] = label                    # two on one bar line: the later name holds
        elif not parts or parts[-1]["label"] != label:
            parts.append({"label": label, "at": at})
    if len(parts) < 2:
        return []
    parts[0]["at"] = min(parts[0]["at"], lines[0])

    def bars(start, end):
        return max(1, bisect.bisect_left(lines, end - 0.3) - bisect.bisect_left(lines, start - 0.05))
    kept = []
    for i, part in enumerate(parts):
        end = parts[i + 1]["at"] if i + 1 < len(parts) else over
        if kept and (bars(part["at"], end) < MIN_BARS or kept[-1]["label"] == part["label"]):
            kept[-1]["end"] = end                         # too short to stand alone, or the same kind again
        else:
            kept.append(dict(part, end=end))
    if len(kept) > 1 and bars(kept[0]["at"], kept[0]["end"]) < MIN_BARS:
        kept[1]["at"] = kept[0]["at"]
        kept.pop(0)
    count = {}
    for part in kept:
        count[part["label"]] = part["nth"] = count.get(part["label"], 0) + 1
    return [{"label": p["label"], "nth": p["nth"], "of": count[p["label"]], "at": round(p["at"], 4), "end": round(p["end"], 4),
             "bars": bars(p["at"], p["end"]), "guess": guess} for p in kept]


def of(deck):
    """The parts of the song on `deck` (see above), or []. Worked out once per song, again when its stems arrive. Never raises."""
    if not deck.loaded or not deck.bpm:
        return []
    key = (deck.wave_id, deck.stems_status, deck.bpm, deck.first_beat, deck.quantize)
    cached = getattr(deck, "_parts", None)
    if cached and cached[0] == key:
        return cached[1]
    try:
        found = _build(deck)
    except Exception:
        logger.warning("The parts of a song could not be worked out", exc_info=True)
        found = []
    deck._parts = (key, found)
    return found


def playing(deck):
    """Which part the deck is in (index), or None."""
    found = of(deck)
    now = [i for i, p in enumerate(found) if p["at"] - 0.02 <= deck.seconds]
    return now[-1] if now else None


def go(deck, index, when="bar"):
    """Play part `index` from its beginning. A deck that stands still starts there at once; a playing one leaves at the next bar
    line, or with when="end" as its present part ends. Asking for the part that is already waiting calls it off."""
    found = of(deck)
    if not 0 <= index < len(found):
        raise ValueError("This song has no such part.")
    if deck.leap and deck.leap["part"] == index:
        deck.leap = None
        return
    if deck.made:
        raise ValueError("The change to the next song has begun.")
    to = found[index]["at"]
    if not deck.playing or deck.brake or deck.reverse or deck.scratch is not None:
        deck.seek(to)
        deck.loop_on = False
        deck.brake = None
        deck.reverse = False
        deck.playing = True
        return
    soon = deck.seconds + SOON
    at = None
    if when == "end":
        now = playing(deck)
        end = found[now]["end"] if now is not None else None
        at = end if end is not None and end > soon else None
    if at is None:
        lines = bar_lines(deck)
        i = bisect.bisect_right(lines, soon)
        at = lines[i] if i < len(lines) else soon
    deck.loop_on = False
    deck.leap = {"at": int(round(at * SR)), "to": int(round(to * SR)), "part": index}


def waiting(deck):
    """The jump a deck is about to make: {part, at (seconds)}, or None."""
    return {"part": deck.leap["part"], "at": round(deck.leap["at"] / SR, 4)} if deck.leap else None
