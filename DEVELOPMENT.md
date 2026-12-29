# Feather engineering decisions

The extension has one job. Reduce avoidable work in active tabs while retaining the site's content and behavior. A workload must show an improvement under matched conditions and pass its compatibility controls before a feature is recommended. No general RAM or CPU claim is supported by the current results.

## What survived the experiments

1. Chrome matches the approved sites. The extension registers its scripts once per group and does not need a permanent connection or a per-navigation worker. Only sites with the animation switch enabled receive motion code at navigation. The current tab also gets the script when the user enables it. Reload other open documents to pick up a newly added module.
2. The document engine owns reversible changes. Rendering, delayed loading and decorative animation control remain independent. Balanced now waits for three quick changes to protect pairs that end immediately. Boost remains available. The observer also tracks the first article inside the layout container. A batch counts once.
3. A local file worker replaces the native CPU profile reader. It handles independent trace chunks by profile and process ID. No browsing history or profile file is saved. The desktop monitor and installers were removed from this branch. The [0.3 application](https://github.com/PigeonFlare/Feather/tree/1a95a5c2886a4cdb7f7c564641a9febd2e033338) remains recoverable.

4. Extension views serialize configuration changes with Web Locks and repair registrations when opened. Chrome handles navigation. Site permissions stay optional. No ad filter is installed until the user opts in. The toolbar, site removal and Settings can clear matching rules. See [activation and permission details](docs/engine.md).

5. Version 0.6.0 makes images the only preselected option. Rendering requires a fresh decision on upgrade, including for Boost users. The counter guard cannot make skipped text readable to scripts. Keep disarming on interaction and navigation. Never override native text getters.
6. The optional early registration avoids some speculative renderers. The tradeoff includes a visible DOM change and slower subsequent navigation. Keep this independent of ordinary image grants. Never infer saved memory from total browser footprint without an inactive extension control.

## Competitor lessons

Store counts are approximate snapshots. Popularity motivated investigation and carries no performance guarantee.

| Product | Lesson and action |
|---|---|
| [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh) · 19M users | Let the browser match rules and keep background code dormant. Feather uses its own optional tab-scoped Chrome session rules for two ad loaders. Compare the [separate blocker arms](PERFORMANCE.md#filtering) on local stubs. The extension has no background service worker. |
| [OneTab](https://chromewebstore.google.com/detail/onetab/chphlpgkkbolifaimnlloiipkdnihall) · 2M | Make scope and recovery obvious. Feather can pause a page, forget a site or pause everywhere. Its tests retain open documents and drafts. Closing tabs would change the workload. |
| [Auto Tab Discard](https://chromewebstore.google.com/detail/auto-tab-discard/jhnleheckmknfcgijgkadoemagpecfol) · 100K | Protect user activity and provide exceptions. An explicit section exclusion prevents future injection. Editing and playing media trigger DOM rollback. Returning to a tab cancels a pending laboratory collection. Feather never discards a tab. |
| [enhanced-h264ify](https://chromewebstore.google.com/detail/enhanced-h264ify/omkfmpieigblcllmkgbflkikinpkodlk) · 200K | Measure the actual device. A local H.264, VP9 and AV1 comparison offered no reason to force H.264 globally. |
| [ChatGPT Performance Long Chats](https://chromewebstore.google.com/detail/chatgpt-performance-long/mbnpogfcgjbhfbpelaidnnaodkhoehjd) | Its listing reports it retired its own optimization when the site changed. Respect page-owned containment and lazy loading. Avoid removing messages or patching app state. |

## What remains in the laboratory

- [Previous native results](https://github.com/PigeonFlare/Feather/blob/1a95a5c2886a4cdb7f7c564641a9febd2e033338/NATIVE-RESULTS.md) cover scheduling, raster threads, memory pressure, battery and size modes, V8 heap caps, CPU sampling, real native messages and workload competition. Linked Boost did not outperform the independent setting consistently. The compiled-default patches were checked at source level only. The full Chromium fork was never built.
- [Earlier desktop and layout iterations](https://github.com/PigeonFlare/Feather/blob/1a95a5c2886a4cdb7f7c564641a9febd2e033338/PERFORMANCE.md) retain negative results and the underlying versioned data. [Original plan](https://github.com/PigeonFlare/Feather/blob/1a95a5c2886a4cdb7f7c564641a9febd2e033338/DEVELOPMENT.md).
- [Current GC tests](PERFORMANCE.md#garbage-collection) distinguish unreachable and live objects, natural collection, delayed expiry and a fast return. Similar heap sizes concealed very different collection costs. Do not grant debugger access or infer garbage from footprint alone.
- Blind process trimming, timer substitution, replacement scripts, global network rules and automatic tab disposal conflict with the compatibility goal. They are excluded design choices. No test result is claimed for them.

Before a public release, test signed-in interactions with consent, additional devices and operating systems, real battery drain, long sessions, accessibility navigation and platform-specific video decoding. Preserve reversible controls and report regressions alongside any improvement.
