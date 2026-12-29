#!/bin/bash
# Dependencies must already be available. No external site, profile, or enrollment needed.
set -euo pipefail
cd "$(dirname "$0")/.."
node -e 'require("playwright-core")'
out=${1:-build/comparison}
pairs=${2:-4}
mkdir -p "$out"
out=$(cd "$out" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
baseline=${FEATHER_RELEASE_DIR:-}
if [[ -z "$baseline" ]]; then
    git rev-parse --verify 'v0.1.0^{commit}' >/dev/null || {
      echo 'Provide FEATHER_RELEASE_DIR pointing at an extracted release or use a checkout with the v0.1.0 tag.' >&2
      exit 1
    }
    git archive v0.1.0 extension | tar -x -C "$tmp"
    baseline="$tmp/extension"
fi
args=("$pairs" "$baseline")
if [[ "$(uname -s)" == Darwin ]]; then
    bash native/build-macos.sh "$tmp/mac"
    args+=("$tmp/mac/Feather.app")
fi
node bench/product.cjs "${args[@]}" > "$tmp/results.json"
dest="$out/run-$(date -u +%Y%m%dT%H%M%SZ)-$$.json"
cp "$tmp/results.json" "$dest"
echo "Saved $dest"
node bench/report.cjs "$dest" "${3:-}"
