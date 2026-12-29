> Historical 0.1.0 document. See the [0.2 full-product benchmarks and desktop changes](PERFORMANCE.md) for current behavior.

# Feather development plan

## Decision and acceptance criteria

A person reading a long article or scrolling a feed should get the same text, interactions and media quality as in stock Chrome, with less rendering work and fewer eagerly loaded resources. Optimize the foreground document first. Keep official Chrome, its update channel, accounts, profile, extensions and sandbox intact. This project targets a companion, not a Chromium distribution.

Give correctness a veto. Keep every site off until the user selects its host and scheme. A matching site is permission to try a rule, never a reason to force a change. Skip ambiguous layouts. Leave the document usable with the helper missing, internet offline or an unsupported page open. One click must allow a return to original behavior. No page text, cookies, browsing logs or URLs should enter the native component. Do not send reports or telemetry. MIT license.

## Three concurrent assignments

The following lanes share a contract before code changes. Each lane can test in isolation using fixtures or a stub. Integration waits for all three gates.

| Part | Owner and scope | First checkpoint | Integration gate |
|---|---|---|---|
| 1 | Astra 6.3 High · page engine | Agree on static article, feed, media and negative fixtures with part 3 | Synchronous start, stop and status. Test layout and eligibility, retain page-owned changes and prove reversal. |
| 2 | Astra 6.3 High · native companion and setup | Freeze protocol v1 and the unpacked ID. Stub the extension directory. | Build, install into temporary user scope, test valid and invalid messages, repair, upgrade and remove without changing the real Chrome profile. |
| 3 | Astra 6.3 High · measurements and compatibility | Serve local fixtures and record matched control runs while the engine is built | Compare equal viewport, motion and interactions under the same browser version. Fail on compatibility regressions. Record raw data even when savings are absent. |

Integration work by the lead runs alongside all lanes. Supply the extension identity, UI, site grant flow, policy state and bridge. Verify the actual unpacked extension in a disposable browser, then package from the exact tested tree. Ship the plan, reproducible commands, source, measurements and known limits together. If a check fails, repair in the owning lane, rerun affected tests and repeat final gates after integration.

### Part 1 · Active document

1. Match only the main frame on explicitly chosen HTTP(S) hosts. Start early on later navigations. Guard documents with editors, app shells, interactive regions and ambiguous geometry. Prefer zero changes to breaking a site.
2. Reduce style, layout and paint work by allowing the browser to skip distant independent text blocks. Preserve intrinsic dimensions. Avoid deleting content, virtualizing application state or patching framework internals. Do not claim that retaining a DOM releases its JavaScript memory.
3. Try browser-native lazy loading for suitable distant images and embeds. Respect author choices and existing work in flight. A deferred resource saves work only until it is needed. Preserve full resolution and restore normal loading on approach. No script blocking, codec forcing, broad ad filter or process trimming.
4. Budget observation overhead. Stop on conflicts and undo only changes still owned by the engine. Support independent toggles, disable on one site, pause everywhere and a clear explanation when nothing qualifies. Keep runtime decisions local.
5. Next profiles to evaluate are long-form documentation and static news archives. Treat video, social feeds, editors, email, calls and AI chat as high-risk. Require representative repeatable fixtures and live smoke tests before claiming support for named sites. Every specialized rule needs its own revision, selectors, prerequisites, baseline, conflicts, owner, disable switch and expiry review.

### Part 2 · Native companion and distribution

1. Use an on-demand native messaging host with a single extension origin and a bounded one-shot protocol. Request version 1, type snapshot, without page information. Return platform, total physical memory, pressure, low-power state when available and an optional browser-wide estimate. Display unavailable metrics honestly. Never equate process RSS with active-tab savings.
2. Start with macOS on the available build host. Provide one local setup app with install, repair and removal. Register only the per-user messaging manifest and stage the extension at a stable path. No managed-browser policies, flags, remote debugging for users, system tuning, startup daemon or silent profile modifications. Test staged installation and uninstall using a disposable prefix.
3. For public release, obtain a stable store identity, set it in both packages and verify native origin isolation again. Publish the extension through Chrome Web Store review, sign and notarize Mac distribution, use a signed Windows installer with per-user host registration, and verify clean install, updates, rollback and uninstall on each supported OS. Release Linux packages after verifying the browser-specific manifest paths. The store flow still requires user approval.
4. Keep extension-only operation available. Require a separate measured gain before introducing persistent monitoring, automatic power policies or any native service. An advisory low-power hint must never override an exception. Future automatic updates require authenticated artifacts, staged rollout and rollback. No remotely executable website rules.

### Part 3 · Evidence before promotion

1. Establish the control using the same browser, session conditions, viewport and workload. Alternate order and report medians and raw trials. Exercise stationary reading, scrolling, layout changes, navigation, input and late content. Check the untreated case and an eligible case. Run guard tests independently from timing tests.
2. Distinguish main-thread task time, total CPU, JS heap, process resident memory, physical footprint, decoded images, transferred bytes and deferred requests. Report only what was measured. Include extension and native overhead when testing the whole product. Never use a hidden tab, forced garbage collection or a lower working-set reading alone as proof.
3. Expand release runs to stock Chrome, Memory Saver at Maximum, uBlock Origin Lite, both combined, and both plus Feather. Compare active use with backgrounds fixed. Verify equal content, cache state, accessibility tree, tab order, copy, in-page find, anchors, print, scroll restoration, sticky UI, forms, authentication, video, screen share and unsaved edits. Repeat on macOS, Windows and Linux, low- and high-memory devices, AC and battery.
4. Pre-register the public performance target of 15% lower median active CPU time and 15% lower median physical footprint across representative eligible workloads versus the strongest baseline. Also report all-page results and tail regressions. Require at least ten paired trials per case on each release machine, with confidence intervals, at most 5% worse p95 interaction latency, and no unresolved functional regression. Goals are hypotheses. Local fixture wins alone do not qualify.
5. Keep a kill switch for every profile. When a site implements the same optimization or a differential test fails, disable the profile in a reviewed release. Capture failures in anonymized minimal fixtures. Any lost edit, authentication failure, missing content, unexpected permission or severe slowdown blocks promotion.

