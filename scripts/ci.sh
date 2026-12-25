#!/bin/sh
# Every check a change must pass. CI runs this file, and so can you.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"

blood pkg fetch
# Both packages: the site and the liquid.
blood check
blood lint src/*.blood liquid/src/*.blood | tee /dev/stderr | grep -q '^ok: 0 lint findings'
blood test
blood build bloodgit.main -o ./bloodgit-history

# The liquid also runs in the visitor's browser, and its build is tracked, so that the site needs no build step.
# Another version of clang writes other bytes, so only the one that built it can compare them.
if clang --version | grep -q 'clang version 18\.1\.3'; then
    fresh=$(mktemp)
    ./liquid/build.sh "$fresh"
    cmp "$fresh" web/liquid.wasm || { echo "web/liquid.wasm is out of date: run liquid/build.sh" >&2; exit 1; }
else
    echo "web/liquid.wasm not compared: this clang isn't 18.1.3"
fi
