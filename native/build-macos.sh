#!/bin/bash
# Usage: bash native/build-macos.sh DIRECTORY
set -euo pipefail
export COPYFILE_DISABLE=1
src=$(cd "$(dirname "$0")" && pwd)
ext="$src/../extension"
out=${1:?Specify an output directory}
mkdir -p "$out"
out=$(cd "$out" && pwd)
stage=$(mktemp -d "$out/.build.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
name='Feather.app'
app="$stage/$name"
bin="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$bin" "$resources"
cp -R "$ext" "$resources/extension"
find "$resources/extension" -name .DS_Store -delete
manifest="$resources/extension/manifest.json"
version=$(plutil -extract version raw -o - "$manifest")
id=$(plutil -extract key raw -o - "$manifest" | base64 -D | shasum -a 256 | cut -c1-32 | tr '0123456789abcdef' 'abcdefghijklmnop')
[[ "$id" == alkjknbhelnfomokompjbddfhbhiljdb ]] || { echo "Extension ID mismatch" >&2; exit 1; }
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>FeatherSetup</string>
<key>CFBundleIdentifier</key><string>app.feather.setup</string>
<key>CFBundleName</key><string>Feather</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>CFBundleIconFile</key><string>Feather.icns</string>
<key>FeatherExtensionID</key><string>$id</string>
<key>LSMinimumSystemVersion</key><string>12.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST

mkdir "$stage/Feather.iconset"
for size in 16 32 128 256 512; do
    for scale in 1 2; do
        suffix=""
        if [[ $scale == 2 ]]; then suffix="@2x"; fi
        sips -Z "$((size * scale))" "$ext/icons/1024.png" --out \
            "$stage/Feather.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
    done
done
iconutil -c icns -o "$resources/Feather.icns" "$stage/Feather.iconset"
clang -Wall -Wextra -Werror -Os -fobjc-arc -mmacosx-version-min=12.0 \
    -arch arm64 -arch x86_64 -framework Foundation \
    "-DFEATHER_ORIGIN=\"chrome-extension://$id/\"" "$src/Host.m" -o "$resources/feather-host"
for arch in arm64 x86_64; do
    clang -Os -Wall -Wextra -Werror -arch "$arch" -mmacosx-version-min=12.0 -c "$src/Meter.c" -o "$stage/$arch.o"
    swiftc -target "$arch-apple-macosx12.0" -Osize -whole-module-optimization \
        -import-objc-header "$src/Meter.h" "$src/Dashboard.swift" "$src/Profile.swift" "$stage/$arch.o" "$src/Install.swift" "$src/main.swift" -o "$stage/$arch"
done
lipo -create "$stage/arm64" "$stage/x86_64" -output "$bin/FeatherSetup"
codesign --force --sign - "$resources/feather-host"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
if [[ -e "$out/$name" ]]; then
    [[ ! -L "$out/$name" && "$(plutil -extract CFBundleIdentifier raw -o - "$out/$name/Contents/Info.plist")" == app.feather.setup ]] || exit 1
    mv "$out/$name" "$stage/previous.app"
fi
mv "$app" "$out/$name"
echo "Built $out/$name"
