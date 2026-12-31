#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -m) == arm64 ]] || { echo "Build on Apple silicon." >&2; exit 1; }
version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' macos/Info.plist)
minimum=$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' macos/Info.plist)
stage=$(mktemp -d "${TMPDIR:-/tmp}/vinora.XXXXXXXX")
app="$stage/image/Vinora.app"
resources="$app/Contents/Resources"
dmg="Vinora-$version-arm64.dmg"
mkdir -p "$app/Contents/MacOS" "$resources" "$stage/AppIcon.iconset" dist
trap 'rm -rf "$stage"' EXIT
cp macos/Info.plist "$app/Contents/"
swift macos/make_icon.swift "$stage/AppIcon.iconset"
python3 -B macos/pack_icns.py "$stage/AppIcon.iconset" "$resources/AppIcon.icns"
swiftc -target "arm64-apple-macosx$minimum" -O -framework Cocoa -framework LocalAuthentication -framework WebKit macos/ListeningPanel.swift macos/main.swift -o "$app/Contents/MacOS/Vinora"

# Freeze only the service. Static assets stay in the signed application bundle.
python3 -B scripts/package_source.py --resources "$resources"
service_sign=()
if [[ -n ${VINORA_SIGN_ID:-} ]]; then
  service_sign=(--codesign-identity "$VINORA_SIGN_ID")
fi
python3 -B -m PyInstaller ${service_sign[@]+"${service_sign[@]}"} --clean --noconfirm --onefile --target-arch arm64 \
  --paths "$PWD" --name VinoraService --specpath "$stage" --workpath "$stage/work" \
  --distpath "$app/Contents/MacOS" --collect-data certifi macos/service.py
cp LICENSE.txt "$resources/"
sign=(--force --sign -)
if [[ -n ${VINORA_SIGN_ID:-} ]]; then
  sign=(--force --options runtime --timestamp --sign "$VINORA_SIGN_ID")
elif [[ -n ${VINORA_NOTARY_PROFILE:-} ]]; then
  echo "Set VINORA_SIGN_ID before requesting notarization." >&2
  exit 1
fi
codesign "${sign[@]}" "$app/Contents/MacOS/VinoraService"
codesign "${sign[@]}" "$app"
if [[ -n ${VINORA_NOTARY_PROFILE:-} ]]; then
  ditto -c -k --keepParent "$app" "$stage/Vinora.zip"
  xcrun notarytool submit "$stage/Vinora.zip" --keychain-profile "$VINORA_NOTARY_PROFILE" --wait
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
fi
codesign --verify --deep --strict "$app"
outputs=(Vinora.app)
if [[ ${1:-} == --dmg ]]; then
  ln -s /Applications "$stage/image/Applications"
  if (diskutil image create from 2>&1 || true) | grep -q -- '--volumeName'; then
    diskutil image create from --format UDZO --volumeName Vinora "$stage/image" "$stage/$dmg"
  else
    hdiutil create -volname Vinora -srcfolder "$stage/image" -format UDZO -fs HFS+ -uid 0 -gid 80 "$stage/$dmg"
  fi
  outputs+=("$dmg")
fi

# Stage only the requested products before touching the previous build.
pending=$(mktemp -d dist/.vinora.XXXXXXXX)
mv "$app" "$pending/"
if [[ ${1:-} == --dmg ]]; then mv "$stage/$dmg" "$pending/"; fi
mkdir "$pending/previous"
rollback() {
  for name in "${outputs[@]}"; do
    if [[ ! -e "$pending/$name" && -e "dist/$name" ]]; then mv "dist/$name" "$pending/"; fi
    if [[ -e "$pending/previous/$name" ]]; then mv "$pending/previous/$name" dist/; fi
  done
  echo "Build interrupted. Recovery directory: $pending" >&2
}
trap rollback ERR
for name in "${outputs[@]}"; do
  if [[ -e "dist/$name" ]]; then mv "dist/$name" "$pending/previous/"; fi
  mv "$pending/$name" dist/
done
trap - ERR
rm -rf "$pending"
printf 'Built dist/%s\n' "${outputs[@]}"
