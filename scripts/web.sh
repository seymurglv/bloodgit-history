#!/bin/sh
# Compiles the interface, page.wasm, and what reads GitHub on a site without a server, engine.wasm: web.sh [FOLDER]
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
for name in page engine; do
    blood build "$name" --target wasm32-unknown-unknown --emit cdylib --opt z -o "${1:-web}/$name.wasm"
done
