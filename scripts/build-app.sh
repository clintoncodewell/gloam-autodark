#!/bin/bash
# Runs ON THE MAC from the synced project folder. Builds build/Gloam.app from
# app/ and the already-bundled extension in ext/dist, then signs it.
# GLOAM_IDENTITY picks the signing identity (SHA-1 or name). It can also be set in scripts/local.env, which is not in git.
# With neither, the first signing certificate on this Mac is used, or no certificate at all.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${GLOAM_IDENTITY:-}" ] && [ -f scripts/local.env ]; then . scripts/local.env; fi
IDENTITY="${GLOAM_IDENTITY:-$(security find-identity -v -p codesigning | awk '/[0-9]+\)/ {print $2; exit}')}"
[ -n "$IDENTITY" ] || { IDENTITY=-; echo "No signing certificate found. Safari will only load this build with 'Allow unsigned extensions' on."; }
# Apple only notarises builds that carry its own time stamp.
STAMP=--timestamp=none
if security find-identity -v -p codesigning | grep -F -- "$IDENTITY" | grep -q "Developer ID Application"; then STAMP=--timestamp; fi
VERSION=$(/usr/bin/plutil -extract version raw ext/dist/manifest.json)
BUILD=$(date +%Y%m%d%H%M)
[ ! -L build ] || { echo "build is a link, stopping"; exit 1; }
OUT="$PWD/build"; APP="$OUT/Gloam.app"; APPEX="$APP/Contents/PlugIns/Gloam Extension.appex"
rm -rf "${OUT:?}/Gloam.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APPEX/Contents/MacOS" "$APPEX/Contents/Resources"
FLAGS=(-O -target "arm64-apple-macos15.4" -framework SafariServices)
xcrun swiftc "${FLAGS[@]}" -framework Cocoa app/main.swift -o "$APP/Contents/MacOS/Gloam"
xcrun swiftc "${FLAGS[@]}" -module-name GloamExtension -parse-as-library -application-extension \
  -Xlinker -e -Xlinker _NSExtensionMain app/Handler.swift -o "$APPEX/Contents/MacOS/Gloam Extension"
sub() { sed -e "s/@VERSION@/$VERSION/" -e "s/@BUILD@/$BUILD/" "$1" > "$2"; }
sub app/App-Info.plist "$APP/Contents/Info.plist"
sub app/Extension-Info.plist "$APPEX/Contents/Info.plist"
cp -R ext/dist/ "$APPEX/Contents/Resources/"
cp LICENSE LICENSES.txt "$APP/Contents/Resources/"
[ -f app/Gloam.icns ] && cp app/Gloam.icns "$APP/Contents/Resources/"
SIGN=(codesign --force --options runtime "$STAMP" --entitlements app/Gloam.entitlements --sign "$IDENTITY")
"${SIGN[@]}" "$APPEX"
"${SIGN[@]}" "$APP"
codesign --verify --deep --strict --verbose=1 "$APP"
echo "BUILD_OK $VERSION ($BUILD)"
