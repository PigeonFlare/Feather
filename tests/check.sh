#!/bin/bash
# Run from a source checkout. NODE_PATH may point at external dev dependencies.
set -euo pipefail
cd "$(dirname "$0")/.."
for file in extension/*.js tests/*.cjs bench/*.cjs; do node --check "$file"; done
node --test tests/engine.cjs
node tests/extension.cjs
node tests/sections.cjs
node tests/semantics.cjs
node bench/filter.cjs 1 >/dev/null
echo "PASS optional ad filter, unrelated requests, site isolation and rollback"
node tests/motion.cjs
node tests/guards.cjs
node tests/package.cjs
echo 'Feather checks passed'
