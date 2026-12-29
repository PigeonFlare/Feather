# Feather

A small, open-source Chrome extension that reduces repeated layout work on selected pages. Feather runs on sites you approve and uses Chrome's own rendering and loading features. No desktop app, account, remote rules or telemetry.

[Performance and limitations](PERFORMANCE.md) · [How the engine works](docs/engine.md) · [Repeat the benchmarks](docs/bench.md) · [Development decisions](DEVELOPMENT.md)

## Install

1. Extract the extension ZIP into a permanent folder. From a source checkout, use the `extension` folder.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Pin Feather, visit an ordinary reading page and choose **Enable on this site**. Chrome may ask for permission for this exact scheme and host across all ports. Reload once for early media hints. Other sites remain off.

This is an unpacked preview. No Chrome Web Store approval is implied. For an existing unpacked installation, update the files in the same extension folder and click **Reload** on its card. Reload open pages after an update. If upgrading from the Mac installer, see [retiring the helper](#retiring-the-helper) first.

## What to turn on

| Situation | Setting |
|---|---|
| Long articles that resize as panels open | **Offscreen rendering**. Balanced waits for two width changes within 350 ms. |
| Rapid changes that happen in short bursts | **Boost** in Settings responds to the first change. It costs extra on isolated changes. |
| Galleries with reserved slots populated later | **Load media later** lets Chrome defer eligible distant images. Existing downloads cannot be undone. |
| Repeating, offscreen CSS decoration | **Pause distant decorations** is experimental and off by default. It can alter animation events. |
| Editors, video sites, quiet pages, ordinary scrolling | Leave Feather off unless you've measured a benefit. |

**Pause page** reverses changes for the current document until resume or reload. Editing, playback, fullscreen and picture-in-picture events can also put a page on hold. **Pause all** preserves choices and stops future injection. **Turn off for this site** removes the rule and asks Chrome to release access. Reload after disabling if a page still looks wrong. Save your work before reloading.

**Settings → Open the test page** runs an offline layout experiment. **Settings → Choose file** reads an uncompressed Chrome Performance JSON trace or CPU profile up to 32 MiB in a temporary worker. It ranks direct samples by extension ID. Check IDs in Developer mode, disable one optional add-on at a time and repeat the same task. Samples may include idle time and do not capture every indirect cost. Keep recordings private. Files never leave the device.

## Limits

Feather does not force garbage collection, discard tabs, replace codecs, intercept scripts, change browser flags or edit Chrome files. The [collector experiment](PERFORMANCE.md#garbage-collection) runs only in disposable Chrome for Testing profiles. The site controls require activeTab, storage, scripting and optional site permissions. No debugger or native messaging permission ships.

## Retiring the helper

If you previously installed through Feather for Mac, turn off the old link. If the extension folder is inside the helper's installation directory, make a separate permanent copy containing the new extension files before uninstalling. Note your site choices. Removing an unpacked extension can erase its settings. Remove the old unpacked extension from Chrome, then use **Setup → Remove** in the previous Mac app to unregister its helper. Install this version from its independent folder. If the old host was paused during an in-place upgrade, Feather preserves a global pause. The [previous application and removal instructions](https://github.com/PigeonFlare/Feather/blob/1a95a5c2886a4cdb7f7c564641a9febd2e033338/docs/native.md) remain in project history.

## Verify from source

Use Node 20+, a POSIX shell and the external test dependencies below. The shipped extension has no runtime dependencies. Tests use temporary profiles and loopback fixtures.

```sh
deps="$(mktemp -d)"
npm install --prefix "$deps" --no-audit --no-fund playwright-core@1.66.1 pngjs@7.0.0
node "$deps/node_modules/playwright-core/cli.js" install chromium --no-shell
export NODE_PATH="$deps/node_modules"
bash tests/check.sh
bash bench/compare.sh build/runs 4 bench/runs/product-0.4.json
```

See [the benchmark guide](docs/bench.md) for macOS footprint measurement, the competitor comparison and additional checks. Submit a reproducible fixture with rollback coverage for changes affecting layout, interaction or loading. Never submit browsing records, profiles or credentials.

[MIT license](LICENSE)
