#!/bin/sh
# Runs the Maestro flow of typing, or the ones given, on the running Android emulator, or the one
# ANDROID_SERIAL names, and copies the screenshots they take into android-checks/screenshots/. The
# app must be installed there, and the local backend and Expo's development server running.
set -eu
cd "$(dirname "$0")/.."

backend="${EXPO_PUBLIC_BACKEND_URL:-http://localhost:8787}"
expo_server="http://localhost:${RCT_METRO_PORT:-8081}"
app=io.github.martin_ez.foyer
PATH="$PATH:${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools"

fail() {
  echo "$1" >&2
  echo "apps/client/android-checks/README.md explains how to run the app on the emulator." >&2
  exit 1
}

have_this_computer_answer_at_localhost() {
  for address in "$backend" "$expo_server"; do
    port="${address##*:}"
    adb reverse "tcp:$port" "tcp:$port" > /dev/null
  done
}

keep_chrome_from_welcoming_anyone() {
  adb shell "echo 'chrome --disable-fre --no-first-run' > /data/local/tmp/chrome-command-line"
  adb shell am set-debug-app --persistent com.android.chrome
}

show_the_keyboard() {
  adb shell settings put secure show_ime_with_hard_keyboard 1
}

command -v adb > /dev/null || fail "adb isn't where ANDROID_HOME says."
emulators=$(adb devices | sed -n 's/^\(emulator-[0-9]*\)[[:space:]]*device$/\1/p')
ANDROID_SERIAL=$(echo "$emulators" | grep -x "${ANDROID_SERIAL:-emulator-.*}" | head -1)
export ANDROID_SERIAL
[ -n "$ANDROID_SERIAL" ] || fail "No Android emulator is running."
adb shell pm path "$app" > /dev/null || fail "The app isn't installed on the emulator."
curl -s -o /dev/null --max-time 5 "$backend" ||
  fail "The local backend doesn't answer at $backend."
curl -s -o /dev/null --max-time 5 "$expo_server/status" ||
  fail "Expo's development server doesn't answer at $expo_server."

have_this_computer_answer_at_localhost
keep_chrome_from_welcoming_anyone
show_the_keyboard

rm -rf android-checks/results android-checks/screenshots
[ $# -gt 0 ] || set -- ios-checks/typing.yaml
status=0
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  maestro --device "$ANDROID_SERIAL" test --test-output-dir android-checks/results \
  -e APP_ID="$app" -e BACKEND="$backend" -e EXPO_SERVER="$expo_server" "$@" || status=$?
mkdir -p android-checks/screenshots
find android-checks/results -path "*/takeScreenshot/*.png" -exec cp {} android-checks/screenshots/ \;
exit "$status"
