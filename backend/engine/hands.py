"""What a person does with the playing song by hand, while the DJ goes on being the DJ.

Every tool works on the song that leads, on its own beat, and lets go by itself: whoever presses once and walks away leaves the set
as it was. do(session, body) is the booth's one command for all of them ("do" in the body), of(session) what the booth shows.

  loop    the last `beats` beats from the bar line round and round, or the whole "part" that is playing
  roll    held down: `beats` beats of the song, the voice, the drums or the music again and again. The song runs on beneath, and
          is where it would have been when the finger lifts
  echo    the voice (drums, music, everything) sings two beats into an echo and is gone until a bar line after it
  add     a part of another song from the loop crate (loops.py) over this one, until it is pressed again. "other" picks another
  pad     a loop kept earlier ("save"), or a sound of one's own (keep_sound)
  grid    a beat of one's own: sixteen steps for four drums
  tune    a word of the singer on eight notes of the song's scale (tune.py)
  next    one of the suggested songs (ideas.py) comes after this one
  route   the parts of the song in an order of one's own (parts.py), one after the other

"when": "end" lets loop, roll, echo and add wait for the end of the part that is playing.

A sound laid over the song is a Voice. It counts in beats of the deck it lies on, so it follows the tempo, and keeps its own
count, so a jump in the song does not break it. It says which of the song's own parts are silent under it.
"""

import asyncio
import json
import logging
import math
import os
import random
import re
import subprocess
import threading
import time
import uuid

import numpy as np

from .. import config
from . import ahead
from . import ideas
from . import mixes
from . import parts
from . import stems
from . import tune

logger = logging.getLogger("MusicBot.Hands")

SR = 48_000
MUSIC = ("bass", "other", "guitar", "piano")
SOUNDS = {"vocals": ("vocals",), "drums": ("drums",), "music": MUSIC, "all": stems.ALL_CONTROLS}
ADDS = ("drums", "bass", "guitar", "piano", "vocals")
OWN = {"drums": ("drums",), "bass": ("bass",), "guitar": ("other", "guitar", "piano"), "piano": ("other", "guitar", "piano"),
       "vocals": ("vocals",)}
LOOPS = (1, 2, 4, 8, 16, 32)
ROLLS = (0.25, 0.5, 1, 2)
LONGEST_LOOP = 64            # beats a forgotten loop goes round; a longer one: three times
LONGEST_ROLL = 16            # beats, for a finger that never lifts (a page that was closed)
SUNG_IN = 2                  # beats that go into an echo
KEPT = 24                    # loops and sounds that can be kept
SOUND_S = 8                  # seconds of a sound of one's own
FOREVER = float("inf")
DRUMS = ("kick", "clap", "hat", "tom")
BEATS = {
    "straight": {"kick": "x...x...x...x...", "clap": "....x.......x...", "hat": "..x...x...x...x.", "tom": "................"},
    "trap": {"kick": "x.....x...x.....", "clap": "........x.......", "hat": "x.x.x.xxx.x.xxxx", "tom": "..............x."},
    "reggaeton": {"kick": "x...x...x...x...", "clap": "...x..x....x..x.", "hat": "x.x.x.x.x.x.x.x.", "tom": "................"},
    "break": {"kick": "x.x.......x..x..", "clap": "....x..x.x..x..x", "hat": "x.x.x.x.x.x.x.x.", "tom": "................"},
}


class Voice:
    """`audio` (float32, n x 2) is exactly `beats` beats long and goes round from the deck's beat `start` for `length` beats.

    swap: it takes over from the very same sound of the song, so the two change places within one block. mutes: the parts of the song
    that are silent from `after` beats into it."""

    def __init__(self, deck, audio, beats, start, length=FOREVER, mutes=(), after=0.0, swap=False, level=1.0, what="", part="", title=None):
        self.deck, self.song = deck.name, deck.wave_id
        self.audio, self.beats = np.asarray(audio, np.float32), float(beats)
        self.start, self.length, self.mutes, self.after = float(start), float(length), tuple(mutes), after
        self.swap, self.level, self.what, self.part, self.title = swap, level, what, part, title
        self.run = None              # beats since it began, None before
        self.gain = 0.0              # at the end of the last block
        self.gone = False

    def stop(self, deck, at):
        """End on the deck's beat `at`; before it began: never begin."""
        if self.run is None:
            self.gone = True
        else:
            self.length = min(self.length, self.run + max(0.0, at - deck.beat_at(deck.seconds)))

    @property
    def over(self):
        return self.gone or (self.run is not None and self.run >= self.length and self.gain == 0.0)

    def before(self, deck, step):
        """Ahead of the block the deck is about to read, `step` beats long: whether it sounds in it."""
        if self.run is None:
            now = deck.beat_at(deck.seconds)
            if (now if self.swap else now + step) <= self.start or step <= 0:
                return False
            if now > self.start + max(1.0, self.beats):
                self.gone = True                     # the song has jumped past it
                return False
            self.run = now - self.start
        return self.run < self.length

    def read(self, n, step):
        """The next block, `step` beats of it, or None."""
        if self.run is None:
            return None
        want = 1.0 if self.run < self.length and not (not self.swap and self.run + step >= self.length) else 0.0
        if want == 0.0 and self.gain == 0.0 or step <= 0:
            self.run += max(0.0, step)
            return None
        beats = self.run + np.arange(n) / n * step
        at = (beats % self.beats) / self.beats * len(self.audio)
        i = at.astype(np.int64) % len(self.audio)
        frac = (at - np.floor(at))[:, None].astype(np.float32)
        out = self.audio[i] * (1 - frac) + self.audio[(i + 1) % len(self.audio)] * frac
        since = self.gain if self.swap or self.gain else want
        out *= (since + (want - since) * np.arange(1, n + 1, dtype=np.float32) / n)[:, None]
        if beats[0] < 0:
            out[beats < 0] = 0
        self.gain = want
        self.run += step
        return out * self.level