## Product lessons and design decisions

Public adoption is evidence for parts of this experience. Download counts do not establish that an optimizer works. Test each mechanism against a control. These are independent implementations.

| Precedent | Product choice | Test or constraint |
|---|---|---|
| [Chrome Memory Saver and Energy Saver](https://support.google.com/chrome/answer/12929150?hl=en) | Keep stock policies intact. Work on the document being used. | Never discard a tab or equate background throttling with active-page savings. |
| [Opera GX Control](https://www.opera.com/gx/features/gx-control) | Use simple controls and a visible status for everyday users. | Show system pressure separately from page hints. Avoid hard caps that can make input slower. |
| [Firemin and Chromin](https://rizonesoft.com/downloads/firemin/) | Offer a small companion that works with the installed browser. | Do not trim working sets. Recheck CPU, latency and resident memory after revisiting content. |
| [AdGuard Assistant](https://github.com/AdguardTeam/BrowserAssistant) | Keep site controls close to the current page. Put OS measurements in a separate host. | Test missing host, narrow origin grants, one-click site removal, global pause and repair. |
| [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh) | Avoid unnecessary work before it begins. Use native browser hints with small reviewed rules. | Stay compatible with blockers. Measure the added benefit over one already installed. Never install a second filter engine by default. |
| [h264ify](https://chromewebstore.google.com/detail/h264ify/aleakchihdccplidncghkekgioiakgal) | Study narrow hardware-dependent improvements. | A future video experiment must verify hardware decode, identical quality, dropped frames and energy on the same device. No global codec override. |
| [Auto Tab Discard](https://chromewebstore.google.com/detail/auto-tab-discard-suspend/jhnleheckmknfcgijgkadoemagpecfol) and [OneTab](https://chromewebstore.google.com/publisher/onetab-ltd/uaf53ad2eac97a641f56f9e2c761172b1) | Protect work and offer an understandable way back. | Neither save nor close tabs. Leave tab recovery to Chrome. Test that forms and drafts survive. |
| [Web Boost](https://chromewebstore.google.com/detail/tab-suspender-memory-save/pafkkbjmpnfkdkkhldbbnggnmpbbhkmf) | Make one product serve several distinct workloads. | Measure each feature in isolation. Do not add peak percentages from different tests. |
| [ChatGPT Performance Long Chats](https://chromewebstore.google.com/detail/chatgpt-performance-long/mbnpogfcgjbhfbpelaidnnaodkhoehjd) | Retire rules that a site supersedes. | Revalidate after updates, deny unknown layouts and remove obsolete profiles. |

## Integration decisions after testing

The first benchmark found that immediate rendering hints caused a large relative overhead on an ordinary short scroll. Part 1's raw mechanism remains isolated in `engine.js`. The shipped policy in `policy.js` waits for evidence of repeated layout work. The resize observer watches a single reading column. Three width changes of at least two pixels, no more than 1.4 seconds apart, trigger the safety scan. It stops looking after 64 callbacks. A page with active media hints keeps only those hints because switching policies could start the very downloads being deferred.

The media policy looks for pending images and sandboxed frames. Native lazy loading can help a gallery that fills image slots later. It cannot reclaim resources already downloaded by the parser. The controls are opt-in per scheme and hostname, across ports. Neither mode inspects field values, removes page content, reads history or attempts to compress a live JavaScript heap.

The Mac helper uses Swift and Objective-C. This keeps the preview small and allows universal builds with the installed Apple toolchain. It exits after one snapshot. It provides context, not process scheduling. The earlier always-running daemon, CDP controller, Chromium fork, broad network filtering and gaming presets remain outside the shipped preview. A separate maintained Chromium build would be required for allocator or V8 changes. The browser debugging protocol is used exclusively in isolated test automation.

## Release sequence and rollback

| Stage | Evidence required | Disposition |
|---|---|---|
| Local preview | Reproducible builds, local guard tests, disposable browser integration, opt-in profiles and rollback | Included. See [measured results](RESULTS.md). |
| Limited pilot | Signed distribution, explicit volunteers, paired real-site traces across Chrome versions, assistive technology and stateful tasks | Pending. Retire a rule immediately if typing, calls, navigation, media quality or form state regress. |
| Store beta | Permission review, privacy notice, signed platform builds, store-issued extension identity and approved native manifests | Pending. No enterprise auto-install or user-profile changes. |
| Broad release | Performance and compatibility thresholds above, clean upgrade matrix and anonymized optional problem reports | Pending. Report negative cases and keep the release opt-in until equivalence is demonstrated. |

Stop an incident by pausing all sites, removing the affected permission and reloading. Preserve the user's draft first. Reproduce with a local fixture, add it to the failing test suite, patch or remove the rule, then rerun the affected browser and installation gates. Never collect page text or credentials in a bug report.
