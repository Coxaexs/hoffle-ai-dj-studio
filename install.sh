#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXTRAS=""
SKIP_DESKTOP=0

for arg in "$@"; do
  case "$arg" in
    --full) EXTRAS="stems,lyrics-ai,brain" ;;
    --stems) EXTRAS="${EXTRAS:+$EXTRAS,}stems" ;;
    --whisper|--lyrics) EXTRAS="${EXTRAS:+$EXTRAS,}lyrics-ai" ;;
    --brain) EXTRAS="${EXTRAS:+$EXTRAS,}brain" ;;
    --no-desktop) SKIP_DESKTOP=1 ;;
    -h|--help)
      echo "Hoffle AI DJ Studio — macOS & Linux Installer"
      echo "Usage: ./install.sh [--full] [--stems] [--whisper] [--brain] [--no-desktop]"
      exit 0
      ;;
  esac
done

echo "==> Installing Hoffle AI DJ Studio in: $ROOT"

# 1. Check FFmpeg & Rubber Band
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "WARNING: ffmpeg not found! Audio decoding requires ffmpeg."
  if [ "$(uname -s)" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    echo "   Install with: brew install ffmpeg rubberband"
  else
    echo "   Install with: sudo apt install ffmpeg librubberband2  (or dnf/pacman equivalent)"
  fi
fi

# 2. Create Python virtual environment
if command -v uv >/dev/null 2>&1; then
  echo "==> Setting up Python 3.12 environment with uv..."
  uv venv --python 3.12 "$ROOT/.venv"
  if [ -n "$EXTRAS" ]; then
    uv pip install --python "$ROOT/.venv/bin/python" -e "$ROOT[$EXTRAS]"
  else
    uv pip install --python "$ROOT/.venv/bin/python" -e "$ROOT"
  fi
else
  echo "==> Setting up Python environment with python3 -m venv..."
  python3 -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/pip" install --upgrade pip
  if [ -n "$EXTRAS" ]; then
    "$ROOT/.venv/bin/pip" install -e "$ROOT[$EXTRAS]"
  else
    "$ROOT/.venv/bin/pip" install -e "$ROOT"
  fi
fi

# 3. Build React Frontend
if command -v npm >/dev/null 2>&1; then
  echo "==> Building Studio UI (React + Vite)..."
  (cd "$ROOT/frontend" && npm install && npm run build)
  if [ "$SKIP_DESKTOP" -eq 0 ]; then
    echo "==> Installing Electron Desktop Shell..."
    (cd "$ROOT/desktop" && npm install)
  fi
else
  echo "WARNING: Node.js / npm not found. Install Node.js 20+ to build the UI and desktop app."
fi

chmod +x "$ROOT/hoffle-dj" "$ROOT/scripts/build_macos_app.sh" "$ROOT/scripts/build_linux_desktop.sh" 2>/dev/null || true

echo ""
echo "✅ Hoffle AI DJ Studio is ready!"
echo "   Launch Desktop App : $ROOT/hoffle-dj"
echo "   Launch Browser Mode: $ROOT/hoffle-dj --web"
echo "   Optional AI Modules: Open 'Prep Lab' in the app for 1-click Demucs, Whisper & CLAP installs."
