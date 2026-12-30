# Feather for Chrome

[**Download Feather 0.11.0**](https://github.com/PigeonFlare/Feather/releases/download/v0.11.0/Feather-extension-0.11.0.zip) · [Release notes and checksum](https://github.com/PigeonFlare/Feather/releases/tag/v0.11.0) · [Privacy and permissions](PRIVACY.md)

Feather lets you pause distant decorative animations, defer gallery images, limit video buffering and reduce speculative page loading on sites you choose. It runs entirely in desktop Chrome 120 or newer. **All features start off.** No extra app or account is required.

Start with one site. Most pages in our [20-page study](docs/field.md) saw no benefit from Auto. Leaving it off elsewhere avoids extra work. Each option has tradeoffs, including delays to loading or playback.

## Install

1. Download the extension ZIP above and extract it to a permanent folder named `Feather`. Keep the folder after installation.
2. Open `chrome://extensions` in desktop Chrome. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open a regular web page. Choose Feather from the Extensions menu, select an option and enable it for a section or the site. Review the site access prompt. Reload the page to apply early options.

The GitHub download is an unsigned, unpacked extension. It is not listed on the Chrome Web Store. For a manual update, replace the contents of the same folder, click **Reload** on the extension card and refresh your tabs. To uninstall, click **Remove** on that card and reload open pages.

**From source** — Load the `extension` directory directly or run `python3 tools/package.py` to build the same ZIP and SHA-256 checksum under `release/`.

**Upgrading from before 0.7.0** resets old gallery preferences and retires text rendering and Boost. Earlier releases could hide text from scripts, affect numbering or leave an image-dependent page waiting. If these were your only options, the site entry is removed and Feather requests release of the unused host grant. Other explicit choices and their section restrictions remain.

## Updating from 0.10.0

**0.10.1 removes the experimental Cloudflare Calm button.** Its Resume control could disappear during editing. It could also override a playback rate the site had set to zero. Reload any tab that was held by 0.10.0 after upgrading. No site settings need to be reset. The [experiment and regression tests](docs/site-calm.md) remain available. The existing options for distant decorations and video preloading are unchanged.

## Auto

- **For one site or section**, select **Auto** in the toolbar, then choose the site or current section.
- **For automatic checks across HTTPS sites**, open **Settings → Auto on HTTPS sites**, approve Chrome’s access prompt and reload open tabs. This broader grant is optional. HTTP pages still require individual approval. Existing site and section rules take priority.
- **To opt out**, choose **Turn off for this site**. Under the broader mode this saves a local host exception. Restore it in Settings. Turn off the HTTPS switch to release that broad permission. A separate site rule can remain active with its own grant.

Auto checks once at document end. It looks for at least 32 distant decorative CSS loops or three distant eligible videos and leaves other content alone. These thresholds are estimates. Auto can miss content added later, and even a check that makes no changes costs CPU and memory. Auto acted on one of 20 signed-out pages in our [field study](docs/field.md). Adding Auto to uBlock Origin Lite and Memory Saver showed no reliable CPU or memory saving. Start with selected sites.

Auto replaces the individual page options. It never enables image deferral, ad filtering or prerender limits on its own. It does not save the pages it checks or send browsing data anywhere. The popup reports the current state when opened. Pause all stops future checks until resumed.

## What to turn on

| Situation | Setting and tradeoff |
|---|---|
| A gallery fills empty image slots after loading | **Give visible images priority** temporarily defers groups of distant images. It can delay a loading indicator for about two seconds. |
| Several unplayed videos below the fold | **Limit video preloading** is experimental. A video may take longer to start. Playing one clip can leave distant clips limited. Leave it off where buffering or media events are important. |
| Repeating offscreen decoration | **Pause distant decorations** is experimental and can alter animation timing. |
| Sites that prerender several heavy pages you rarely open | **Limit prerendering** trades slower link navigation for lower peak memory. |
| Pages that run Google ad loaders | **Block ad loaders in this tab** is a separate opt-in. Review the scope below and reload. |
| Ordinary reading, browsers with no matching workload, apps and editors | Leave Feather off. Even checking whether an option can help has a cost. |

**Enable only the part of a site that benefits**

When first enabling a site, choose **Enable only on /photos and its subpages** if the gallery is under `/photos`. The path shown depends on the current URL. Chrome still grants host access. Feather saves only that top-level section name and registers scripts for that section, its query variants and descendants. Other sections avoid the cost of loading Feather. Ad filtering is unavailable with this restriction. To change scope, turn the site off and enable it again. Reload when moving between sections inside a single-page app.

**Where Chrome takes over**

Sites start off. On enabled hosts, the image, video and animation options check for eligible content at document end and exit early on many apps, editors and short pages. Even this check has a cost. **Always skip** tells Chrome to omit the content scripts entirely on future visits to a named section and its subpages. The button is available for simple first path segments containing letters, underscores and hyphens. Confirming saves only that section name alongside the site locally. Matching is case-sensitive, so `/Mail` and `/mail` are distinct. Other URL parts are discarded. Use **Restore Feather** on that section and reload to opt back in. For single-page apps, reload on the desired URL. Skipping also clears overlapping ad filters.

**Limit prerendering**

On sites you choose, this experimental option removes simple inline speculation rules in the document head that ask Chrome to prerender an immediate list of URLs. It runs at document start, before editing or playback protection. It leaves mixed rules, separate prefetch rules, HTTP headers and later additions alone. Sites can notice a missing rule. There may be no saving, and a link you follow may take longer to load. Reload after switching. **Pause page** cannot undo this action. Turn the option off, skip the section or pause all, then reload.

**Optional ad filtering**

On Chrome 145+ choose **Block ad loaders in this tab** on an enabled site without overlapping exclusions. Chrome requests the optional declarative rule permission and access to two script hosts, `pagead2.googlesyndication.com` and `securepubads.g.doubleclick.net`. The rules target third-party GETs to the AdSense and Publisher Tag loader paths. They apply to this tab on the chosen domain and subdomains, with matching initiators, until stopped or Chrome restarts. Other tabs are independent. They do not replace a full ad blocker.

Save your work before reloading. Blocking can break a page. Turn it off in the toolbar and reload to restore scripts. **Pause all** clears rules. **Settings → Clear filters and release extra access** also releases optional permissions except hosts separately enabled as sites. Automatic editing and playback protection reverses page changes only. It cannot restore blocked requests.

**Pause page** reverses image, video and animation changes for the current document until resume or reload. Editing, playback, fullscreen and picture-in-picture events can also put a page on hold. **Pause all** preserves choices and stops future injection. **Turn off for this site** removes the rule and requests release of any separate host grant. An HTTPS-wide grant stays in place until turned off in Settings. Reload after disabling if a page still looks wrong. Save your work before reloading.

**Settings → Choose file** reads an uncompressed Chrome Performance JSON trace or CPU profile up to 32 MiB in a temporary worker. It ranks direct samples by extension ID. Check IDs in Developer mode, disable one optional add-on at a time and repeat the same task. Samples may include idle time and do not capture every indirect cost. Keep recordings private. Files never leave the device.

## Limits

Feather leaves garbage collection, tab lifetimes, codec selection and browser files to Chrome. The [collector experiment](PERFORMANCE.md#garbage-collection) runs only in disposable Chrome for Testing profiles. The site controls require activeTab, storage, scripting and optional site permissions. No debugger or native messaging permission ships.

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

[Performance and limitations](PERFORMANCE.md) · [How it works](docs/engine.md) · [Development decisions](DEVELOPMENT.md) · [Chrome setup](docs/setup.md) · [MIT license](LICENSE)
