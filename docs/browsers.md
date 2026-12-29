# Chrome and Firefox on the same Mac

**Process placement is a promising way to reduce memory in a browser engine. We found no reliable active-tab CPU win to ship in Feather.** The extension was absent from these tests. Chrome used less total memory in the controlled one- and eight-tab loads. Firefox showed lower incremental memory growth across those two runs. Neither result establishes which browser is lighter for a given user's normal session.

| Question | Result |
|---|---|
| Can an existing Chrome option cut memory? | Yes. Forced same-site sharing saved 26% on six loaded Wikipedia documents. |
| Should a launcher turn it on everywhere? | No. With seven busy same-site tabs, the worst foreground frame gap rose from 18 to 162 ms. |
| Could an engine keep the foreground separate? | A two-host simulation saved 19% after interaction while preserving foreground timing. Stress CPU rose and switching remains untested. |

[Reproduction commands](bench.md#chrome-and-firefox) · [Measurement method](#what-ran) · [Source experiment](#an-engine-experiment-outside-feather)

## One active reading tab

[One-tab data](../bench/runs/browser-one-mac.json) and [eight-tab data](../bench/runs/browser-eight-mac.json). All browser memory values are in MiB. The last two columns are milliseconds. The layout column covers the page's synchronous style, scroll and layout work. The process CPU column covers all observed processes during the task and a 250 ms tail.

| Browser and documents | Settled | After interaction | Process CPU | Layout |
|---|---:|---:|---:|---:|
| Chrome, one | 290 | 552 | 353 | 109 |
| Firefox, one | 837 | 780 | 394 | 93 |
| Chrome, eight | 552 | 821 | 370 | 106 |
| Firefox, eight | 933 | 941 | 584 | 92 |

Firefox spent less wall time in the page's synchronous layout section. It also added roughly 96 MiB between the one- and eight-document settled runs, compared with Chrome's 262 MiB. This is a difference between medians from separate launches. It does not estimate per-tab cost on other sites or show that Firefox eventually wins. Chrome used less total memory, and less task CPU, in both configurations. Firefox's higher residual idle activity and different headless frame rate limit cross-engine attribution. These results cannot establish a general ranking of desktop browsers.

## Changing Chrome's own allocation behavior

[Eight-document run](../bench/runs/browser-eight-mac.json). The active tab retained its text and draft in every completed case.

| Chrome allocation | Processes | Settled MiB | After interaction MiB | Task CPU ms | Worst frame gap under stress, ms |
|---|---:|---:|---:|---:|---:|
| Two controls | 19 | 552 | 821 | 370 | 17.6 |
| Set the four-frame threshold alone | 19 | 553 | 822 | 354 | 17.5 |
| Force one process per site where allowed | 12 | 414 | 739 | 370 | 162.0 |

The default controls differed by a median 2.3 MiB at rest. Forced reuse saved **24.9% at rest and 9.1% after interaction** using paired ratios. Its task CPU was effectively unchanged. Stress gaps over the three forced runs were 162.0, 162.0 and 161.9 ms. This is a poor global default for a tool whose first priority is an interactive active tab. Simply raising the threshold did not change the process count. We did not credit its small CPU difference to process reuse.

[Follow-up with loopback eligibility enabled](../bench/runs/browser-bounded-mac.json). After consulting the source, we changed only the lab launch policy to make bounded reuse applicable to the fixture. Two- and four-frame ceilings each reduced the total count from 19 to 18. They saved about 19–25 MiB at rest but showed no clear saving after interaction. Median worst gaps grew from 18.4 ms to 89.9 and 94.0 ms. A ceiling does not guarantee that Chrome fills each group to capacity.


### Keep the visible tab out of the shared pool

In a [two-host simulation](../bench/runs/browser-split-mac.json), the active page used 127.0.0.1 while the other seven identical documents used localhost on the same server. Both controls used that same host arrangement. The forced-sharing arm could pool the hidden pages without putting the foreground page in the same site. This tests a desirable arrangement, **not a technique for moving real tabs or rewriting real web addresses**.

| Three-round median | Controls | Pool hidden site |
|---|---:|---:|
| Settled footprint, MiB | 550 | 401 |
| After interaction, MiB | 816 | 661 |
| Foreground task, whole-browser CPU ms | 364 | 371 |
| Worst foreground frame gap during stress, ms | 17.6 | 17.6 |
| Stress phase, whole-browser CPU ms | 340 | 631 |

The median paired post-interaction saving was 155 MiB (19%). Worst gaps in the experimental runs were 17.8, 17.2 and 17.6 ms. A CPU outlier in the second run reached 783 ms during the task. Stress CPU increased in every round. Hidden jobs spin for 80 ms of wall time, so scheduling and parallelism affect how many instructions they execute. The stress CPU result is a warning about the trade-off, not a fixed-work energy estimate. We did not activate one of the pooled tabs during the burst. No result here shows a safe way to keep an already loaded tab separate when it becomes visible.

## Public pages

[Raw field screen](../bench/runs/browser-public-mac.json). Three rounds in different orders with two Chrome controls, Chrome using forced same-site sharing and Firefox. Each of the 12 sessions loaded four individual sites and six Wikipedia articles. All 120 visits passed basic load, content and scroll checks. Playwright 1.66.1 drove installed Chrome 159.0.8154.113 and its automation build of Firefox 162.0.1. This is a different test from the release-browser fixtures.

| Signed-out task | Chrome MiB | Firefox MiB | Chrome with sharing MiB | Chrome CPU ms | Firefox CPU ms | Chrome with sharing CPU ms |
|---|---:|---:|---:|---:|---:|---:|
| MDN animation reference | 526 | 534 | 535 | 1,432 | 2,278 | 1,431 |
| GitHub homepage | 674 | 974 | 674 | 2,311 | 3,469 | 2,274 |
| Hacker News | 418 | 525 | 430 | 296 | 794 | 344 |
| Steam store | 796 | 925 | 807 | 1,824 | 3,108 | 1,918 |
| Six Wikipedia articles together | 1,118 | 1,501 | 837 | 5,054 | 10,082 | 5,187 |

Individual visits opened in separate fresh browser contexts, waited 1.5 seconds after DOMContentLoaded, scrolled and waited another 0.5 seconds. Memory is the final whole-browser snapshot. CPU covers the visit after tab creation, including loading. The individual tasks showed no consistent gain from forcing reuse. Firefox used more process CPU here, but the engines, automation builds, launch options, startup services and rendering rates differ. Do not project these absolute values onto an everyday profile.

For the six articles, we used one fresh context and left each document open after scrolling. All six reported visible in both engines. This is a six-document load test, not evidence about sleeping tabs or switching latency. The bundled CPU interval includes a 2.1-second settling period. The browser remained open between tasks in a session. Content lengths matched across all MDN and Steam trials, but varied on GitHub, Hacker News and Wikipedia.

Forced sharing reduced the six-document footprint in all three rounds. The median paired change was **−294 MiB (−26.0%)**, against a 77 MiB median gap between controls. The total process count fell from 12 to 7. The CPU change was +2.8%, smaller than control variability. These percentages summarize paired differences, so dividing the table's separate medians can give different results. No Feather extension or companion app delivered this result.

The public runner wrote all 12 complete rows before macOS prevented deletion of empty Documents directories inside three temporary Firefox profiles. We removed those test directories and adjusted future setup to create them before Firefox runs. No data was recovered from an incomplete row.

## What ran

All arms used temporary profiles, no personal accounts and no Feather. All ran serially on the same M4 Pro Mac. These are headless screens. The desktop foreground app was free for other work. System load and browser startup services could still change the timings. There was no battery measurement.

### Release-browser test

The native test runs Google Chrome 159.0.8154.113 and Firefox 162.0.2. Each visit starts a new browser process tree. Firefox accepts multiple URLs on its command line. Chrome opens extra background tabs through a private pipe without attaching DevTools to the renderers. The two startup sequences differ. We exclude startup from the measured work and allow a brief settling period. A new Firefox profile can still be doing first-run work. Controls are two independent runs of Chrome in each round. Chrome's experimental arms are launch configurations of the same binary. No browser executable or personal setting was modified.

Each document uses Feather's local reader with 120 articles. One tab is visible. In 24 timed steps it changes the column width, forces layout and scrolls a total of 7,680 pixels. The text, article count, active tab, scroll endpoint and a simulated draft are checked. After a separate barrier, every hidden tab receives a synthetic 80 ms main-thread job while the foreground page records frame intervals for 1.55 seconds. The worst frame gap measures susceptibility to contention. It is neither normal workload frequency nor a real input latency percentile. The browsers also have different headless frame cadences.

The same native helper enumerates only the disposable browser and its descendants. It sums macOS physical footprints and converts user plus system CPU ticks to milliseconds. CPU totals retain the last observation of processes that exit. Work between a final sample and exit, short-lived children, and work charged to system services can be missed. Memory is a snapshot, not a peak or a tab's exclusive allocation. All renderer counts include helper processes. A lower count by itself does not prove which pages shared a renderer.

The [report script](../bench/browser-report.cjs) takes the mean of the two Chrome controls within each round and reports medians over three complete rounds. The gap is the median absolute control difference. Relative effects use medians of within-round changes. A missing case excludes that round for every browser on the affected task. Three rounds can reveal large repeatable differences, not small universal wins.

## Why test process placement?

Mozilla documents a [pool of isolated web-content processes per site](https://firefox-source-docs.mozilla.org/dom/ipc/process_model.html). Its process model describes a default count of one for ordinary isolated site content, with separate handling for other contexts. This is not a promise of one OS process per domain. Chrome [also already reuses processes](https://chromium.googlesource.com/chromium/src/+/main/docs/process_model_and_site_isolation.md). One renderer can share some fixed costs across pages, but independent tabs can also compete for its main thread.

Reading the exact Chrome 159.0.8154.113 tag changed the experiment:

- [The feature definition](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/content/public/common/content_features.cc#1090) has a two-main-frame default on supported desktop configurations. The threshold is a ceiling, not a target.
- [Frame selection](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/content/browser/renderer_host/render_frame_host_manager.cc#422) normally filters local addresses and checks debugger attachment. [Chrome's embedder](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/chrome_content_browser_client.cc#2034) can treat headless sessions as DevTools users. [URL policy](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/preloading/prerender/prerender_utils.cc#61) can also restrict the eligible sites. This makes a simple change to the limit an unreliable test.
- [Resource eligibility](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/content/browser/renderer_host/render_process_host_impl.cc#578) already checks frame counts, debugger presence and memory estimates. [Final candidate selection](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/content/browser/renderer_host/render_process_host_impl.cc#6477) can prefer hosts with visible clients.

### An engine experiment, outside Feather

The [small experimental patch](../bench/lab/chromium-159-visible.patch) rejects a renderer with visible clients in the threshold-based main-frame reuse check. It changes one candidate filter. It never forces process sharing, changes isolation boundaries or moves a live page. It does not alter the separate forced process-per-site path used in the stress experiment. It may allocate extra renderers. A foreground navigation might still join a previously background-only pool, and a tab that later becomes visible can still have busy neighbors.

We applied the patch to a temporary copy of the exact tagged source and reversed it byte-for-byte. Original file SHA-256 was `ee641962c208487691ae3c500c85ee068a0673fde5a57771478c52af497f4701`. That study used stock builds. A [later experiment](fork.md) compiled this candidate check behind a switch and measured the result. The next decisive engine test would compare matched unpatched and patched builds with site isolation unchanged. Include opening, activating and returning to busy tabs. Measure repeated switching delays, crashes and memory after long sessions. Reject a change that merely shifts stutter to the next tab.

The [Chrome extension process API](https://developer.chrome.com/docs/extensions/reference/api/processes) exposes observations and process termination, with channel restrictions. It does not expose this allocator. A launcher can select process-wide startup experiments for a fresh instance. Adding a launcher to Feather would not make this selection dynamic for an already-running browser.