# --------------------------------------------------------------------------
# In the engine: called for every block, under its lock
# --------------------------------------------------------------------------

def before(engine, n):
    """Ahead of the decks: which of their parts are silent in this block."""
    for deck in engine.decks.values():
        deck.held = ()
    for v in engine.hands:
        deck = engine.decks[v.deck]
        if deck.wave_id != v.song or not deck.loaded or deck.ended:
            v.gone = True
        elif deck.playing and not engine.paused and v.before(deck, _step(deck, n)) and v.run + _step(deck, n) > v.after:
            deck.held = tuple(set(deck.held) | set(v.mutes))


def _step(deck, n):
    return n / SR * max(0.0, deck.rate_now) / deck.beat_seconds


def render(engine, mix):
    """After the decks: the voices, each as loud as the deck it lies on."""
    for v in engine.hands:
        deck = engine.decks[v.deck]
        if v.gone or not deck.playing:
            continue
        sound = v.read(len(mix), _step(deck, len(mix)))
        if sound is not None:
            mix += sound * (10 ** (deck.trim / 20) * deck.fader ** 1.6 * engine.hand_volume) * engine._xf_gain(deck)
    engine.hands = [v for v in engine.hands if not v.over]


# --------------------------------------------------------------------------
# Sound
# --------------------------------------------------------------------------

def _ffmpeg(args, data=None):
    result = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", *args], input=data, capture_output=True, timeout=30,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode(errors="replace")[-200:])
    return result.stdout


