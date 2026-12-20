#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v node >/dev/null; then echo "Daylevel needs Node.js. Get it from https://nodejs.org, then open this file again."; read -r -p "Press Return to close."; exit 1; fi
node bin/daylevel.js || read -r -p "Press Return to close."
