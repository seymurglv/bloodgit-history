#!/bin/sh
# Compiles the interface, page.wasm, and what reads GitHub on a site without a server, engine.wasm: web.sh [FOLDER]
# The order of functions in a program depends on what its store went through, so these two get an empty store of their
# own. That way the same source gives the same bytes everywhere.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
store=$(mktemp -d)
for name in page engine; do
    blood build "$name" --db "$store/$name" --target wasm32-unknown-unknown --emit cdylib --opt z -o "${1:-web}/$name.wasm"
done
