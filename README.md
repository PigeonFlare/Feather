# Feather

Feather is an open-source Chrome extension for long articles, delayed galleries and costly offscreen animations. It also offers optional limits on speculative prerendering and an ad script filter. Feather runs on sites you approve and uses Chrome's own rendering and loading features. No desktop app, account, remote rules or telemetry.

[Performance and limitations](PERFORMANCE.md) · [How the engine works](docs/engine.md) · [Repeat the benchmarks](docs/bench.md) · [Development decisions](DEVELOPMENT.md)

## Install

1. Extract the extension ZIP into a permanent folder. From a source checkout, use the `extension` folder.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Pin Feather, visit an ordinary reading page and choose **Enable on this site**. Chrome may ask for permission for this exact scheme and host across all ports. Reload once for early media hints. Other sites remain off.

This is an unpacked preview. No Chrome Web Store approval is implied. For an existing unpacked installation, update the files in the same extension folder and click **Reload** on its card. Open the toolbar or Settings once after reinstalling or reloading the extension so it can restore any missing Chrome registrations. Then reload open pages. If upgrading from the Mac installer, see [retiring the helper](#retiring-the-helper) first.

## What to turn on

**Version 0.6.0 starts with only image hints selected.** All sites still require permission. Older rendering choices are reset because previous versions preselected them. Review each site before enabling rendering again. Reload open pages after updating to clear old scripts.

**Offscreen rendering can hide text from scripts and other extensions that read `innerText`.** It can also affect CSS numbering. Feather checks for counters before rendering, but styles can change after the check. Leave this experiment off where text extraction or numbering matters. If you enable it, pause the page or disable the option and reload to recover.

| Situation | Setting |
|---|---|
| Long articles that resize as panels open | **Offscreen rendering** is experimental. Balanced waits for three width changes within 350 ms. |
| Rapid changes that happen in short bursts | **Boost** in Settings responds to the first change. It costs extra on isolated changes. |
| Galleries with reserved slots populated later | **Load images later** lets Chrome defer eligible distant images. Existing downloads cannot be undone. |
| Repeating, offscreen CSS decoration | **Pause distant decorations** is experimental and off by default. It can alter animation events. |
| Sites that prerender several heavy pages you rarely open | **Limit prerendering** trades slower link navigation for lower peak memory. Off by default. |
| Pages that run Google ad loaders | **Block ad loaders in this tab** is a separate opt-in. Review the scope below and reload. |
| Editors, interactive grids, video sites, quiet pages, ordinary scrolling | Leave off. On a mixed site, use **Always skip** to exclude a section such as `/mail`. |

**Enable only the part of a site that benefits**

When first enabling a site, choose **Enable only on /photos and its subpages** if the gallery is under `/photos`. The path shown depends on the current URL. Chrome still grants host access. Feather saves only that top-level section name and registers scripts for that section, its query variants and descendants. Other sections avoid the cost of loading Feather. Ad filtering is unavailable with this restriction. To change scope, turn the site off and enable it again. Reload when moving between sections inside a single-page app.

**Where Chrome takes over**

Sites start off. On enabled hosts, the image, rendering and animation options check for eligible content at document end and exits early on many apps, editors and short pages. Even this check has a cost. **Always skip** tells Chrome to omit the content scripts entirely on future visits to a named section and its subpages. The button is available for simple first path segments containing letters, underscores and hyphens. Confirming saves only that section name alongside the site locally. Other URL parts are discarded. Use **Restore Feather** on that section and reload to opt back in. For single-page apps, reload on the desired URL. Skipping also clears overlapping ad filters.

**Limit prerendering**

On sites you choose, this experimental option removes simple inline speculation rules in the document head that ask Chrome to prerender an immediate list of URLs. It runs at document start, before editing or playback protection. It leaves mixed rules, separate prefetch rules, HTTP headers and later additions alone. Sites can notice a missing rule. There may be no saving, and a link you follow may take longer to load. Reload after switching. **Pause page** cannot undo this action. Turn the option off, skip the section or pause all, then reload.

**Optional ad filtering**

On Chrome 145+ choose **Block ad loaders in this tab** on an enabled site without overlapping exclusions. Chrome requests the optional declarative rule permission and access to two script hosts, `pagead2.googlesyndication.com` and `securepubads.g.doubleclick.net`. The rules target third-party GETs to the AdSense and Publisher Tag loader paths. They apply to this tab on the chosen domain and subdomains, with matching initiators, until stopped or Chrome restarts. Other tabs are independent. They do not replace a full ad blocker.

Save your work before reloading. Blocking can break a page. Turn it off in the toolbar and reload to restore scripts. **Pause all** clears rules. **Settings → Clear filters and release extra access** also releases optional permissions except hosts separately enabled as sites. Automatic editing and playback protection reverses page changes only. It cannot restore blocked requests.

**Pause page** reverses image, rendering and animation changes for the current document until resume or reload. Editing, playback, fullscreen and picture-in-picture events can also put a page on hold. **Pause all** preserves choices and stops future injection. **Turn off for this site** removes the rule and asks Chrome to release access. Reload after disabling if a page still looks wrong. Save your work before reloading.

**Settings → Open the test page** runs an offline layout experiment. **Settings → Choose file** reads an uncompressed Chrome Performance JSON trace or CPU profile up to 32 MiB in a temporary worker. It ranks direct samples by extension ID. Check IDs in Developer mode, disable one optional add-on at a time and repeat the same task. Samples may include idle time and do not capture every indirect cost. Keep recordings private. Files never leave the device.

## Limits

Feather leaves garbage collection, tab lifetimes, codec selection and browser files to Chrome. The [collector experiment](PERFORMANCE.md#garbage-collection) runs only in disposable Chrome for Testing profiles. The site controls require activeTab, storage, scripting and optional site permissions. No debugger or native messaging permission ships.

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
mkdir -p build
FEATHER_ISOLATE=1 node bench/product.cjs 4 > build/product.json
node bench/report.cjs build/product.json
```

See [the benchmark guide](docs/bench.md) for macOS footprint measurement, the competitor comparison and additional checks. Submit a reproducible fixture with rollback coverage for changes affecting layout, interaction or loading. Never submit browsing records, profiles or credentials.

[MIT license](LICENSE)
