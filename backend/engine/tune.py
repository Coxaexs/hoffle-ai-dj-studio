"""A word of the singer as an instrument: caught out of the song, moved to eight notes of the song's own scale, played from pads.

catch(deck) finds the clearest held note somebody sang in the last bars. scale(note, camelot) are the eight notes around it that belong
to the song's key, so no pad is wrong. tones(...) are the sounds. Tune (one per hands.Hands) plays them, on the next quarter of a
beat, and can keep what was played going round as a line of two bars.
"""

import asyncio
import logging
import math

import numpy as np

from . import loops
from . import stems
from . import words

logger = logging.getLogger("MusicBot.Tune")

SR = 48_000
RATE = 12_000                # for hearing the pitch
HOP = 120                    # samples at RATE: 10 ms
WINDOW = 720                 # 60 ms
LOW, HIGH = 75.0, 900.0      # Hz a singer is looked for in
CLEAR = 0.2                  # how far from a perfect repeat a frame may be and still have a note (YIN)
BACK = 16                    # beats the song is searched back for a note
SHORTEST, LONGEST = 0.16, 1.3    # seconds of a caught note
NOTES = 8
STEPS = 32                   # quarters of a beat in the line that goes round: two bars
MAJOR = (0, 2, 4, 5, 7, 9, 11)
REST = 2                     # beats the singer stays silent after a note, waiting for the next


