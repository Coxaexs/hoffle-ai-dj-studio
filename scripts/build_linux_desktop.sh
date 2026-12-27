#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APPS_DIR="$HOME/.local/share/applications"
ICONS_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
mkdir -p "$APPS_DIR" "$ICONS_DIR"

cp "$ROOT/desktop/assets/icon.svg" "$ICONS_DIR/hoffle-ai-dj-studio.svg"

cat > "$APPS_DIR/hoffle-ai-dj-studio.desktop" <<EOF
[Desktop Entry]
Name=Hoffle AI DJ Studio
Comment=Local AI DJ booth, live stem mixer, Whisper lyrics & shareable DJ Brain
Exec="$ROOT/hoffle-dj"
Icon=hoffle-ai-dj-studio
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;
StartupWMClass=hoffle-ai-dj-studio
EOF

chmod +x "$APPS_DIR/hoffle-ai-dj-studio.desktop"
echo "✅ Installed Linux desktop entry at: $APPS_DIR/hoffle-ai-dj-studio.desktop"
