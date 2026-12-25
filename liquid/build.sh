#!/bin/sh
# Compiles the liquid to WebAssembly. usage: build.sh OUT, by default the file the site serves.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
blood build liquid --target wasm32-unknown-unknown --emit cdylib --opt 3 -o "${1:-../web/liquid.wasm}"
