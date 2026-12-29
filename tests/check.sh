#!/bin/bash
# Run from a source checkout. NODE_PATH may point at external dev dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
for file in extension/*.js tests/*.cjs bench/*.cjs bench/lab/*.js bench/lab/*.cjs bench/fork/*.cjs; do node --check "$file"; done
bash -n bench/fork/build.sh
node --test bench/lab/engine.cjs
node tests/images.cjs
node tests/video.cjs
node tests/visibility.cjs
node tests/control.cjs
node tests/auto.cjs
node tests/field.cjs
node tests/calm.cjs
node tests/calm-lab.cjs
node tests/site-calm.cjs
node bench/readiness.cjs >/dev/null
node tests/extension.cjs
node tests/sections.cjs
node tests/semantics.cjs
node bench/filter.cjs 1 >/dev/null
echo "PASS optional ad filter, unrelated requests, site isolation and rollback"
node tests/motion.cjs
node tests/guards.cjs
node tests/package.cjs
echo 'Feather checks passed'
