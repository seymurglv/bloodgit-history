#!/bin/sh
# Every check a change must pass. CI runs this file, and so can you.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"

blood pkg fetch
# Every package: the site, the liquid, the interface and the two programs for the browser.
blood check
blood lint src/*.blood liquid/src/*.blood browser/src/*.blood page/src/*.blood engine/src/*.blood | tee /dev/stderr | grep -q '^ok: 0 lint findings'
blood test
blood build bloodgit.main -o ./bloodgit-history

# What runs in the browser is tracked, so that a site needs no compiler for WebAssembly, which Apple's clang lacks.
# Another version of clang writes other bytes, so only the one that built it can compare them.
if clang --version | grep -q 'clang version 18\.1\.3'; then
    fresh=$(mktemp -d)
    ./scripts/web.sh "$fresh"
    for name in page engine; do cmp "$fresh/$name.wasm" "web/$name.wasm" || { echo "web/$name.wasm is out of date: run scripts/web.sh" >&2; exit 1; }; done
else
    echo "web/*.wasm not compared: this clang isn't 18.1.3"
fi
