# Feather 0.1.0

**A local, opt-in companion for desktop Google Chrome.** This is a development preview. It reduces repeated text layout work on some long reading pages and can defer large images when a site assigns their addresses late. It leaves every site alone until you enable that site.

[Download the 0.1.0 preview](https://github.com/PigeonFlare/Feather/releases/tag/v0.1.0) · [Setup and removal](docs/native.md) · [What worked and what got slower](RESULTS.md) · [Three-part development plan](DEVELOPMENT.md) · [Engine and safeguards](docs/engine.md) · [Benchmark design](docs/bench.md)

## Try it on a Mac

1. Open **Feather Setup.app** from the Mac archive. Choose **Install Feather**. Keep the setup app for repair and removal. The preview is ad hoc signed for Intel and Apple silicon. It is not notarized. If macOS blocks it, use the source extension below or build a local copy.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**. Click **Show folder** in Feather Setup. Drag the selected `extension` folder from Finder into the chooser and confirm it. This manual step remains until Chrome Web Store distribution.
3. Pin Feather from Chrome’s Extensions menu. Open **Settings → Open the test page** to run a local example without granting access to any site. Its immediate rendering experiment illustrates the mechanism, while the shipped website policy waits for repeated column-width changes.
4. On a normal reading site, open Feather and choose **Enable on this site**. Chrome may request host access. The permission covers that scheme and host on every port. Reload once for early media hints. Check the popup again for the page status.

**Extension alone, including Windows and Linux.** Keep the extracted source in a stable location. Load this project's `extension` folder using step 2. All page optimizations and the local experiment work without the desktop helper. See [companion setup](docs/native.md) for optional Windows and Linux Python installers. Those installers have fixture coverage only.

## Pick a workload

- **A long document with a changing reading width.** Enable offscreen rendering. The policy waits for repeated changes before applying layout hints to eligible distant blocks. On a quiet document the normal status is Adaptive.
- **A gallery that assigns images after building the page.** Enable media hints. The browser chooses when to load each image. Already fetched files stay fetched. If media hints are active, Feather gives them priority to avoid restarting downloads.
- **Ordinary scrolling or a page that already performs well.** Leave it off. The observer and eligibility checks cost time and memory. The preview does not speed up arbitrary JavaScript, release live application state or guarantee savings on a specific website.

## Restore normal behavior

Use **Turn off for this site** to remove the saved rule and release requested site access, or **Pause all** to retain your list and stop optimizations. Preserve unsaved work before reloading a tab. A reload clears any leftover changes after a crash, extension update, permission revocation or abrupt uninstall. Pages opened while paused can need a reload after resuming. For complete removal delete Feather in Chrome and choose **Remove** in the setup app.

## What runs

`worker.js` registers a top-frame script only for authorized hosts. `page.js` reads local settings, `policy.js` chooses whether to act and `engine.js` owns reversible hints. No permanent native process, browser file edits, remote rule downloads, script blocking, tracking, account or telemetry. The optional helper responds only to a snapshot request from the extension. It cannot report per-tab RAM savings. Site choices remain in this Chrome profile. Opening a page with or without hints can change its request timing.

## Verify from source

Use Node 20+, Python 3.10+ and a POSIX shell. macOS packaging requires the Apple build tools. The extension has no runtime package dependencies. The test browser uses disposable profiles. These commands install test dependencies outside the source directory.

```sh
deps="$(mktemp -d)"
npm install --prefix "$deps" --no-audit --no-fund playwright-core@1.66.1 pngjs@7.0.0
node "$deps/node_modules/playwright-core/cli.js" install chromium --no-shell
export NODE_PATH="$deps/node_modules"
bash tests/check.sh "$deps/build"
node bench/run.cjs 6 --adaptive > "$deps/adaptive.json"
node bench/media.cjs 4 --adaptive > "$deps/media-adaptive.json"
```

On macOS the check script builds the universal app in the specified directory and validates its signature, registration, framing and a live message in an isolated Chrome for Testing profile. The large-image experiment creates 116 MB of synthetic JPEGs in memory and needs additional working memory for the test browser. The public-page smoke test is separate and makes real web requests only when invoked with `node tests/public-smoke.cjs --online`.

## Contributing

Submit a minimal local fixture, the affected Chrome version, an A/B test and a rollback test. Do not submit private URLs, user content, tokens, dumps or cookies. Never commit a signing key. Review the release gates in [the plan](DEVELOPMENT.md) before widening any site permission or behavior.

[MIT license](LICENSE)
