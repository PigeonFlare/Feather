#!/bin/bash
# Run from a source checkout. NODE_PATH may point at external dev dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
for file in extension/*.js tests/*.cjs bench/*.cjs; do node --check "$file"; done
node --test tests/engine.cjs
node tests/extension.cjs
node tests/motion.cjs
python3 -B tests/native_portable.py
if [[ $(uname -s) == Darwin ]]; then
  out=${1:-build}
  bash native/build-macos.sh "$out"
  app="$out/Feather.app"
  python3 -B tests/native_macos.py "$app"
  python3 -B tests/profile.py
  node tests/bridge.cjs "$app"
  node tests/control.cjs "$app"
  diff -rq extension "$app/Contents/Resources/extension"
fi
echo 'Feather checks passed'
