#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${1:-$ROOT}"
APP_PATH="$OUT_DIR/Hoffle AI DJ Studio.app"

echo "==> Creating macOS App Bundle at: $APP_PATH"
rm -rf "$APP_PATH"
mkdir -p "$APP_PATH/Contents/MacOS" "$APP_PATH/Contents/Resources"

cat > "$APP_PATH/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Hoffle AI DJ Studio</string>
  <key>CFBundleDisplayName</key>
  <string>Hoffle AI DJ Studio</string>
  <key>CFBundleIdentifier</key>
  <string>com.hoffle.aidj.studio</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleExecutable</key>
  <string>launch</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

cat > "$APP_PATH/Contents/MacOS/launch" <<EOF
#!/usr/bin/env bash
export PATH="/opt/homebrew/bin:/usr/local/bin:\$HOME/.local/bin:\$PATH"
cd "$ROOT"
exec "$ROOT/hoffle-dj"
EOF
chmod +x "$APP_PATH/Contents/MacOS/launch"

echo "✅ Created: $APP_PATH"
echo "   Double-click it in Finder or drag it to /Applications!"
