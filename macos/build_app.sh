#!/bin/bash
# Build in a temporary directory so failed builds leave the previous app intact.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
stage="$(mktemp -d "$PWD/dist/.build.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
app="$stage/Vinora.app"
resources="$app/Contents/Resources"
mkdir -p "$app/Contents/MacOS" "$resources" "$stage/AppIcon.iconset"
cp macos/Info.plist "$app/Contents/Info.plist"

swift macos/make_icon.swift "$stage/AppIcon.iconset"
python3 -B macos/pack_icns.py "$stage/AppIcon.iconset" "$resources/AppIcon.icns"
swiftc -O -framework Cocoa -framework WebKit macos/main.swift -o "$app/Contents/MacOS/Vinora"

# Copy only runtime sources. Never include developer data or compiled Python caches.
python3 -B scripts/package_source.py --resources "$resources"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"

if [[ -e dist/Vinora.app ]]; then
  mv dist/Vinora.app "$stage/previous.app"
fi
if ! mv "$app" dist/Vinora.app; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" dist/Vinora.app; fi
  exit 1
fi
echo "Built $PWD/dist/Vinora.app"
