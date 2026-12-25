#!/bin/sh
# Installs the pinned Blood compiler into ~/.blood. Does nothing if it is already there.
# The installer is checked against the hash below; it then checks the compiler's own SHA-256.
set -eu

version=0.0.22
installer_sha256=1ea6e84a721766502bac2cdcb22c96eb5157e161f321ef13d95f656d68ffc6cd

if [ -x "$HOME/.blood/toolchains/v$version/blood" ]; then
    echo "Blood $version is already installed"
    exit 0
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL --retry 3 -o "$tmp/install.sh" \
    "https://raw.githubusercontent.com/anomalyco/blood/v$version/tools/install/install.sh"
if command -v sha256sum >/dev/null; then
    echo "$installer_sha256  $tmp/install.sh" | sha256sum -c - >/dev/null
else
    echo "$installer_sha256  $tmp/install.sh" | shasum -a 256 -c - >/dev/null
fi
sh "$tmp/install.sh" --version "$version"
