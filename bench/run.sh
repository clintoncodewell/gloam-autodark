#!/usr/bin/env bash
# bench/run.sh [ext...] [--sites a,b] [--quick] [--looks | --timing]   (runs on the Mac at ssh host `mac`, or $GLOAM_HOST)
set -euo pipefail
BENCH="$(cd "$(dirname "$0")" && pwd)"
REMOTE='dev/darksafari-bench'
HOST="${GLOAM_HOST:-mac}"
TS="$(date +%Y%m%d-%H%M%S)"
for a in "$@"; do
  [[ "$a" =~ ^[A-Za-z0-9_.,-]+$ ]] || { echo "bad argument: $a" >&2; exit 2; }
done

# To compare with Dark Reader, put its built extension folders in bench/ext/dr124 and bench/ext/dr138.
OLD="$BENCH/../DarkReaderSafari Extension/Resources/"
if [ -d "$OLD" ]; then mkdir -p "$BENCH/ext/dr124"; rsync -a --delete "$OLD" "$BENCH/ext/dr124/"; fi
# gloam is whatever `node ext/build.mjs` last wrote.
mkdir -p "$BENCH/ext/gloam"
rsync -a --delete "$BENCH/../ext/dist/" "$BENCH/ext/gloam/"

ssh "$HOST" "mkdir -p $REMOTE/out"
rsync -a --delete --exclude results --exclude out --exclude bench-host "$BENCH/" "$HOST:$REMOTE/"
ssh "$HOST" "cd $REMOTE && swiftc -O -swift-version 5 harness/main.swift -o bench-host"
ssh "$HOST" "cd $REMOTE && mkdir -p out/$TS && (nohup caffeinate -i python3 runner.py out/$TS $* > out/$TS/run.log 2>&1; echo \$? > out/$TS/exit) > /dev/null 2>&1 &"
echo "running on mac: ~/$REMOTE/out/$TS"

seen=0
while :; do
  sleep 4
  log="$(ssh "$HOST" "cat $REMOTE/out/$TS/run.log; [ -f $REMOTE/out/$TS/exit ] && echo __EXIT__" || true)"
  n="$(printf '%s\n' "$log" | grep -vc '^__EXIT__$' || true)"
  printf '%s\n' "$log" | grep -v '^__EXIT__$' | tail -n +"$((seen + 1))" | grep . || true
  seen="$n"
  printf '%s\n' "$log" | grep -q '^__EXIT__$' && break
done

mkdir -p "$BENCH/results/$TS"
rsync -a "$HOST:$REMOTE/out/$TS/" "$BENCH/results/$TS/"
[ "$(cat "$BENCH/results/$TS/exit")" = 0 ] || { echo "runner failed, see $BENCH/results/$TS/run.log" >&2; exit 1; }
sed -n '/^## Totals/,/^## Per site/p' "$BENCH/results/$TS/summary.md" | sed '$d'
echo "full: $BENCH/results/$TS/summary.md"
