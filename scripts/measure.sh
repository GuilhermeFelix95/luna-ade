#!/bin/sh
# Measures the budget of specs/arquitetura.md. Opens the app on this desktop.
set -eu
cd "$(dirname "$0")/.."
log=$(mktemp)
start=$(date +%s%3N)
LUNA_MEASURE=1 ./bin/luna >"$log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; rm -f "$log"' EXIT
sleep "${MEASURE_WAIT:-30}"

ready=$(sed -n 's/.*ready_unix_ms=\([0-9]*\).*/\1/p' "$log" | head -n1)
[ -n "$ready" ] || { echo "the UI never became ready:"; cat "$log"; exit 1; }

tree() {
  echo "$1"
  for child in $(pgrep -P "$1" || true); do tree "$child"; done
}
total=0
for p in $(tree "$pid"); do
  pss=$(awk '/^Pss:/ {print $2}' "/proc/$p/smaps_rollup" 2>/dev/null || echo 0)
  echo "  $(cat "/proc/$p/comm"): $((${pss:-0} / 1024)) MB"
  total=$((total + ${pss:-0}))
done
echo "package: $(($(stat -c %s bin/luna.deb) / 1024)) KB (limit 30720)"
echo "idle memory (PSS): $((total / 1024)) MB (limit 250)"
echo "startup: $((ready - start)) ms (limit 1000)"
