#!/bin/bash
# Make the zip people download, from what is committed.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first, so the zip matches the project."; exit 1; }
mkdir -p dist
git archive --format=zip --prefix=daylevel/ -o dist/daylevel.zip HEAD
echo "Made dist/daylevel.zip ($(du -h dist/daylevel.zip | cut -f1 | tr -d ' '))"
