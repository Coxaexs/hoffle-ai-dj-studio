<p align="center">
  <img src="docs/banner.svg" alt="Hoffle AI DJ Studio" width="100%" />
</p>

<p align="center">
  <a href="https://hoffle.online"><img src="https://img.shields.io/badge/Part%20of-Hoffle-6a4ddb?style=for-the-badge" alt="Part of Hoffle" /></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-1e1a2e?style=for-the-badge" alt="macOS, Linux, and Windows" />
  <img src="https://img.shields.io/badge/Audio-MP3%20%7C%20FLAC%20%7C%20OGG%20%7C%20WAV-f59e6e?style=for-the-badge" alt="Audio Formats" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-4ade80?style=for-the-badge" alt="MIT License" /></a>
</p>

<p align="center">
  <strong>An open-source, 100% local AI DJ booth, live stem mixer, Whisper word-timing aligner, and shareable DJ Brain studio.</strong><br/>
  No cloud servers. No subscriptions. Runs completely on your own computer — built in the <a href="https://hoffle.online">Hoffle</a> ecosystem.
</p>

---

## Live Booth Showcase

<p align="center">
  <img src="docs/screenshots/booth-live.png" alt="Hoffle AI DJ Studio — Live Booth mixing Deck A into Deck B with 3-band RGB waveforms, Club React lights, jog wheels and mixer" width="100%" />
</p>

<p align="center">
  <em>Live Booth in Hoffle Cozy Dark theme: Club React visualizer, dual 3-band RGB waveforms, Real DJ AI live filter sweep, Warm Coral (Deck A) &amp; Lavender (Deck B) platters, and center 2-channel mixer. Also includes Warm Light theme and EN / TR toggle.</em>
</p>

### Word-Synced Karaoke Lyrics & Real DJ Follow Lyrics

<p align="center">
  <img src="docs/screenshots/booth-lyrics.png" alt="Word-by-word synced karaoke lyrics ticker and Real DJ AI transitions" width="100%" />
</p>

---

## Prep Lab & Custom Transition Curve Editor

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/prep-lab.png" alt="Prep Lab — Batch audio analysis, Apple Silicon MPS detection, and 1-click AI modules" />
      <p align="center"><strong>Prep Lab</strong> — Batch pre-analyze your library, monitor hardware acceleration (Apple MPS / CUDA / CPU), and 1-click install Demucs, Whisper, or CLAP.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/mix-editor.png" alt="Mix Editor — Custom multi-lane transition curves for Volume, Bass EQ, Filter, Stems, and Echo" />
      <p align="center"><strong>Custom Mix Editor</strong> — Draw exact beat-by-beat curves for Volume, Bass EQ, Filter, Stems &amp; Echo between any two songs, preview audio, and save.</p>
    </td>
  </tr>
</table>

---

## Why Hoffle AI DJ Studio?

- **Any Local Audio File**: Drop in **MP3, FLAC, OGG, OPUS, WAV, M4A, AAC, AIFF** files or scan entire music folders. Plays directly from disk — nothing is uploaded anywhere.
- **Pre-Analyze OR Mix On-The-Go**:
  - **On-the-Go**: Drag any track onto Deck A or Deck B — BPM, Albrecht-Shanahan Camelot key, energy, 3-band RGB waveform, and EBU R128 LUFS are ready in under a second, while optional stems & lyrics process silently in the background.
  - **Batch Prep Lab**: Pre-analyze your whole library ahead of time for instant club-grade 4-stem/6-stem transitions, kick-locked beat grids, synced lyrics, and mood stations.
- **Real DJ AI & Auto DJ Engine**:
  - **Real DJ Mode**: Plans phrase-aligned sets with energy arcs (`Chill` / `Club` / `Hype`), harmonic Camelot key matching, 8 Mood Stations (`Heavy Rock`, `Indie`, `Sad`, `Pop`, `Dreamy`, `Party`, `Türkçe`, `Chill`), live flourishes, hook loops, vinyl brake/spinback, and 14 transition styles (`Stem Swap`, `Mashup`, `Acapella Over`, `Drum Bridge`, `Guitar Ride`, `Blend + Bass Swap`, `Filter Sweep`, `Echo Out`, `Loop Roll Drop`, etc.).
  - **Song Moves**: While a song waits on its deck, Real DJ listens to it and prepares a few moments of its own in it: half-time drums, a breath before the chorus, the last word again and faster. Once in a while there is a big one: another song's singer for a verse, another band under the same voice, the wrong chorus for a moment before the real one. Changes between two songs are worked out the same way and played on the exact sample. Needs stems; word timings and song structure make it better. Needs 4 CPU cores and about 3 GB of free memory; `DJ_MOVES=0` turns it off.
  - **What comes next**: The playing song and the next one on one time line, with a frame where the DJ will change between them. Change now, when this part ends, or a bit later; have the chorus once more; ask for another song, or pick one of the suggestions (each says why it fits).
  - **Song parts**: Intro, verse, chorus and so on as pads and under each waveform. A press jumps there on the next bar or when the part ends.
  - **Join in**: Big pads for people, while the DJ goes on being the DJ. Loop a few beats or the whole part, hold to repeat the voice, drums or music, send one of them out in an echo, lay another song's drums, bass, guitar, piano or voice on top. Play a sung word as notes of the song's own scale, keep loops and your own sounds, write a beat, put the parts in your own order. Everything lands on the beat and lets go by itself before the DJ's next change.
  - **Live 4 & 6-Stem Isolation**: Real-time Drums / Bass / Vocals / Music (+ Guitar & Piano with `htdemucs_6s`) accelerated on Apple Silicon **MPS**, **NVIDIA CUDA**, or **CPU**.
  - **Rubber Band Key Lock**: Real-time pitch-preserving time stretching (CDJ Master Tempo) via `librubberband`.
  - **Live Club Moves & Synthesized Sampler**: Build & Drop, Acapella, Beat Break, Stutter, Echo Throw, plus 8 synthesized studio pads (Horn, Dub Siren, 808 Boom, Riser, Clap, Laser, Vinyl Rewind, Scratch).
