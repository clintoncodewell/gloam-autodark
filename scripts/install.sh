#!/bin/bash
# Tests, builds, signs and installs Gloam into /Applications on the Mac.
#   scripts/install.sh            from another machine that can `ssh mac`
#   scripts/install.sh --local    on the Mac itself (needs Node and Xcode)
#   scripts/install.sh --build-only   stop before /Applications
# Safari is never closed. Set GLOAM_HOST to use a different ssh host.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${GLOAM_HOST:-mac}"; LOCAL=0; INSTALL=1
for a in "$@"; do case "$a" in --local) LOCAL=1;; --build-only) INSTALL=0;; *) echo "Unknown option: $a"; exit 2;; esac; done

for d in ext ext/dist app scripts build; do [ ! -L "$d" ] || { echo "$d is a link, stopping"; exit 1; }; done
[ -d ext/node_modules/esbuild ] || (cd ext && npm install --no-audit --no-fund)
(cd ext && npm test --silent)

if [ "$LOCAL" = 1 ]; then
  ./scripts/build-app.sh
  if [ "$INSTALL" = 1 ]; then ./scripts/put-in-applications.sh; fi
  exit
fi

ssh "$HOST" 'cd ~ && for d in dev dev/gloam dev/gloam/ext dev/gloam/ext/dist dev/gloam/app dev/gloam/scripts dev/gloam/build; do [ ! -L $d ] || { echo "$d is a link, stopping"; exit 1; }; done; mkdir -p ~/dev/gloam/build ~/dev/gloam/ext'
# The build Mac keeps its own scripts/local.env. One on this side wins, passed along as GLOAM_IDENTITY.
if [ -z "${GLOAM_IDENTITY:-}" ] && [ -f scripts/local.env ]; then . scripts/local.env; fi
rsync -a --delete --exclude=/scripts/local.env app scripts LICENSE LICENSES.txt "$HOST:dev/gloam/"
rsync -a --delete ext/dist "$HOST:dev/gloam/ext/"
# The signing key is only usable from the logged-in desktop session, so the work runs there as a one-shot job.
ssh "$HOST" INSTALL="$INSTALL" GLOAM_IDENTITY="$(printf %q "${GLOAM_IDENTITY:-}")" bash -s <<'REMOTE'
set -euo pipefail
cd ~/dev/gloam
[[ "${GLOAM_IDENTITY:-}" =~ [\'\&\<\>] ]] && { echo "GLOAM_IDENTITY has characters this script cannot pass on"; exit 2; }
LABEL=com.clintoncodewell.gloam.build; UID_=$(id -u); LOG="$PWD/build/build.log"; PLIST="$PWD/build/job.plist"
STEPS="./scripts/build-app.sh"
[ "$INSTALL" = 1 ] && STEPS="$STEPS && ./scripts/put-in-applications.sh"
rm -f "$PWD/build/exit"; : > "$LOG"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>$LABEL</string><key>RunAtLoad</key><true/>
<key>WorkingDirectory</key><string>$PWD</string><key>StandardOutPath</key><string>$LOG</string><key>StandardErrorPath</key><string>$LOG</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>-c</string>
<string>${GLOAM_IDENTITY:+export GLOAM_IDENTITY='$GLOAM_IDENTITY'; }$(echo "$STEPS" | sed 's/&/\&amp;/g'); echo \$? &gt; build/exit</string></array></dict></plist>
XML
launchctl bootout "gui/$UID_/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$UID_" "$PLIST"
for _ in $(seq 1 150); do [ -f build/exit ] && break; sleep 1; done
launchctl bootout "gui/$UID_/$LABEL" 2>/dev/null || true
cat "$LOG"
[ "$(cat build/exit 2>/dev/null || echo timeout)" = 0 ]
REMOTE