def stretched(audio, tempo, semitones=0, voice=False):
    """`audio` at `tempo` times its speed, moved by `semitones`, exactly len / tempo samples. voice: a singer stays the same singer."""
    if abs(tempo - 1) < 1e-4 and not semitones:
        return audio
    data, up = np.concatenate([audio, audio[:SR // 2]]).astype("<f4").tobytes(), 2 ** (semitones / 12)

    def through(chain):
        return _ffmpeg(["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", "-af", chain,
                        "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"], data)
    try:
        raw = through(f"rubberband=tempo={tempo:.6f}:pitch={up:.6f}:pitchq=quality{':formant=preserved' if voice else ''}")
    except RuntimeError:                         # an ffmpeg without Rubber Band: its own, plainer way
        raw = through(f"asetrate={round(SR * up)},aresample={SR},atempo={tempo / up:.6f}")
    out = np.frombuffer(raw, "<f4").reshape(-1, 2)
    want = int(round(len(audio) / tempo))
    return np.pad(out[:want], ((0, max(0, want - len(out))), (0, 0)))


def of_song(deck, part, start, beats):
    """`beats` beats of the song from its beat `start`: everything, or one of SOUNDS, as loud as the booth has it now."""
    a = int(round(deck.time_of_beat(start) * SR))
    n = int(round(beats * deck.beat_seconds * SR))
    lo, hi = max(0, a), min(len(deck.audio), a + n)
    out = np.zeros((n, 2), np.float32)
    if hi <= lo:
        return out
    song = deck.audio[lo:hi].astype(np.float32)
    if deck.has_stems:
        names, gains = SOUNDS[part], deck.stem_gain
        rows = [(name, deck.stems[i]) for i, name in enumerate(stems.NAMES)]
        rows += [(name, deck.extra[i]) for i, name in enumerate(stems.EXTRA_NAMES)] if deck.extra is not None else []
        rest = gains["other"] if "other" in names else 0.0
        total = song * rest
        for name, row in rows:
            total += row[lo:hi].astype(np.float32) * ((gains[name] if name in names else 0.0) - rest)
        song = total
    out[lo - a:hi - a] = song / 32768.0
    return out


def _as_heard(deck, audio):
    """A piece of the song the way the deck plays it now: with the key lock on, at the deck's tempo and in its own key."""
    rate = deck.base_rate()
    return stretched(audio, rate) if deck.key_locked and abs(rate - 1) > 1e-3 else audio


def echoing(audio, beat, delay, length):
    """What an echo makes of `audio` (without it): repeats every `delay` beats, each softer and duller, over `length` beats."""
    from scipy import signal
    out = np.zeros((int(round(length * beat)), 2), np.float32)
    band = signal.butter(1, [220, 5200], "bandpass", fs=SR, output="sos")
    wet, loud = audio.copy(), 0.8
    for k in range(1, 40):
        at = int(round(k * delay * beat))
        if at >= len(out) or loud < 0.02:
            break
        wet = signal.sosfilt(band, wet, axis=0).astype(np.float32)
        piece = wet[:len(out) - at]
        out[at:at + len(piece)] += piece * loud
        loud *= 0.72
    end = int(beat)
    out[-end:] *= np.linspace(1, 0, end, dtype=np.float32)[:, None]
    return out


def _drum(name):
    rng = np.random.default_rng(5)
    if name == "kick":
        t = np.arange(int(0.32 * SR)) / SR
        x = np.sin(2 * np.pi * np.cumsum(48 + 130 * np.exp(-t / 0.028)) / SR) * np.exp(-t / 0.12)
    elif name == "tom":
        t = np.arange(int(0.4 * SR)) / SR
        x = 0.75 * np.sin(2 * np.pi * np.cumsum(95 + 70 * np.exp(-t / 0.05)) / SR) * np.exp(-t / 0.15)
    else:
        from scipy import signal
        t = np.arange(int((0.22 if name == "clap" else 0.07) * SR)) / SR
        noise = rng.normal(0, 1, len(t))
        if name == "clap":
            shape = sum(np.where(t >= d, np.exp(-np.maximum(0, t - d) / f), 0) for d, f in ((0, 0.005), (0.012, 0.005), (0.024, 0.06)))
            x = 0.55 * signal.sosfilt(signal.butter(2, [900, 4200], "bandpass", fs=SR, output="sos"), noise * shape)
        else:
            x = 0.22 * signal.sosfilt(signal.butter(4, 7500, "highpass", fs=SR, output="sos"), noise) * np.exp(-t / 0.018)
    x[-240:] *= np.linspace(1, 0, 240)
    return np.stack([x, x], axis=1).astype(np.float32)


_drums = {}


def grid_sound(steps, beat):
    """One bar of a beat of one's own, `beat` samples a beat; what rings past its end begins it again."""
    n = int(round(4 * beat))
    out = np.zeros((n, 2), np.float32)
    for name in DRUMS:
        if name not in _drums:
            _drums[name] = _drum(name)
        for i in range(16):
            if steps[name][i]:
                at = (int(round(i * beat / 4)) + np.arange(len(_drums[name]))) % n
                np.add.at(out, at, _drums[name])
    return np.tanh(out * 0.8) * 0.62


# --------------------------------------------------------------------------
# What is kept: loops out of a song, sounds of one's own
# --------------------------------------------------------------------------

class Shelf:
    """Loops and sounds kept in DATA/pads, each a FLAC file and a line in index.json."""

    def __init__(self, folder=None):
        self.folder = str(folder or config.DATA_DIR / "pads")
        self.lock = threading.Lock()
        try:
            with open(os.path.join(self.folder, "index.json"), encoding="utf-8") as f:
                self.items = json.load(f)
        except (OSError, ValueError):
            self.items = []

    def _write(self):
        os.makedirs(self.folder, exist_ok=True)
        path = os.path.join(self.folder, "index.json")
        with open(path + ".tmp", "w", encoding="utf-8") as f:
            json.dump(self.items, f, ensure_ascii=False)
        os.replace(path + ".tmp", path)

    def get(self, name):
        return next((i for i in self.items if i["id"] == name), None)

    def add(self, audio, **about):
        with self.lock:
            if len(self.items) >= KEPT:
                raise ValueError("No room for more pads. Delete one first.")
            item = {"id": uuid.uuid4().hex[:12], **about}
            os.makedirs(self.folder, exist_ok=True)
            _ffmpeg(["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0", "-y", self.path(item)], np.clip(audio, -1, 1).astype("<f4").tobytes())
            self.items.append(item)
            self._write()
            return item

    def path(self, item):
        return os.path.join(self.folder, item["id"] + ".flac")

    def sound(self, item):
        return np.frombuffer(_ffmpeg(["-i", self.path(item), "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"]), "<f4").reshape(-1, 2)

    def drop(self, name):
        with self.lock:
            item = self.get(name)
            if item is None:
                raise ValueError("That pad is gone.")
            self.items.remove(item)
            self._write()
        try:
            os.remove(self.path(item))
        except OSError:
            pass


def keep_sound(session, data, name):
    """A sound of one's own (any audio file, or a recording from the page), SOUND_S seconds at most, without the silence before it."""
    try:
        audio = np.frombuffer(_ffmpeg(["-i", "pipe:0", "-vn", "-t", str(SOUND_S + 2), "-f", "f32le", "-ar", str(SR), "-ac", "2", "pipe:1"], data),
                              "<f4").reshape(-1, 2)
    except (RuntimeError, subprocess.SubprocessError):
        raise ValueError("That file has no sound in it.") from None
    loud = np.flatnonzero(np.abs(audio).max(axis=1) > 0.02) if len(audio) else []
    if len(loud) < SR // 50:
        raise ValueError("That file has no sound in it.")
    audio = audio[max(0, loud[0] - SR // 200):loud[-1] + SR // 50][:SOUND_S * SR].copy()
    audio *= 0.8 / max(0.05, float(np.abs(audio).max()))
    end = min(len(audio), SR // 50)
    audio[-end:] *= np.linspace(1, 0, end, dtype=np.float32)[:, None]
    return session.hands.shelf.add(audio, kind="sound", name=_name(name), seconds=round(len(audio) / SR, 2))


def _name(text):
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s.,'!?&()-]", " ", str(text or ""))).strip()[:40] or "Ses"


# --------------------------------------------------------------------------
# The tools
# --------------------------------------------------------------------------

class Hands:
    def __init__(self, session):
        self.session = session
        self.song = None             # (deck, wave_id) all of this belongs to
        self.shelf = Shelf()
        self.ready = {}              # part: a loop of another song, rendered for this one
        self.missing = set()         # parts for which the crate has nothing that fits
        self.looking = None          # the task that fills `ready`
        self.seen = []               # loops offered lately, so that "other" brings another
        self.loop = None             # {beats, part, in, out (s), on, since, most (s)}
        self.route = []              # parts still to come, by index
        self.led = False             # the deck waits to jump to route[0]
        self.steps = {name: [c == "x" for c in BEATS["straight"][name]] for name in DRUMS}
        self.preset = "straight"
        self.alone = True            # the song's own drums are silent under the grid
        self.tuning = None
        self.tune = tune.Tune(self)
        self.ideas, self.ideas_for = [], None
        self.playing = {}            # sounds of one's own, decoded

    # ---- the song they lie on ----

    def pair(self):
        return ahead._pair(self.session)

    @staticmethod
    def moved(audio, semitones):
        return stretched(audio, 1.0, semitones, voice=True)

    def lead(self):
        """The deck that leads, or a ValueError that says why nothing can be done now. Under the engine's lock."""
        m, other = ahead._pair(self.session)
        if m is None or not m.playing or self.session.paused:
            raise ValueError("Nothing is playing.")
        if not m.bpm:
            raise ValueError("This song has no steady beat.")
        if ahead._fixed(self.session, m, other):
            raise ValueError("The change to the next song has begun.")
        return m

    def voices(self, what=None, part=None):
        return [v for v in self.session.engine.hands if (what is None or v.what == what) and (part is None or v.part == part) and not v.gone
                and (v.run is None or v.length == FOREVER or v.run < v.length)]

    def lay(self, *args, **kwargs):
        voice = Voice(*args, **kwargs)
        self.session.engine.hands.append(voice)
        return voice

    def bar(self, m, lead=0.12):
        """The beat of the next bar line that is at least `lead` seconds away."""
        soon = m.seconds + lead * m.base_rate()
        return round(m.beat_at(next((at for at in parts.bar_lines(m) if at >= soon), soon)))

    def part_end(self, m):
        """(beat at which the part that is playing ends, its index). A ValueError when the song's parts are not known."""
        now = parts.playing(m)
        if now is None:
            raise ValueError("This song's parts are not known.")
        return m.beat_at(parts.of(m)[now]["end"]), now

    # ---- loop ----

    def do_loop(self, body):
        m = self.lead()
        want = "part" if body.get("beats") == "part" else float(body.get("beats") or 4)
        if want != "part" and want not in LOOPS:
            raise ValueError("Unknown loop.")
        have, late = self.loop, body.get("when") == "end"
        if have and have["beats"] == want:
            return self.let_go()
        if have and have["on"] and want != "part" and not late:       # another length: from where it began
            have.update(beats=want, part=None, out=have["in"] + want * m.beat_seconds)
            self._most(m)
            m.loop_out = have["out"]
            if m.seconds >= m.loop_out:
                m.pos = (m.loop_in + (m.seconds - m.loop_in) % (m.loop_out - m.loop_in)) * SR
            return None
        self.let_go()
        found = parts.of(m)
        if want == "part":
            end, now = self.part_end(m)
            now += late
            if now >= len(found):
                raise ValueError("This is the song's last part.")
            start, stop, part = found[now]["at"], found[now]["end"], now
        else:
            part = None
            if late:
                stop = m.time_of_beat(self.part_end(m)[0])
                start = stop - want * m.beat_seconds
                if start < m.seconds - 0.05:
                    raise ValueError("This part is nearly over. Press it for right now.")
            else:
                lines = [at for at in parts.bar_lines(m) if at <= m.seconds + 0.03]
                start = lines[-1] if want >= 4 and lines else m.time_of_beat(math.floor(m.beat_at(m.seconds) + 0.03))
                stop = start + want * m.beat_seconds
        self.loop = {"beats": want, "part": part, "in": max(0.0, start), "out": min(stop, m.duration - 0.1), "on": False}
        self._most(m)
        self._loop_on(m)

    def _most(self, m):
        have = self.loop
        have["since"], have["most"] = self.session.engine.frames, max(LONGEST_LOOP * m.beat_seconds, 3 * (have["out"] - have["in"]))

    def _loop_on(self, m):
        """Switch a loop on once the song is (nearly) in it."""
        have = self.loop
        if not have["on"] and m.seconds > have["in"] - 1.0:
            m.leap = None
            m.loop_in, m.loop_out, m.loop_on, have["on"], have["since"] = have["in"], have["out"], True, True, self.session.engine.frames

    def let_go(self):
        """The loop ends where it ends, and the song goes on from there."""
        have, self.loop = self.loop, None
        m, _ = ahead._pair(self.session)
        if have and have["on"] and m is not None and m.loop_on and m.loop_in == have["in"]:
            m.loop_on = False
            ahead.make_room(self.session)

    # ---- roll ----

    async def do_roll(self, body):
        part, size = str(body.get("part") or "all"), float(body.get("beats") or 0.5)
        if part not in SOUNDS or size not in ROLLS:
            raise ValueError("Unknown roll.")
        engine = self.session.engine
        with engine.lock:
            if body.get("down") is False:
                for v in self.voices("roll"):
                    m = engine.decks[v.deck]
                    if v.run is None or v.run < 2 * v.size:    # the shortest tap is still heard: once again at least
                        v.length = 2 * v.size
                    else:
                        v.stop(m, math.ceil(m.beat_at(m.seconds) * 4 + 0.1) / 4)
                return
            m = self.lead()
            self._splits(m, part)
            for v in self.voices("roll"):
                v.stop(m, m.beat_at(m.seconds))
            if body.get("when") == "end":
                # No finger needed: a beat, a beat, then twice and four times as fast, up to the line.
                end = self.part_end(m)[0]
                if end - m.beat_at(m.seconds) < 4.2:
                    raise ValueError("This part is nearly over. Press it for right now.")
                song = self._heard(of_song(m, part, end - 4, 1))
                sound = np.concatenate([song[:int(round(len(song) * b))] for b in (1, 1, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25)])
                start, beats, length = end - 4, 4, 4
            else:
                lead = 0.4 if m.key_locked and abs(m.base_rate() - 1) > 1e-3 else 0.05
                start = math.ceil((m.beat_at(m.seconds) + lead * m.base_rate() / m.beat_seconds) * 4) / 4
                beats, length = size, LONGEST_ROLL
                sound = self._heard(of_song(m, part, start, size))
            voice = Voice(m, sound, beats, start, length, SOUNDS[part], swap=True, what="roll", part=part)
            voice.size = size
            engine.hands.append(voice)                # at once, so that a finger that lifts early finds it
        if m.key_locked and abs(m.base_rate() - 1) > 1e-3:
            self.tuning = asyncio.create_task(self._in_key(m, voice))     # not waited for: the finger may lift meanwhile

    async def _in_key(self, m, voice):
        audio = await asyncio.get_running_loop().run_in_executor(None, _as_heard, m, voice.audio)
        with self.session.engine.lock:
            voice.audio = audio

    def _splits(self, m, part):
        if part != "all" and not m.has_stems:
            raise ValueError("This song's voice and drums are not separated yet.")

    @staticmethod
    def _heard(sound):
        if float(np.abs(sound).max(initial=0.0)) < 0.01:
            raise ValueError("That one is silent just now.")
        return sound

    # ---- echo ----

    async def do_echo(self, body):
        part, late = str(body.get("part") or "vocals"), body.get("when") == "end"
        if part not in SOUNDS:
            raise ValueError("Unknown echo.")
        engine = self.session.engine
        with engine.lock:
            m = self.lead()
            self._splits(m, part)
            if self.voices("echo", part):
                raise ValueError("That echo is still ringing.")
            now = m.beat_at(m.seconds)
            if late:
                start = self.part_end(m)[0] - SUNG_IN
                if start < now:
                    raise ValueError("This part is nearly over. Press it for right now.")
                length = 8.0
            else:
                start = math.ceil(now + 0.5 * m.base_rate() / m.beat_seconds)
                back = next((b for b in (round(m.beat_at(at)) for at in parts.bar_lines(m)) if b >= start + 7), start + 8)
                length = float(back - start)
            sung = self._heard(of_song(m, part, start, SUNG_IN))
        beat = m.beat_seconds * SR
        wet = await asyncio.get_running_loop().run_in_executor(
            None, lambda: _as_heard(m, echoing(sung, beat, 0.5 if part == "drums" else 0.75, length)))
        with engine.lock:
            # At the end of a part the next one begins whole, with the echo over it.
            self.lay(m, wet, length, start, length, () if late else SOUNDS[part], SUNG_IN, what="echo", part=part)

    # ---- a part of another song ----

    async def do_add(self, body):
        part = str(body.get("part") or "")
        if part not in ADDS:
            raise ValueError("Unknown part.")
        engine, other = self.session.engine, bool(body.get("other"))
        with engine.lock:
            m = self.lead()
            on = self.voices("add", part)
            if on and not other:
                for v in on:
                    v.stop(m, self.bar(m))
                return
            song = self.song
        if other:
            self.ready.pop(part, None)
            self.missing.discard(part)
        spec = self.ready.get(part) or await self._look(m, part)
        if spec is None:
            raise ValueError("No loop fits this song. Try another part.")
        with engine.lock:
            if self.lead() is not m or song != self.song:
                raise ValueError("The song changed. Press it again.")
            if other and not on:
                return                                # only another one to look at
            start = round(self.part_end(m)[0]) if body.get("when") == "end" else self.bar(m)
            for v in self.voices("add", part):
                v.stop(m, start)
            self.lay(m, spec["audio"], spec["beats"], start, mutes=OWN[part], what="add", part=part, title=spec.get("title"))

    async def _look(self, m, part):
        """Another song's `part` for the song on `m`, rendered, or None. Kept in `ready` until the song changes."""
        from . import club, loops
        if part not in loops.PARTS or not loops.enabled():
            self.missing.add(part)
            return None
        song, wave = self.song, m.wave_id
        spec = await asyncio.get_running_loop().run_in_executor(
            None, lambda: club.prepare_borrow(m, part, random.Random(), exclude={i for p, i in self.seen if p == part}))
        if song != self.song or m.wave_id != wave:
            return None
        if spec is None:
            if any(p == part for p, _ in self.seen):  # all of them have been offered: from the beginning
                self.seen = [x for x in self.seen if x[0] != part]
                return await self._look(m, part)
            self.missing.add(part)
            return None
        self.seen.append((part, spec.get("digest") or next((x["digest"] for x in loops.crate() if x["id"] == spec["id"]), None)))
        self.ready[part] = spec
        return spec

    async def _look_all(self, m):
        for part in ADDS:
            if part not in self.ready and part not in self.missing and m.wave_id == self.song[1]:
                try:
                    await self._look(m, part)
                except Exception:
                    logger.warning("No %s loop could be made ready", part, exc_info=True)
                    self.missing.add(part)
                await asyncio.sleep(0.5)

    # ---- kept loops and sounds ----

    async def do_save(self, body):
        part = str(body.get("part") or "all")
        engine = self.session.engine
        with engine.lock:
            m = self.lead()
            have = self.loop
            if not have or not have["on"] or part not in SOUNDS:
                raise ValueError("Switch a loop on first.")
            self._splits(m, part)
            beats = round((have["out"] - have["in"]) / m.beat_seconds)
            if not 1 <= beats <= 64:
                raise ValueError("That loop is too long to keep.")
            audio = of_song(m, part, m.beat_at(have["in"]), beats)
            about = {"kind": "loop", "part": part, "name": _name(m.info.get("title")), "beats": beats, "bpm": round(m.bpm, 3),
                     "camelot": m.meta.get("camelot")}
        if float(np.abs(audio).max()) < 0.01:
            raise ValueError("There is nothing to hear in that loop.")
        await asyncio.get_running_loop().run_in_executor(None, lambda: self.shelf.add(audio, **about))

    async def do_pad(self, body):
        item, engine = self.shelf.get(str(body.get("id") or "")), self.session.engine
        if item is None:
            raise ValueError("That pad is gone.")
        run = asyncio.get_running_loop().run_in_executor
        if item["kind"] == "sound":
            if item["id"] not in self.playing:
                self.playing[item["id"]] = await run(None, self.shelf.sound, item)
            with engine.lock:
                engine.voices = (engine.voices + [[self.playing[item["id"]], 0]])[-6:]
            return
        with engine.lock:
            m = self.lead()
            on = self.voices("pad", item["id"])
            if on:
                for v in on:
                    v.stop(m, self.bar(m))
                return
            bpm, key = m.live_bpm(), m.meta.get("camelot")
        audio, beats = await run(None, self._fitted, item, bpm, key)
        with engine.lock:
            m = self.lead()
            self.lay(m, audio, beats, round(self.part_end(m)[0]) if body.get("when") == "end" else self.bar(m),
                     mutes=SOUNDS[item["part"]], what="pad", part=item["id"], title=item["name"])

    def _fitted(self, item, bpm, key):
        """(audio, beats) of a kept loop at `bpm` and in `key`: straight, or as half or double time, whichever is nearer."""
        from . import loops
        factor = min((0.5, 1.0, 2.0), key=lambda f: abs(math.log(bpm / (item["bpm"] * f))))
        shift = loops.key_shift(item.get("camelot"), key) if item["part"] != "drums" else None
        return stretched(self.shelf.sound(item), bpm / (item["bpm"] * factor), shift[0] if shift else 0), item["beats"] * factor

    # ---- a beat of one's own ----

    def do_grid(self, body):
        m = self.lead()
        if body.get("preset") in BEATS:
            self.preset = body["preset"]
            self.steps = {name: [c == "x" for c in BEATS[self.preset][name]] for name in DRUMS}
        if body.get("drum") in DRUMS and 0 <= int(body.get("step", -1)) < 16:
            self.steps[body["drum"]][int(body["step"])] = bool(body.get("value"))
            self.preset = None
        if "alone" in body:
            self.alone = bool(body["alone"])
        on = self.voices("grid")
        for v in on:
            v.audio, v.mutes = grid_sound(self.steps, 60 / m.live_bpm() * SR), ("drums",) if self.alone else ()
        if "on" in body and bool(body["on"]) != bool(on):
            if on:
                on[0].stop(m, self.bar(m))
            else:
                self.lay(m, grid_sound(self.steps, 60 / m.live_bpm() * SR), 4, self.bar(m), mutes=("drums",) if self.alone else (), what="grid")

    # ---- the parts in an order of one's own ----

    def do_route(self, body):
        m = self.lead()
        found = parts.of(m)
        if not found:
            raise ValueError("This song's parts are not known.")
        if "add" in body:
            index = int(body["add"])
            if not 0 <= index < len(found) or len(self.route) >= 12:
                raise ValueError("This song has no such part." if len(self.route) < 12 else "Twelve parts are enough for now.")
            self.route.append(index)
        elif "drop" in body:
            at = int(body["drop"])
            if 0 <= at < len(self.route):
                self.route.pop(at)
                if at == 0 and self.led:
                    m.leap, self.led = None, False
        elif "to" in body:                             # one of them to another place in the row
            a, b = int(body.get("from", -1)), int(body["to"])
            if 0 <= a < len(self.route) and 0 <= b < len(self.route) and a != b:
                self.route.insert(b, self.route.pop(a))
                if 0 in (a, b) and self.led:
                    m.leap, self.led = None, False
        else:
            self.route = []
            if self.led:
                m.leap, self.led = None, False
        self._drive(m)
        ahead.make_room(self.session)

    def _drive(self, m):
        """Send the deck to the next part of the route, as soon as it is in the part before."""
        if self.led and not m.leap:
            self.route = self.route[1:]                # it has jumped, or something else took hold of the song
            self.led = False
        if self.route and not m.leap and not m.loop_on and not self.loop:
            found, now = parts.of(m), parts.playing(m)
            if now is None or self.route[0] >= len(found) or found[now]["end"] < m.seconds + parts.SOON:
                return
            m.leap = {"at": int(round(found[now]["end"] * SR)), "to": int(round(found[self.route[0]]["at"] * SR)), "part": self.route[0]}
            self.led = True
            ahead.after_leap(self.session)

    # ---- a word as an instrument, and the next song ----

    async def do_tune(self, body):
        if body.get("catch"):
            await self.tune.catch()
        elif "note" in body:
            await self.tune.play(int(body["note"]))
        elif "keep" in body:
            await self.tune.keep(bool(body["keep"]))
        else:
            with self.session.engine.lock:
                self.tune.change(body)

    async def do_next(self, body):
        await ahead.choose(self.session, str(body.get("id") or ""))
        self.ideas_for = None

    def _think(self, m, other):
        """The suggestions, again when the song, the queue or the mood is another (or two minutes have passed)."""
        session = self.session
        about = (self.song, other.wave_id, other.loading, session.station, tuple(mixes.song_id(i) for i in session.crate.items()[:100]),
                 session.engine.frames // 6000)
        if about != self.ideas_for:
            self.ideas_for, self.ideas = about, []
            try:
                self.ideas = ideas.of(session, m)
            except Exception:
                logger.warning("No songs could be suggested", exc_info=True)

    # ---- all of them off, and the clock ----

    def do_stop(self, _body=None):
        self.let_go()
        with self.session.engine.lock:
            for v in self.voices():
                m = self.session.engine.decks[v.deck]
                v.stop(m, self.bar(m) if v.length == FOREVER and m.playing and m.bpm else m.beat_at(m.seconds))
            m, _ = ahead._pair(self.session)
            if m is not None and self.led:
                m.leap = None
            self.route, self.led = [], False

    def tick(self):
        """Four times a second, before the DJ's own turn."""
        session, engine = self.session, self.session.engine
        with engine.lock:
            m, other = ahead._pair(session)
            song = (m.name, m.wave_id) if m is not None and m.playing else self.song
            if song != self.song:
                self.song, self.ready, self.missing, self.loop, self.route, self.led = song, {}, set(), None, [], False
            if m is None or not m.playing or not m.bpm:
                return
            self._think(m, other)
            tr = engine.transition
            if tr is not None or ahead._fixed(session, m, other):
                # The DJ's change comes: everything laid over the song is gone before it.
                at = tr.start_beat - 0.25 if tr is not None and not tr.started and tr.start_beat is not None else None
                for v in self.voices():
                    if v.run is None:
                        v.gone = True
                    elif tr is not None:
                        d = engine.decks[v.deck]
                        v.stop(d, at if at is not None and d is m else d.beat_at(d.seconds))
                return
            have = self.loop
            if have:
                if have["on"] and (not m.loop_on or m.loop_in != have["in"]):
                    self.loop = None                   # somebody else let it go, or made another
                elif not have["on"] and m.seconds > have["out"]:
                    self.loop = None
                else:
                    self._loop_on(m)
                    if have["on"] and (engine.frames - have["since"]) * 0.02 * m.base_rate() > have["most"]:
                        self.let_go()
            self._drive(m)
            quiet = m.stems_status == "ready" or not m.use_stems
        if quiet and (self.looking is None or self.looking.done()) and any(p not in self.ready and p not in self.missing for p in ADDS):
            self.looking = asyncio.create_task(self._look_all(m))

    def after(self):
        """After the DJ's turn: no trick of its own on top of somebody's hands."""
        session = self.session
        if session.engine.hands or self.loop:
            m, _ = ahead._pair(session)
            if m is not None and m.bpm:
                m.moves_ok = (0.0, 0.0)
                at = getattr(session.real, "flourish_at", None)
                if at is not None:
                    key = (m.name, m.wave_id)
                    at[key] = max(at.get(key, -9), int(m.beat_at(m.seconds) // 32))

    def state(self):
        """What the booth shows. Under the engine's lock."""
        try:
            m, why = self.lead(), None
        except ValueError as error:
            m, why = None, str(error)
        crate = {p: {"title": s.get("title")} for p, s in self.ready.items()}
        have = self.loop
        return {
            "ok": m is not None, "why": why, "split": bool(m is not None and m.has_stems), "parts": bool(m is not None and parts.of(m)),
            "loop": {"beats": have["beats"], "part": have["part"], "on": have["on"], "in": round(have["in"], 3), "out": round(have["out"], 3)} if have else None,
            "laid": [{"what": v.what, "part": v.part, "title": v.title, "on": v.run is not None, "leaving": v.what in ("add", "pad", "grid", "line") and v.length < FOREVER}
                     for v in self.voices()],
            "add": {p: crate.get(p) for p in ADDS if p not in self.missing}, "route": list(self.route),
            "grid": {"steps": self.steps, "preset": self.preset, "alone": self.alone},
            "pads": [{k: i.get(k) for k in ("id", "kind", "part", "name", "beats", "seconds")} for i in self.shelf.items],
            "volume": self.session.engine.hand_volume, "tune": self.tune.state(m), "ideas": self.ideas,
        }


async def do(session, body):
    """A press of one of the tools. Raises ValueError with a sentence for the booth."""
    hands, what = session.hands, str(body.get("do") or "")
    if what == "drop_pad":
        hands.playing.pop(str(body.get("id") or ""), None)
        await asyncio.get_running_loop().run_in_executor(None, hands.shelf.drop, str(body.get("id") or ""))
    elif what == "volume":
        session.engine.hand_volume = max(0.0, min(1.5, float(body.get("value") or 0)))
    elif what in ("roll", "echo", "add", "save", "pad", "tune", "next"):
        await getattr(hands, "do_" + what)(body)
    elif what in ("loop", "grid", "route", "stop"):
        with session.engine.lock:
            getattr(hands, "do_" + what)(body)
    else:
        raise ValueError("Unknown tool.")