- **Open-Source Lyrics & Local Whisper**:
  - Free synced lyrics from **LRCLIB** (no API key needed).
  - Bring-your-own optional API keys (Musixmatch RapidAPI or any custom lyrics endpoint).
  - **Local Whisper (`faster-whisper`)** transcription on your vocal stem (or full audio) + optional **MMS Forced Aligner** (`torchaudio`) for word-by-word karaoke display and Real DJ's **Follow Lyrics** mode (never cuts a song mid-sentence!).
- **Shareable `ai-dj-data` Git Repositories**:
  - Connect any local folder or GitHub repository (public or private) in the `hoffle-ai-dj-data` layout to import pre-analyzed DJ Brains (CLAP similarity embeddings, song structure maps, mood stations, custom pair mixes, LUFS, word timings).
  - Export, automatically privacy/secret-scan (blocks audio binaries, `.env`, API keys, tokens, and files > 95 MB), commit, and push **your own** `ai-dj-data` repo!
- **Built-in Live Set Recorder**: Record your live AI DJ sets directly to lossless **FLAC**, **WAV**, or **320 kbps MP3**.
- **Hoffle Cozy UX**: Built with Hoffle's Cozy Dark & Warm Light themes, bilingual **EN / TR** switch, Simple & Pro modes, and keyboard shortcuts (`Space`, `M`, `1/2`, `R`, `?`).

---

## Quick Start (macOS, Linux & Windows)

### 1. Prerequisites

- **Python 3.10–3.13** (`uv` recommended, or standard `python3` / `python`)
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

**Windows 10 / 11 (winget):**
```powershell
winget install Gyan.FFmpeg OpenJS.NodeJS.LTS Python.Python.3.12 Git.Git
```
*(Restart your terminal after installing so `ffmpeg`, `node`, and `python` are on `PATH`.)*

### 2. Install

**macOS & Linux:**
```bash
git clone https://github.com/Coxaexs/hoffle-ai-dj-studio.git
cd hoffle-ai-dj-studio
./install.sh
```

**Windows (PowerShell):**
```powershell
git clone https://github.com/Coxaexs/hoffle-ai-dj-studio.git
cd hoffle-ai-dj-studio
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

> Want Demucs Stems, Local Whisper, and CLAP AI Brain installed upfront? Pass `--full` (macOS/Linux) or `-Full` (Windows):
> ```bash
> ./install.sh --full
> # or on Windows:
> powershell -ExecutionPolicy Bypass -File .\install.ps1 -Full
> ```
> Or install any module later with 1 click inside the app's **Prep Lab** tab!

### 3. Launch

**macOS & Linux:**
```bash
# Native Desktop App
./hoffle-dj

# Or Browser Mode (opens http://127.0.0.1:8742)
./hoffle-dj --web
```

**Windows:**
```powershell
# Native Desktop App (or double-click hoffle-dj.bat)
.\hoffle-dj.bat

# Or Browser Mode (opens http://127.0.0.1:8742)
.\hoffle-dj.bat --web
```

**Optional Desktop Shortcuts:**
- **macOS `.app` Bundle**: `./scripts/build_macos_app.sh` → creates `Hoffle AI DJ Studio.app` (double-click or drag to `/Applications`).
- **Linux Launcher**: `./scripts/build_linux_desktop.sh` → installs desktop menu entry in `~/.local/share/applications/`.
- **Windows Shortcut**: `powershell -ExecutionPolicy Bypass -File .\scripts\build_windows_shortcut.ps1` → creates clickable Desktop & Start Menu shortcuts.

---

## Automatic Rule & Data Sync

- **`ai-dj-data` Auto-Sync on Startup**: Connected Git repositories in **Data Repos & Settings** automatically `git pull` and merge new DJ brains, mood stations, custom mixes, and word timings in the background whenever the app starts (toggleable per repo).
- **Upstream Engine Rule Sync (`Coxaexs/hoffle-ai-dj`)**: Run `python scripts/sync_upstream.py` (or enable the daily GitHub Action in `.github/workflows/sync-upstream.yml` with an `UPSTREAM_TOKEN` secret) to 3-way merge new DJ rules and DSP engine updates into `backend/engine/` as an automated Pull Request while preserving macOS/Linux/Windows Studio adaptations and blocking secrets.

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Start / Pause / Resume AI DJ Set |
| `M` | Mix Now (beat-matched live transition into next track) |
| `1` / `2` | Play / Pause Deck A or Deck B |
| `R` | Start / Stop live FLAC / WAV / MP3 set recording |
| `?` | Toggle keyboard shortcuts overlay |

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
│   │   └── lufs.py / melody.py / words.py / loops.py / samples.py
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
