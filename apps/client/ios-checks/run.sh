#!/bin/sh
# Runs the Maestro flows in ios-checks/, or the ones given, on the booted iPad simulator, and copies
# the screenshots they take into ios-checks/screenshots/. The app must be installed there, and the
# local backend and Expo's development server running.
set -eu
cd "$(dirname "$0")/.."

backend="${EXPO_PUBLIC_BACKEND_URL:-http://localhost:8787}"
expo_server="http://localhost:${RCT_METRO_PORT:-8081}"
todays_expo_server="http://localhost:${TODAYS_METRO_PORT:-8082}"
saved_token=$(sed -n 's/^RESTORE_TOKEN=//p' ../server/.dev.vars 2>/dev/null | tr -d "\"'") || true
restore_token="${RESTORE_TOKEN-$saved_token}"

fail() {
  echo "$1" >&2
  echo "docs/development.md explains how to run the iPad app on the simulator." >&2
  exit 1
}

open_foyer_links_without_asking() {
  booted=$(xcrun simctl list devices booted | grep "iPad" | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
  for device in $booted; do
    xcrun simctl spawn "$device" defaults write com.apple.launchservices.schemeapproval \
      "com.apple.CoreSimulator.CoreSimulatorBridge-->foyer" -string io.github.martin-ez.foyer
  done
}

xcrun simctl list devices booted | grep -q "iPad" || fail "No iPad simulator is booted."
curl -s -o /dev/null --max-time 5 "$backend" ||
  fail "The local backend doesn't answer at $backend."
curl -s -o /dev/null --max-time 5 "$expo_server/status" ||
  fail "Expo's development server doesn't answer at $expo_server."
case "$*" in
  *ios-checks/switch*)
    curl -s -o /dev/null --max-time 5 "$todays_expo_server/status" ||
      fail "Expo's development server for today's app doesn't answer at $todays_expo_server."
    [ -n "$restore_token" ] || fail "RESTORE_TOKEN isn't set in apps/server/.dev.vars."
    ;;
esac

open_foyer_links_without_asking

rm -rf ios-checks/results ios-checks/screenshots
[ $# -gt 0 ] || set -- ios-checks
status=0
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  maestro test --test-output-dir ios-checks/results \
  -e BACKEND="$backend" -e EXPO_SERVER="$expo_server" \
  -e TODAYS_EXPO_SERVER="$todays_expo_server" -e RESTORE_TOKEN="$restore_token" "$@" || status=$?
mkdir -p ios-checks/screenshots
find ios-checks/results -path "*/takeScreenshot/*.png" -exec cp {} ios-checks/screenshots/ \;
exit "$status"
