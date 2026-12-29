# Feather engineering decisions

The extension has one job. Reduce avoidable work in active tabs while retaining the site's content and behavior. A workload must show an improvement under matched conditions and pass its compatibility controls before a feature is recommended. No general RAM or CPU claim is supported by the current results.

## Current design

1. Distribute only `extension/`. Chrome installs the extension, enforces optional host grants and matches sections. The settings worker handles user actions, installation and permission removal. No background page, polling or per-navigation worker is needed.
2. Do not change text containment. The retired layout engine and its tests are under `bench/lab/` to reproduce earlier results. They cannot run on customer pages.
3. Bound image hints in time and require affirmative opt-in. Avoid overwriting source attributes or calling media playback methods. Keep motion, preload and prerender limits independently selectable.
4. Save settings before updating registrations. Test popup closure, failed registration changes, revocation, migration and rollback. The extension should never require a second program or debugger access.
5. Compare memory distributions and the time of sampling. An extension worker may be present just after a settings change, and a small allocation can change Chrome's managed heap footprint by tens of MiB.

## Architecture evidence

Keep the distribution extension-only. The older companion trial measured the incremental cost of a connected helper on top of the extension. It never isolated an app-only treatment, and the small differences do not establish a speed ranking. The current options work through Chrome without a helper. No extra installation or continuing maintenance is justified by an identified incremental benefit so far.

A future native proposal needs a concrete independent capability. A fair comparison would run stock twice, installed but inactive, extension alone, app alone, and both. Charge helper CPU and footprint to the app arms, match the work actually completed, and compare cold setup, settled use and return to the tab separately. Record failures and timing even when a feature skips. If a feature needs extension APIs to operate, mark the app-only comparison unavailable. Avoid extrapolating hardware gains from a browser speed score.

## Competitor lessons

Store counts are approximate snapshots. Popularity motivated investigation and carries no performance guarantee.

| Product | Lesson and action |
|---|---|
| [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh) · 19M users | Let the browser match rules and keep background code dormant. Feather uses its own optional tab-scoped Chrome session rules for two ad loaders. Compare the [separate blocker arms](PERFORMANCE.md#filtering) on local stubs. Chrome handles requests without waking the settings worker. |
| [OneTab](https://chromewebstore.google.com/detail/onetab/chphlpgkkbolifaimnlloiipkdnihall) · 2M | Make scope and recovery obvious. Feather can pause a page, forget a site or pause everywhere. Its tests retain open documents and drafts. Closing tabs would change the workload. |
| [Auto Tab Discard](https://chromewebstore.google.com/detail/auto-tab-discard/jhnleheckmknfcgijgkadoemagpecfol) · 100K | Protect user activity and provide exceptions. An explicit section exclusion prevents future injection. Editing and playing media trigger DOM rollback. Returning to a tab cancels a pending laboratory collection. Feather never discards a tab. |
| [enhanced-h264ify](https://chromewebstore.google.com/detail/enhanced-h264ify/omkfmpieigblcllmkgbflkikinpkodlk) · 200K | Measure the actual device. A local H.264, VP9 and AV1 comparison offered no reason to force H.264 globally. |
| [ChatGPT Performance Long Chats](https://chromewebstore.google.com/detail/chatgpt-performance-long/mbnpogfcgjbhfbpelaidnnaodkhoehjd) | Its listing reports it retired its own optimization when the site changed. Respect page-owned containment and lazy loading. Avoid removing messages or patching app state. |

## What remains in the laboratory

- [Current GC tests](PERFORMANCE.md#garbage-collection) distinguish unreachable and live objects, natural collection, delayed expiry and a fast return. Similar heap sizes concealed very different collection costs. Do not grant debugger access or infer garbage from footprint alone.
- Blind process trimming, timer substitution, replacement scripts, global network rules and automatic tab disposal conflict with the compatibility goal. They are excluded design choices. No test result is claimed for them.

Before a public release, test signed-in interactions with consent, additional devices and operating systems, real battery drain, long sessions, accessibility navigation and platform-specific video decoding. Preserve reversible controls and report regressions alongside any improvement.
