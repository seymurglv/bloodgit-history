#!/bin/bash
# Compiles the site's program for a browser: engine.sh OUT.wasm
# Needs what a build of the server needs, `wasm-ld`, Node.js, and binaryen from npm.
set -euo pipefail
product=$(cd "$(dirname "$0")/.." && pwd)
out=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cache=${ENGINE_CACHE:-$HOME/.cache/bloodgit-history}
work=$cache/package
export PATH="$HOME/.blood/bin:$PATH"

# The server's modules without the program, the disk and curl. Of the liquid only the part for pictures is
# needed: the page has the rest as a program of its own.
mkdir -p "$work/src" "$work/liquid/src"
rm -f "$work"/src/*.blood "$work"/liquid/src/*.blood
cp "$product"/src/*.blood "$product/static/engine/src/engine.blood" "$work/src/"
cp "$product"/liquid/src/*.blood "$work/liquid/src/"
rm -f "$work"/src/*_tests.blood "$work"/src/{main,reader,store,curl}.blood
rm -f "$work"/liquid/src/*_tests.blood "$work/liquid/src/exports.blood"
cp "$product/static/engine/package.blood" "$product/package.lock" "$product/workspace.blood" "$work/"
cp "$product/liquid/package.blood" "$work/liquid/"
(cd "$work" && blood pkg fetch && blood build bloodgit-history --target wasm32-unknown-unknown --emit cdylib -o "$cache/engine.wasm")

# Asyncify lets the program's loop wait for the next question without blocking the browser.
[ -e "$cache/node_modules/.bin/wasm-opt" ] || npm i --prefix "$cache" --no-audit --no-fund --silent binaryen@123
node "$cache/node_modules/.bin/wasm-opt" "$cache/engine.wasm" -all --asyncify \
    --pass-arg=asyncify-imports@env.bh_next --strip-debug -O1 -o "$out"
