# Feather 0.3 · Mac app and Chrome extension

**Measure Chrome in the standalone Mac app. Link the optional browser extension to optimize selected pages.** This is a development preview. It reduces repeated text layout work on some long reading pages and can defer large images when a site assigns their addresses late. It leaves every site alone until you enable that site.

[Older release, 0.1.0 (without desktop control)](https://github.com/PigeonFlare/Feather/releases/tag/v0.1.0) · [Setup and removal](docs/native.md) · [Native experiments and 0.3 results](NATIVE-RESULTS.md) · [0.2 benchmark](PERFORMANCE.md) · [Three-part development plan](DEVELOPMENT.md) · [Engine and safeguards](docs/engine.md) · [Benchmark design](docs/bench.md)

## Try it on a Mac

1. Open **Feather.app**. Click **Measure for 15s** to sample Chrome across profiles. Repeat the same task after changing one setting to see the difference. This works without an extension. For page changes choose **Setup → Install Feather** or **Repair** if upgrading. For an existing unpacked installation, click **Reload** on Feather in Chrome’s extensions page after repair. The preview is ad hoc signed for Intel and Apple silicon. It is not notarized. If macOS blocks it, use the source extension below or build a local copy.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**. Click **Show folder** in Feather’s setup screen. Drag the selected `extension` folder from Finder into the chooser and confirm it. This manual step remains until Chrome Web Store distribution.
3. For native control, turn on **Link the Feather Mac app** in extension settings. In the Mac app choose **Automatic**, **Balanced**, **Boost** or **Pause**. The link is optional. It keeps a small native process and an extension worker awake. Close the app when finished measuring. The selection survives closing the window.
4. Pin Feather from Chrome’s Extensions menu. Open **Settings → Open the test page** to run a local example without granting access to any site. Its immediate rendering experiment illustrates the mechanism, while the default website policy waits for repeated column-width changes.
5. On a normal reading site, open Feather and choose **Enable on this site**. Chrome may request host access. The permission covers that scheme and host on every port. Reload once for early media hints. Check the popup again for the page status.

**Extension alone, including Windows and Linux.** Keep the extracted source in a stable location. Load this project's `extension` folder using step 2. The independent Balanced and Boost profiles, optional motion experiment and local demo work without the desktop helper. The standalone dashboard and live link currently require macOS. See [companion setup](docs/native.md) for optional Windows and Linux Python installers. Those installers have fixture coverage only.

## New in 0.3

- **Boost without the Mac app** is in extension settings. On approved sites with rendering enabled, it reacts to the first change in reading width. Balanced remains the default. A linked Mac overrides the independent choice until you unlink it.
- **Pause page** restores the current document. Resume it in the popup or reload to start over. Editing, playing media, entering picture-in-picture or changing fullscreen state can pause the document automatically. Finish that activity before resuming. For permanent exceptions use **Turn off for this site**.
- **Analyze profile…** in the Mac app ranks direct CPU samples from extension scripts in a local, uncompressed Chrome Performance trace or CPU profile. [Profile instructions and limits](docs/native.md#investigate-an-expensive-extension) explain the results. No debugger access is required by Feather.
- The 15-second meter offers a next step based on CPU, memory, power and heat. It never changes another program’s priority or disables an extension.

## Pick a workload

- **A long document with a changing reading width.** Enable offscreen rendering. Balanced waits for repeated changes before applying layout hints to eligible distant blocks. On a quiet document the normal status is Adaptive.
- **A gallery that assigns images after building the page.** Enable media hints. The browser chooses when to load each image. Already fetched files stay fetched. If media hints are active, Feather gives them priority to avoid restarting downloads.
- **Animated decoration.** Optionally pause distant, infinite CSS paint loops on empty, hidden-from-accessibility elements. This experimental switch starts off. Some pages rely on animation timing.
- **Ordinary scrolling or a page that already performs well.** Leave it off. The observer and eligibility checks cost time and memory. The preview does not speed up arbitrary JavaScript, release live application state or guarantee savings on a specific website.

## Restore normal behavior

Use **Turn off for this site** to remove the saved rule and release requested site access, or **Pause all** to retain your list and stop optimizations. Preserve unsaved work before reloading a tab. A reload clears any leftover changes after a crash, extension update, permission revocation or abrupt uninstall. Pages opened while paused can need a reload after resuming. For complete removal delete Feather in Chrome and choose **Remove** in the setup app.

## What runs

`worker.js` registers a top-frame script only for authorized hosts. `page.js` reads local settings, `policy.js` chooses whether to act and `engine.js` owns reversible hints. No browser file edits, remote rule downloads, script blocking, tracking, account or telemetry. The optional helper returns one snapshot or streams mode changes while Desktop control is linked. It cannot report per-tab RAM savings. Site choices remain in this Chrome profile. Opening a page with or without hints can change its request timing.

## Verify from source

Use Node 20+, Python 3.10+ and a POSIX shell. macOS packaging requires the Apple build tools. The extension has no runtime package dependencies. The test browser uses disposable profiles. These commands install test dependencies outside the source directory.

```sh
deps="$(mktemp -d)"
npm install --prefix "$deps" --no-audit --no-fund playwright-core@1.66.1 pngjs@7.0.0
node "$deps/node_modules/playwright-core/cli.js" install chromium --no-shell
export NODE_PATH="$deps/node_modules"
bash tests/check.sh "$deps/build"
# Paired, full-product comparison using a local v0.1.0 tag or FEATHER_RELEASE_DIR
bash bench/compare.sh "$deps/runs" 4
node bench/tune.cjs 5 > "$deps/thresholds.json"
node bench/run.cjs 6 --adaptive > "$deps/adaptive.json"
node bench/media.cjs 4 --adaptive > "$deps/media-adaptive.json"
```

On macOS the check script builds the universal app in the specified directory and validates its signature, registration, framing and a live message in an isolated Chrome for Testing profile. The large-image experiment creates 116 MB of synthetic JPEGs in memory and needs additional working memory for the test browser. The public-page smoke test is separate and makes real web requests only when invoked with `node tests/public-smoke.cjs --online`.

## Contributing

Submit a minimal local fixture, the affected Chrome version, an A/B test and a rollback test. Do not submit private URLs, user content, tokens, dumps or cookies. Never commit a signing key. Review the release gates in [the plan](DEVELOPMENT.md) before widening any site permission or behavior.

[MIT license](LICENSE)
