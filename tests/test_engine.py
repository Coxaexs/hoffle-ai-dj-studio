"""End-to-end DSP engine tests across MP3, FLAC, OGG, and WAV audio formats."""

import math
import subprocess
from pathlib import Path

import numpy as np
import pytest

from backend.engine import beatgrid, club, dj, keylock, lufs, mixer, mixes, samples


def make_beat_track(path: Path, bpm: float = 124.0, seconds: float = 12.0, freq: float = 220.0):
    """Synthesize a clean rhythmic track with kick drum + harmonic chord and encode via ffmpeg."""
    sr = 48_000
    n = int(sr * seconds)
    t = np.arange(n, dtype=np.float32) / sr
    beat_s = 60.0 / bpm
    phase = (t % beat_s) / beat_s
    # Punchy 4-on-the-floor kick + A-minor triad pad
    kick = np.sin(2 * np.pi * (55 + 90 * np.exp(-phase * 18)) * (t % beat_s)) * np.exp(-phase * 10)
    chord = (
        0.18 * np.sin(2 * np.pi * freq * t)
        + 0.14 * np.sin(2 * np.pi * freq * (2 ** (3 / 12)) * t)
        + 0.14 * np.sin(2 * np.pi * freq * (2 ** (7 / 12)) * t)
    )
    mono = np.clip(0.55 * kick + chord, -0.95, 0.95)
    stereo = np.stack([mono, mono], axis=1)
    pcm = (stereo * 32767).astype("<i2").tobytes()
    cmd = [
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
        "-f", "s16le", "-ar", str(sr), "-ac", "2", "-i", "pipe:0",
        str(path),
    ]
    subprocess.run(cmd, input=pcm, check=True, timeout=60)
    return path


@pytest.mark.parametrize("ext", ["mp3", "flac", "ogg", "wav"])
def test_decode_and_analyze_formats(tmp_path: Path, ext: str):
    audio_file = make_beat_track(tmp_path / f"club_groove.{ext}", bpm=124.0, seconds=10.0)
    pcm = dj.decode_track(str(audio_file))
    assert pcm.ndim == 2 and pcm.shape[1] == 2
    assert pcm.shape[0] >= 48_000 * 9

    meta, wave = dj.analyze_buffer(pcm, [])
    assert meta["bpm"] is not None
    # Allow half/double-time or exact 124 BPM within ±2%
    ratio = mixer.tempo_ratio(124.0, meta["bpm"])
    assert ratio is not None and abs(ratio - 1.0) < 0.03
    assert meta["camelot"] is not None
    assert 0.0 <= meta["energy"] <= 1.0
    assert set(wave.keys()) >= {"low", "mid", "high", "rate"}

    # EBU R128 loudness measurement
    rec = lufs.measure_lufs(str(audio_file))
    assert rec is not None and -40.0 < rec["lufs"] < 0.0


def test_engine_live_render_and_transition(tmp_path: Path):
    f_a = make_beat_track(tmp_path / "track_a.wav", bpm=124.0, seconds=10.0, freq=220.0)
    f_b = make_beat_track(tmp_path / "track_b.flac", bpm=126.0, seconds=10.0, freq=220.0)
    pcm_a = dj.decode_track(str(f_a))
    pcm_b = dj.decode_track(str(f_b))
    meta_a, wave_a = dj.analyze_buffer(pcm_a, [])
    meta_b, wave_b = dj.analyze_buffer(pcm_b, [])

    engine = dj.DJEngine()
    engine.decks["A"].audio, engine.decks["A"].meta, engine.decks["A"].wave = pcm_a, meta_a, wave_a
    engine.decks["B"].audio, engine.decks["B"].meta, engine.decks["B"].wave = pcm_b, meta_b, wave_b
    engine.decks["A"].info = {"title": "Track A", "keys": ["sha:a"]}
    engine.decks["B"].info = {"title": "Track B", "keys": ["sha:b"]}
    engine.decks["A"].playing = True
    engine.decks["B"].playing = True
    engine.decks["B"].sync = True
    engine.master_name = "A"

    # Trigger a blend transition and render 25 blocks (500 ms)
    engine.transition = dj.Transition(engine.decks["A"], engine.decks["B"], "blend", 16, None)
    rendered = b"".join(engine.render() for _ in range(25))
    assert len(rendered) == 25 * dj.FRAME_BYTES
    arr = np.frombuffer(rendered, dtype="<i2")
    assert np.abs(arr).max() > 1000  # non-silent live audio output

    # Verify club reactive lighting frame computes cleanly
    values, notes, beat, bpm, by_stems = club.frame(engine)
    assert len(values) == 6
    assert bpm > 0


def test_keylock_and_custom_mix_lanes():
    if keylock.available():
        st = keylock.Stretcher(rate=1.06)
        block = np.zeros((512, 2), dtype=np.float32)
        st.process(block)
        st.close()

    spec = mixes.clean({
        "beats": 16,
        "out_at": 30.0,
        "in_at": 4.0,
        "lanes": {
            "out.vol": [[0, 1.0], [16, 0.0]],
            "in.vol": [[0, 0.0], [16, 1.0]],
            "out.echo": [[8, 0.8]],
        },
    })
    mid = mixes.at(spec["lanes"], 8.0)
    assert math.isclose(mid["out.vol"], 0.5, abs_tol=1e-3)
    assert math.isclose(mid["in.vol"], 0.5, abs_tol=1e-3)
    assert math.isclose(mid["out.echo"], 0.8, abs_tol=1e-3)


def test_synthesized_samples_and_beatgrid():
    bank = samples.build(seed=1)
    assert set(bank.keys()) == {"horn", "siren", "rewind", "laser", "boom", "clap", "riser", "scratch"}
    for arr in bank.values():
        assert arr.ndim == 2 and arr.shape[1] == 2 and len(arr) > 4000

    # Synthetic 120 BPM drum stem should refine smoothly
    sr = beatgrid.SR
    n = sr * 12
    t = np.arange(n, dtype=np.float32) / sr
    kick = np.sin(2 * np.pi * 60 * (t % 0.5)) * np.exp(-(t % 0.5) * 18)
    drums = (np.stack([kick, kick], axis=1) * 28000).astype(np.int16)
    refined = beatgrid.refine({"bpm": 120.4, "bpm_confidence": 0.9, "first_beat": 0.02}, drums)
    assert refined["grid_steady"] > 4.0
    assert abs(refined["bpm"] - 120.0) < 0.4
