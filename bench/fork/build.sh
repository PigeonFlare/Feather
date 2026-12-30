#!/bin/bash
# Run only in a dedicated, empty workspace. Requires full Xcode for macOS ARM64.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
: "${1:?Specify an empty scratch directory outside the Feather checkout}"
case "${2:-grace}" in
  stock) patch= ;;
  pressure) patch="$here/pressure.patch" ;;
  grace) patch="$here/grace.patch" ;;
  discard) patch="$here/discard.patch" ;;
  initial) patch="$here/experiment.patch" ;;
  *) echo "Use stock, pressure, grace, discard or initial" >&2; exit 2 ;;
esac
[[ "$(uname -sm)" == "Darwin arm64" ]]
xcodebuild -version
mkdir -p "$1"
root=$(cd "$1" && pwd)
if [ -n "$(ls -A "$root")" ]; then echo 'Choose an empty build directory.' >&2; exit 1; fi
cd "$root"
git init -q depot_tools
git -C depot_tools remote add origin https://chromium.googlesource.com/chromium/tools/depot_tools.git
git -C depot_tools fetch --no-tags --depth=1 origin e3c9f56cb18a39d0986507614bcd38d33d5aaeba
git -C depot_tools checkout --detach FETCH_HEAD
export PATH="$root/depot_tools:$PATH" DEPOT_TOOLS_UPDATE=0
"$root/depot_tools/ensure_bootstrap"
mkdir chromium
cd chromium
gclient config --name src --unmanaged https://chromium.googlesource.com/chromium/src.git
sed -i '' 's/"custom_vars": {},/"custom_vars": {"checkout_configuration":"small"},/' .gclient
git init -q src
cd src
git remote add origin https://chromium.googlesource.com/chromium/src.git
git fetch --no-tags --depth=1 origin d5259508ce2741a8a95a777bc5322901f84ffbf2
git checkout -b feather FETCH_HEAD
cd ..
gclient sync --no-history --nohooks --jobs 6
gclient runhooks
cd src
test "$(git rev-parse HEAD)" = d5259508ce2741a8a95a777bc5322901f84ffbf2
if [[ -n "$patch" ]]; then
  git apply --check "$patch"
  git apply "$patch"
  git apply -R --check "$patch"
fi
git diff --check -- chrome/browser/performance_manager/policies content/browser content/public/browser
mkdir -p out/Feather
cp "$here/args.gn" out/Feather/
gn gen out/Feather --fail-on-unused-args
# Each Blink bindings worker can start a Python pool of its own.
nice -n 10 autoninja -C out/Feather -j 3 third_party/blink/renderer/bindings:generate_bindings_all
nice -n 10 autoninja -C out/Feather -j "${JOBS:-8}" chrome
