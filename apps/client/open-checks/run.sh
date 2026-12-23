#!/bin/sh
# Exports the web app as deploys do, then runs the open checks on it, passing its arguments on to
# Playwright. With OPEN_AGAINST set to a commit, such as origin/main, it also installs and exports
# that commit in a temporary folder, for the checks to compare this checkout with.
set -eu
cd "$(dirname "$0")/.."
export EXPO_NO_TELEMETRY=1 WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false

export_this_checkout() {
  expo export --platform web --output-dir open-checks/export &&
    node scripts/write-service-worker.mjs open-checks/export
}

export_commit() {
  git -C "$(git rev-parse --show-toplevel)" archive "$1" | tar -x -C "$2" &&
    cd "$2" && pnpm install --frozen-lockfile && pnpm --filter @foyer/client export-web
}

if [ -z "${OPEN_AGAINST:-}" ]; then
  export_this_checkout
else
  commit=$(git rev-parse --verify --quiet "$OPEN_AGAINST^{commit}") || {
    echo "OPEN_AGAINST is $OPEN_AGAINST, which isn't a commit here. Fetch it first." >&2
    exit 1
  }
  OPEN_AGAINST_CHECKOUT=$(mktemp -d)
  export OPEN_AGAINST_CHECKOUT
  trap 'rm -rf "$OPEN_AGAINST_CHECKOUT"' EXIT
  trap 'exit 1' INT TERM

  echo "Exporting this checkout, and $OPEN_AGAINST at $commit"
  log="$OPEN_AGAINST_CHECKOUT.log"
  (export_commit "$commit" "$OPEN_AGAINST_CHECKOUT") >"$log" 2>&1 &
  exported=0
  export_this_checkout || exported=1
  wait "$!" || { exported=1 && cat "$log" >&2; }
  rm -f "$log"
  [ "$exported" -eq 0 ] || exit 1
fi

playwright test --config playwright.open.config.ts "$@"
