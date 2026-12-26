#!/bin/bash
# Runs ON THE MAC after build-app.sh: swaps the new build into /Applications and registers it with Safari.
set -euo pipefail
cd "$(dirname "$0")/.."
NEW="$PWD/build/Gloam.app"; DEST=/Applications/Gloam.app
codesign --verify --deep --strict "$NEW"
pkill -x Gloam || true
OLD="$PWD/build/Gloam.previous.app"
rm -rf "$PWD/build/Gloam.previous.app"
if [ -d "$DEST" ]; then
  # A copy stays behind whatever happens: unzip it over /Applications to go back.
  rm -f "$PWD/build/Gloam.previous.zip"; ditto -c -k --keepParent "$DEST" "$PWD/build/Gloam.previous.zip"
  mv "$DEST" "$OLD"
fi
restore() { [ -d "$OLD" ] && { rm -rf /Applications/Gloam.app; mv "$OLD" "$DEST"; open -g "$DEST" --args --state; echo "Put the previous version back"; }; }
trap restore ERR
mv "$NEW" "$DEST"
codesign --verify --deep --strict "$DEST"
# --state registers the extension without showing a window or taking focus.
open -g "$DEST" --args --state
registered() { pluginkit -m -v -p com.apple.Safari.web-extension | grep -F "$DEST/"; }
for _ in 1 2 3 4 5 6 7 8 9 10; do registered && break; sleep 1; done
registered > /dev/null || { echo "Safari has not registered the extension"; false; }
trap - ERR
rm -rf "$PWD/build/Gloam.previous.app"
echo "INSTALL_OK $(plutil -extract CFBundleShortVersionString raw "$DEST/Contents/Info.plist") ($(plutil -extract CFBundleVersion raw "$DEST/Contents/Info.plist"))"
