#!/bin/sh
# Exports the web app into web-export-checks/versions/: current/ as deploys do, and earlier/ without
# minifying, so every file has another name, standing in for the version a deploy replaces. Each
# gets its service worker, as deploys' exports do. The export checks' backend serves served/, which
# starts as a copy of current/.
set -eu
cd "$(dirname "$0")/.."
versions=web-export-checks/versions
rm -rf "$versions"
expo export --platform web --output-dir "$versions/current"
node scripts/write-service-worker.mjs "$versions/current"
expo export --platform web --no-minify --output-dir "$versions/earlier"
node scripts/write-service-worker.mjs "$versions/earlier"
cp -R "$versions/current" "$versions/served"
