# Hoffle AI DJ Studio

**An open-source, 100% local AI DJ booth, live stem mixer, Whisper lyrics aligner, and shareable DJ Brain studio for macOS & Linux.**

Born from the [Hoffle AI DJ](https://github.com/Coxaexs/hoffle-ai-dj) real-time DSP & ML engine, **Hoffle AI DJ Studio** packages the full autonomous club DJ experience into a sleek local desktop application that runs completely on your own computer — no cloud servers, no subscriptions, no lock-in.

---

## Highlights

- **Plays Any Local Audio Format**: Drop in **MP3, FLAC, OGG, OPUS, WAV, M4A, AAC, AIFF** files or scan entire music folders. Plays directly from disk with zero cloud uploads.
- **Pre-Analyze OR Mix On-The-Go**:
  - **On-the-Go**: Drag any track onto Deck A or Deck B — BPM, Albrecht-Shanahan Camelot key, energy, 3-band RGB waveform, and EBU R128 LUFS are ready in under a second, while optional stem separation & lyrics run silently in the background.
  - **Batch Prep Lab**: Pre-analyze your whole library ahead of time for instant studio-grade 4-stem/6-stem mixing, kick-locked beat grids, synced lyrics, and mood stations.
- **Real DJ AI & Auto DJ Engine**:
  - **Real DJ Mode**: Plans phrase-aligned sets with energy arcs (`Chill` / `Club` / `Hype`), harmonic Camelot key matching, 8 Mood Stations (`Heavy Rock`, `Indie`, `Sad`, `Pop`, `Dreamy`, `Party`, `Türkçe`, `Chill`), live flourishes, hook loops, vinyl spinback/brake, and 14 transition styles (`Stem Swap`, `Mashup`, `Acapella Over`, `Drum Bridge`, `Guitar Ride`, `Blend + Bass Swap`, `Filter Sweep`, `Echo Out`, `Loop Roll Drop`, etc.).
  - **Live Stem Isolation**: Real-time Drums / Bass / Vocals / Music (+ Guitar & Piano with `htdemucs_6s`) with Apple Silicon **MPS**, **NVIDIA CUDA**, and CPU support.
  - **Rubber Band Key Lock**: Real-time pitch-preserving time stretching (CDJ Master Tempo) via `librubberband`.
  - **Club Performance Moves & Synthesized Sampler**: Build & Drop, Acapella, Beat Break, Stutter, Echo Throw, plus 8 synthesized studio pads (Air Horn, Dub Siren, 808 Boom, Riser, Clap, Laser, Vinyl Rewind, Scratch).
- **Open-Source Lyrics, Local Whisper & Follow Lyrics**:
  - Fetches free synced lyrics from **LRCLIB** (no API key required).
  - Supports **your own optional API keys** (Musixmatch RapidAPI or any custom lyrics endpoint).
  - Runs **local Whisper (`faster-whisper`)** transcription and optional **MMS forced alignment (`torchaudio`)** on isolated vocal stems for word-by-word karaoke display and Real DJ's **Follow Lyrics** mode (never cuts a song mid-sentence!).
- **Custom Multi-Lane Transition Editor**: Draw exact beat-by-beat curves for Volume, Bass EQ, Filter, Stems, and Echo between any two songs, preview rendered audio, and save for automatic playback whenever those two songs meet.
- **Shareable `ai-dj-data` Git Repositories**:
  - Connect any local folder or GitHub repository (public or private) in the `hoffle-ai-dj-data` layout to import pre-analyzed DJ Brains (CLAP similarity embeddings, song structure maps, mood stations, custom mixes, LUFS, word timings).
  - Export, automatically privacy/secret-scan (blocks audio files, `.env`, API keys, tokens, and files > 95 MB), commit, and push **your own** `ai-dj-data` repo!
- **Live Set Recorder**: Record your live AI DJ sets directly to lossless **FLAC**, **WAV**, or **320 kbps MP3**.

---

## Quick Start (macOS & Linux)

### 1. Prerequisites

- **Python 3.10–3.13** (`uv` recommended, or standard `python3`)
- **Node.js 20+** (for building the UI & Electron desktop app)
- **FFmpeg** (required for audio decoding/encoding)
- **Rubber Band** (optional, recommended for Key Lock / pitch-preserving beat-matching)

**macOS (Homebrew):**
```bash
brew install ffmpeg rubberband node uv
```

**Ubuntu / Debian Linux:**
```bash
sudo apt update && sudo apt install -y ffmpeg librubberband2 nodejs npm python3-venv git
```

### 2. Install

```bash
git clone https://github.com/Coxaexs/hoffle-ai-dj-studio.git
cd hoffle-ai-dj-studio
./install.sh
```

> Want Demucs Stems, Local Whisper, and CLAP AI Brain installed upfront? Run:
> ```bash
> ./install.sh --full
> ```
> Or install any module later with 1 click inside the app's **Prep Lab** tab!

### 3. Launch

```bash
# Native Desktop App (macOS & Linux)
./hoffle-dj

# Or Browser Mode (opens http://127.0.0.1:8742)
./hoffle-dj --web
```

**Optional Desktop Shortcuts:**
- **macOS `.app` Bundle**: `./scripts/build_macos_app.sh` → creates `Hoffle AI DJ Studio.app` (double-click or drag to `/Applications`).
- **Linux Launcher**: `./scripts/build_linux_desktop.sh` → installs desktop menu entry in `~/.local/share/applications/`.

---

## Architecture

```
hoffle-ai-dj-studio/
├── backend/
│   ├── config.py                # Local user settings & data dir (~/.hoffle-dj)
│   ├── server.py                # FastAPI REST + 15Hz State WS + 48kHz PCM Audio WS
│   ├── engine/                  # Real-time 48kHz DSP & Hoffle AI DJ core
│   │   ├── dj.py                # 2+1 Deck engine, transitions, gestures, mixer strip, Beat FX
│   │   ├── realdj.py            # Autonomous club DJ planner, phrases, routines, flourishes
│   │   ├── mixer.py             # BPM, Albrecht-Shanahan Camelot key, energy, presets
│   │   ├── beatgrid.py          # Kick-onset drum-stem beatgrid refinement
│   │   ├── keylock.py           # Real-time Rubber Band ctypes wrapper (macOS + Linux)
│   │   ├── stems.py / worker    # Demucs 4-stem & 6-stem separation (MPS / CUDA / CPU)
│   │   ├── djbrain.py           # CLAP embeddings, structure sections, plans, reviews
│   │   ├── stations.py          # 8 Mood Stations & weighted radio laps
│   │   ├── club.py              # 50fps multi-band reactive visualizer envelopes
│   │   ├── mixes.py             # Per-pair multi-lane custom transition curves
│   │   ├── lufs.py / melody.py / words.py / loops.py / samples.py
│   └── services/
│       ├── audio_out.py         # 48kHz AudioWorklet streamer + PortAudio + FLAC/WAV/MP3 recorder
│       ├── library.py           # Local scanner (MP3/FLAC/OGG/WAV/M4A), artwork & LocalCrate
│       ├── lyrics_service.py    # LRCLIB + BYO APIs + Local Whisper + MMS forced alignment
│       ├── prep_pipeline.py     # Unified batch & on-the-go prep queue
│       ├── data_repo.py         # Git sync for shareable ai-dj-data repos (with secret guard)
│       └── system_caps.py       # Hardware/GPU detection & 1-click optional AI installer
├── frontend/                    # React 19 + TypeScript + Tailwind CSS v4 + AudioWorklet UI
├── desktop/                     # Electron cross-platform desktop wrapper
└── tests/                       # Engine, service, and API test suite
```

---

## Data Directory & Privacy

All user data (library index, analysis cache, stems, lyrics, recordings, and connected data repos) is stored locally in `~/.hoffle-dj` (customizable via `HOFFLE_DATA_DIR`).

When exporting to a Git repository in **Data Repos & Settings**, Hoffle AI DJ Studio automatically blocks:
- Audio files (`.mp3`, `.flac`, `.ogg`, `.wav`, `.m4a`, `.opus`, `.webm`, `.aiff`)
- Model weights & large binaries (> 95 MB)
- Secrets, `.env` files, private keys, and API tokens

---

## Running Tests

```bash
.venv/bin/pytest -v
```

## License

MIT License — see [LICENSE](LICENSE).
