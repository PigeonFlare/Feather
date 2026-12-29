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
    git rev-parse --verify '638955f^{commit}' >/dev/null || {
      echo 'Provide FEATHER_RELEASE_DIR pointing at an extracted release or use a checkout with the 638955f commit.' >&2
      exit 1
    }
    git archive 638955f extension | tar -x -C "$tmp"
    baseline="$tmp/extension"
fi
args=("$pairs" "$baseline")
node bench/product.cjs "${args[@]}" > "$tmp/results.json"
dest="$out/run-$(date -u +%Y%m%dT%H%M%SZ)-$$.json"
cp "$tmp/results.json" "$dest"
echo "Saved $dest"
node bench/report.cjs "$dest" "${3:-}"