def pitches(x):
    """(notes, unclear): for every 10 ms of mono `x` (RATE), the note as a MIDI number (0: none) and how unclear it is (0..1)."""
    count = max(0, (len(x) - 2 * WINDOW) // HOP + 1)
    notes, unclear = np.zeros(count), np.ones(count)
    shortest, longest = int(RATE / HIGH), min(WINDOW - 2, int(RATE / LOW))
    for k in range(count):
        frame = x[k * HOP:k * HOP + 2 * WINDOW].astype(np.float64)
        head = frame[:WINDOW]
        if np.abs(head).max() < 0.004:
            continue
        spectrum = np.fft.rfft(frame, 4 * WINDOW)
        same = np.fft.irfft(spectrum * np.conj(np.fft.rfft(head, 4 * WINDOW)))[:longest + 2]
        power = np.concatenate([[0.0], np.cumsum(frame ** 2)])
        apart = power[WINDOW] + (power[WINDOW:WINDOW + longest + 2] - power[:longest + 2]) - 2 * same
        apart = np.maximum(apart, 0)
        steady = np.ones(longest + 2)
        steady[1:] = apart[1:] * np.arange(1, longest + 2) / np.maximum(np.cumsum(apart[1:]), 1e-12)
        good = np.flatnonzero(steady[shortest:longest] < CLEAR)
        t = shortest + int(good[0]) if len(good) else shortest + int(np.argmin(steady[shortest:longest]))
        while t + 1 < longest and steady[t + 1] < steady[t]:
            t += 1
        a, b, c = steady[t - 1], steady[t], steady[t + 1]
        fine = t + (max(-1.0, min(1.0, 0.5 * (a - c) / (a - 2 * b + c))) if a - 2 * b + c > 1e-9 else 0.0)
        notes[k], unclear[k] = 69 + 12 * math.log2(RATE / fine / 440), b
    return notes, unclear


def held(notes, unclear, loud):
    """The best held note: (first frame, last frame, MIDI note), or None. A note is held while it stays within 0.7 of a semitone."""
    top = float(np.percentile(loud, 95)) if len(loud) else 0.0
    if top < 0.004:
        return None
    sung = (unclear < CLEAR) & (loud > 0.2 * top)
    best, i = None, 0
    while i < len(notes):
        if not sung[i]:
            i += 1
            continue
        j, miss, line = i, 0, [notes[i]]
        for k in range(i + 1, min(len(notes), i + int(LONGEST * 100))):
            if sung[k] and abs(notes[k] - np.median(line)) < 0.7:
                line.append(notes[k])
                j, miss = k, 0
            else:
                miss += 1
                if miss > 3:
                    break
        length = (j - i) / 100
        if length >= SHORTEST:
            worth = min(length, 0.7) * float(loud[i:j + 1].mean()) / top * (1 - float(np.median(unclear[i:j + 1]))) * (1 + 0.1 * i / len(notes))
            if best is None or worth > best[0]:
                best = (worth, i, j, float(np.median(line)))
        i = max(j, i) + 1
    return best[1:] if best else None


def catch(deck):
    """{"audio": stereo float32, "note": MIDI, "word": what is sung there or None}, or None when nobody held a note lately."""
    if not deck.has_stems or not deck.bpm:
        return None
    end = int(deck.pos)
    start = max(0, end - int(BACK * deck.beat_seconds * SR))
    voice = deck.stems[stems.NAMES.index("vocals"), start:end].astype(np.float32) / 32768
    if len(voice) < SR // 2:
        return None
    from scipy import signal
    small = signal.resample_poly(voice.mean(axis=1), 1, SR // RATE).astype(np.float32)
    notes, unclear = pitches(small)
    loud = np.array([float(np.sqrt(np.mean(small[k * HOP:k * HOP + WINDOW] ** 2))) for k in range(len(notes))])
    found = held(notes, unclear, loud)
    if not found:
        return None
    i, j, note = found
    first = i                                        # the consonant before it belongs to it
    while first > max(0, i - 8) and loud[first - 1] > 0.15 * loud[i]:
        first -= 1
    a, b = first * SR // 100, min(len(voice), (j + 6) * SR // 100)
    audio = voice[a:b].copy()
    into, out = SR // 250, min(len(audio) // 3, SR // 16)
    audio[:into] *= np.linspace(0, 1, into, dtype=np.float32)[:, None]
    audio[-out:] *= np.linspace(1, 0, out, dtype=np.float32)[:, None]
    audio *= 0.35 / max(0.02, float(np.abs(audio).max()))
    return {"audio": audio, "note": note, "word": _word(deck, (start + a) / SR, (start + b) / SR)}


def _word(deck, a, b):
    """The word that is sung between a and b seconds, when the song's words are timed."""
    try:
        digest = stems.lookup((deck.info or {}).get("keys") or [])
        best = None
        for line in (words.load(digest) or {}).get("lines") or [] if digest else []:
            for w in line.get("words") or []:
                over = min(b, w[1]) - max(a, w[0])
                if over > 0.05 and (best is None or over > best[0]):
                    best = (over, str(w[2]).strip(" ,.!?\"“”()"))
        return best[1][:24] if best else None
    except Exception:
        logger.debug("No word for a caught note", exc_info=True)
        return None


def scale(note, camelot):
    """The eight notes (MIDI) of the key's scale around `note`, from about a third below it. Without a key: around the note itself."""
    root = loops._major_pc(camelot)
    root = round(note) % 12 if root is None else root
    n = round(note) - 4
    out = []
    while len(out) < NOTES:
        if (n - root) % 12 in MAJOR:
            out.append(n)
        n += 1
    return out


def tones(word, notes, shift):
    """The caught word on each of the notes. shift(audio, semitones) moves a sound without changing its length."""
    return [shift(word["audio"], n - word["note"]) for n in notes]


def line(sounds, played, step):
    """Two bars with the notes that were played, {step: pad}: one voice, so each note ends where the next begins. step: samples."""
    n = int(round(STEPS * step))
    out = np.zeros((n, 2), np.float32)
    at = sorted(played)
    for i, s in enumerate(at):
        until = at[i + 1] if i + 1 < len(at) else at[0] + STEPS
        sound = sounds[played[s]][:int((until - s) * step)].copy()
        end = min(len(sound), SR // 125)
        sound[-end:] *= np.linspace(1, 0, end, dtype=np.float32)[:, None]
        np.add.at(out, (int(round(s * step)) + np.arange(len(sound))) % n, sound)
    return out


class Tune:
    """The pads of one booth. Everything that touches the decks is called under the engine's lock (hands.do)."""

    def __init__(self, hands):
        self.hands = hands
        self.word = None             # catch(), with the song's title
        self.made = None             # {song, tempo, notes, sounds}: the word on the notes of the song that leads
        self.job = None
        self.played = {}             # {step: pad}, the line that goes round
        self.order = []              # its steps in the order they came, for "undo"
        self.alone = True            # the singer is silent while the pads play

    def _lies_on(self, m):
        return self.made and self.made["song"] == (m.name, m.wave_id) and abs(self.made["tempo"] - m.base_rate()) < 0.02

    async def ready(self, m):
        """The sounds for the song on `m`: made when the word, the song or its tempo is another."""
        if self.word and not self._lies_on(m):
            word, song, tempo = self.word, (m.name, m.wave_id), m.base_rate()
            notes = scale(word["note"], m.meta.get("camelot"))
            sounds = await asyncio.get_running_loop().run_in_executor(None, tones, word, notes, self.hands.moved)
            if word is self.word:
                self.made = {"song": song, "tempo": tempo, "notes": notes, "sounds": sounds}

    async def catch(self):
        engine = self.hands.session.engine
        with engine.lock:
            m = self.hands.lead()
            self.hands._splits(m, "vocals")
        found = await asyncio.get_running_loop().run_in_executor(None, catch, m)
        if not found:
            raise ValueError("Nobody held a clear note just now. Try again while somebody sings.")
        found["song"] = m.info.get("title")
        self.word = found
        self.made = None
        await self.ready(m)
        with engine.lock:
            self._again(m)

    async def play(self, pad):
        engine = self.hands.session.engine
        with engine.lock:
            m = self.hands.lead()
        if self.word is None:
            await self.catch()
        await self.ready(m)
        with engine.lock:
            if self.hands.lead() is not m or not self._lies_on(m) or not 0 <= pad < NOTES:
                raise ValueError("The song changed. Press it again.")
            now = m.beat_at(m.seconds)
            start = math.ceil((now + 0.04 * m.base_rate() / m.beat_seconds) * 4) / 4
            round_ = self.hands.voices("line")
            if round_:
                step = int(round((start - round_[0].start) * 4)) % STEPS
                self.order = [s for s in self.order if s != step] + [step]
                self.played[step] = pad
                self._again(m)
                return
            for v in self.hands.voices("note"):
                v.stop(m, start)
            sound = self.made["sounds"][pad]
            beat = m.beat_seconds / m.base_rate() * SR if m.key_locked else m.beat_seconds * SR
            beats = len(sound) / beat + REST
            whole = np.concatenate([sound, np.zeros((int(round(beats * beat)) - len(sound), 2), np.float32)])
            self.hands.lay(m, whole, beats, start, beats, ("vocals",) if self.alone else (), what="note", part=str(pad))

    def _again(self, m):
        """What was played has changed: the line that goes round, too."""
        for v in self.hands.voices("line"):
            if self._lies_on(m):
                v.audio = line(self.made["sounds"], self.played, len(v.audio) / STEPS)
            v.mutes = ("vocals",) if self.alone and self.played else ()

    async def keep(self, on):
        """Let what is played go round, or stop it."""
        engine = self.hands.session.engine
        with engine.lock:
            m = self.hands.lead()
            there = self.hands.voices("line")
            if not on:
                for v in there:
                    v.stop(m, self.hands.bar(m))
                return
            if there:
                return
        if self.word is None:
            await self.catch()
        await self.ready(m)
        with engine.lock:
            if self.hands.lead() is not m or not self._lies_on(m):
                raise ValueError("The song changed. Press it again.")
            beat = m.beat_seconds / m.base_rate() * SR if m.key_locked else m.beat_seconds * SR
            empty = np.zeros((int(round(STEPS / 4 * beat)), 2), np.float32)
            self.hands.lay(m, empty, STEPS / 4, self.hands.bar(m), what="line")
            self._again(m)

    def change(self, body):
        """Undo, clear, take one note out, or let the singer sing."""
        if body.get("undo") and self.order:
            self.played.pop(self.order.pop(), None)
        if body.get("clear"):
            self.played, self.order = {}, []
        if "drop" in body:
            self.played.pop(int(body["drop"]), None)
            self.order = [s for s in self.order if s in self.played]
        if "alone" in body:
            self.alone = bool(body["alone"])
        m, _ = self.hands.pair()
        if m is not None:
            self._again(m)

    def state(self, m):
        return {"word": self.word and self.word["word"], "song": self.word and self.word["song"], "caught": self.word is not None,
                "notes": self.made["notes"] if self.made and m is not None and self._lies_on(m) else None,
                "line": sorted([s, p] for s, p in self.played.items()), "alone": self.alone}
