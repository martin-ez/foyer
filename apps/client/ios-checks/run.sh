#!/bin/sh
# Runs the Maestro flows in ios-checks/, or the ones given, on the booted iPad simulator,
# and copies the screenshots they take into ios-checks/screenshots/. The app must be installed
# there, and the local backend and Expo's development server running.
set -eu
cd "$(dirname "$0")/.."

backend="${EXPO_PUBLIC_BACKEND_URL:-http://localhost:8787}"
expo_server="http://localhost:${RCT_METRO_PORT:-8081}"

fail() {
  echo "$1" >&2
  echo "apps/client/ios-checks/README.md explains how to run the iPad app on the simulator." >&2
  exit 1
}

open_foyer_links_without_asking() {
  booted=$(xcrun simctl list devices booted | grep "iPad" | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
  for device in $booted; do
    xcrun simctl spawn "$device" defaults write com.apple.launchservices.schemeapproval \
      "com.apple.CoreSimulator.CoreSimulatorBridge-->foyer" -string io.github.martin-ez.foyer
  done
}

ipados_of_the_simulator() {
  device=booted
  while [ $# -gt 1 ]; do
    if [ "$1" = --device ]; then device="$2"; fi
    shift
  done
  xcrun simctl getenv "$device" SIMULATOR_RUNTIME_VERSION
}

xcrun simctl list devices booted | grep -q "iPad" || fail "No iPad simulator is booted."
curl -s -o /dev/null --max-time 5 "$backend" ||
  fail "The local backend doesn't answer at $backend."
curl -s -o /dev/null --max-time 5 "$expo_server/status" ||
  fail "Expo's development server doesn't answer at $expo_server."

open_foyer_links_without_asking

rm -rf ios-checks/results ios-checks/screenshots
[ $# -gt 0 ] || set -- ios-checks
ipados=$(ipados_of_the_simulator "$@")
status=0
moves="${TMPDIR:-/tmp}/moves-$(date +%s).mov"
booted=$(xcrun simctl list devices booted | grep "iPad" | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/' | head -1)
xcrun simctl io "$booted" recordVideo --codec h264 --force "$moves" &
recording=$!
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  maestro test --test-output-dir ios-checks/results \
  -e BACKEND="$backend" -e EXPO_SERVER="$expo_server" -e IPADOS="$ipados" "$@" || status=$?
kill -INT "$recording" && wait "$recording" || true
mkdir -p ios-checks/screenshots
cp "$moves" ios-checks/screenshots/ || true
find ios-checks/results -path "*/takeScreenshot/*.png" -exec cp {} ios-checks/screenshots/ \;
exit "$status"
