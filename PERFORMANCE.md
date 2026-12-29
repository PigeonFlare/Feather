# Feather 0.5 performance report

**Use Feather selectively.** The clearest savings come from repeated reflows, eligible delayed image requests and offscreen paint loops. Some workloads pay a small setup cost with no benefit. There is no way to predict every site or the end of a burst of layout changes in advance.

## Fresh profiles

Four rotations of stock Chrome for Testing 161.0.8219.4 and Feather Balanced on Apple silicon, with 27 workloads and a new browser for every cell. All three page switches were on, including experimental decorations. Ad filtering was off. [Raw data](bench/runs/product-0.5.json) and [method](docs/bench.md).

The two CPU and browser columns show stock → Feather medians. CPU is renderer main-thread milliseconds. RAM is macOS physical footprint in MiB. Renderer Δ compares the median sums across all renderer processes. The last column counts rounds in which the Feather browser was smaller. Treat small gaps as uncertain. These are four repeats of synthetic pages on one machine.

| Workload | CPU ms | Browser MiB | Renderer Δ MiB | Lower browser RAM |
| --- | ---: | ---: | ---: | ---: |
| Article scroll | 63.7 → 68.6 | 423.0 → 417.1 | +1.0 | 4/4 |
| 32 width changes | 655.0 → 189.2 | 510.1 → 434.0 | -73.1 | 4/4 |
| Reserved gallery | 52.3 → 38.1 | 468.5 → 422.2 | -39.9 | 4/4 |
| Already loaded | 49.8 → 49.8 | 455.3 → 451.9 | -1.2 | 3/4 |
| 160 CSS paint loops | 100.5 → 39.4 | 395.6 → 384.0 | -5.7 | 4/4 |
| Edit and save | 24.4 → 24.5 | 386.2 → 381.1 | +1.0 | 3/4 |
| Late gallery | 52.9 → 39.0 | 471.5 → 431.2 | -38.0 | 4/4 |
| Inner column | 668.3 → 185.7 | 504.2 → 442.3 | -67.6 | 4/4 |
| Gallery after heading | 54.5 → 41.8 | 469.9 → 428.0 | -37.6 | 4/4 |
| 360 CSS paint loops | 139.1 → 53.2 | 411.5 → 390.8 | -13.5 | 4/4 |
| Short article | 22.5 → 23.7 | 384.3 → 380.5 | +0.6 | 4/4 |
| Contenteditable | 33.8 → 38.7 | 389.0 → 383.2 | +0.5 | 4/4 |
| Table updates | 108.7 → 117.4 | 419.3 → 413.6 | +0.9 | 4/4 |
| Canvas drawing | 25.0 → 27.0 | 388.9 → 385.1 | +0.8 | 4/4 |
| Video stream | 38.2 → 40.2 | 391.1 → 386.2 | +0.8 | 4/4 |
| Live feed | 40.6 → 38.5 | 390.1 → 384.8 | +0.5 | 4/4 |
| Chat draft | 67.0 → 67.9 | 400.9 → 397.9 | +0.6 | 3/4 |
| JS compute | 31.7 → 34.0 | 385.8 → 380.8 | +0.6 | 4/4 |
| Retained arrays | 28.1 → 25.8 | 391.8 → 387.5 | +0.9 | 4/4 |
| Transform animation | 26.9 → 30.6 | 381.7 → 378.4 | +0.4 | 4/4 |
| Shadow input | 36.7 → 39.7 | 387.4 → 382.4 | +0.6 | 4/4 |
| Child frame | 34.4 → 38.1 | 389.4 → 385.1 | +0.7 | 4/4 |
| 1 width change | 72.3 → 71.4 | 409.6 → 406.5 | +0.6 | 3/4 |
| 2 changes | 89.0 → 95.1 | 419.8 → 418.7 | +1.5 | 2/4 |
| 3 changes | 112.9 → 123.5 | 425.6 → 426.0 | +3.8 | 2/4 |
| 5 changes | 150.2 → 132.3 | 435.2 → 431.6 | -5.5 | 4/4 |
| Native lazy loading | 26.6 → 26.8 | 413.4 → 404.8 | +0.7 | 4/4 |

The median browser footprint was lower in 10 of the original ten cases and 26 of all 27. The renderer sum was lower in 9 of 27. These counts give equal weight to tiny fluctuations and large differences. A few MiB on an unchanged document should not be treated as a saving. The browser footprint includes browser, GPU, utility and spare processes. It can count shared pages more than once. No renderer-only number measures the entire cost of an extension.

Stock and extension launches use different extension loading switches. Browser setup work and caches can shift totals even on untouched pages. Renderer samples and functional assertions help distinguish direct effects. Each enabled page creates an isolated script context even if the early check returns. Off and excluded hosts avoid that cost. The ten original cases overrepresented long text, images and decorative animation. The new controls still omit many sites, devices and interactions, including authenticated apps, calls, games, DRM playback and long-lived mixed sessions. No guarantee of parity follows from these tests.

On sustained layout changes, CPU fell 71–72% and the renderer sum fell 68–73 MiB. The delayed galleries initially requested 5–7 of 56 images and saved 38–40 MiB across renderers. The later scroll check decoded every original. These are initial loading savings. Paint loops are optional. Normal scrolling rose 4.9 ms, and the table update rose 8.7 ms. Leave those sites off or skip the affected sections.

## Why 0.4 used more RAM

The earlier cross-workload test sampled a newly configured extension with its service worker running. It counted the extra process and reused profiles after image decodes. It could not attribute the entire gap to an active tab. A [two-round diagnostic](bench/runs/cold-0.5.json) now uses fresh profiles even between tasks. On the form workload 0.4 had 8 processes against 7 stock and 7 in 0.5. The renderer sum fell 24.0 MiB from 0.4. Already-loaded images fell 24.2 MiB. This measures the cold window. [Chrome normally stops inactive workers](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) and automation can affect their lifetimes. No permanent saving of that size is implied.

The toolbar and Settings now update registered rules directly. In the [ten-tab inbox control](bench/runs/tabs-0.5.json), median renderer totals were 213.8 MiB stock, 214.7 with Feather installed but the site off, 220.4 with it enabled and 214.8 with the inbox explicitly skipped. Every draft survived. The exclusion dropped the number of Feather contexts from ten to zero across all four rotations.

## When to intervene

In the [150-trial activation sweep](bench/runs/thresholds-0.5.json), two changes cost 47.5 ms at the old trigger and 39.2 ms at the new one. At five changes those costs were 56.1 and 73.7 ms, against 94.3 with no activation. These are isolated work intervals. Balanced waits for a third rapid change. This protects two-step interactions and delays savings on sustained ones. Exactly three changes followed by a stop cost 10.6 ms more than stock in the installed test. Moving the threshold again shifts that risk. Turn off rendering on sites with sporadic changes. Boost trades more false starts for earlier action.

## Filtering

The [four-way local comparison](bench/runs/filter-0.5.json) simulated two third-party scripts at the matching URLs. Each stub allocated 200,000 objects. No live ads or external scripts were downloaded. Each configuration ran four times. The initial extension permissions were pregranted only to temporary test copies.

| Configuration | Main thread ms | JS heap MiB | Browser MiB | Target loaders run | Similar path runs |
|---|---:|---:|---:|---:|---|
| Stock | 34.9 | 16.4 | 423.7 | 2 | Yes |
| Feather, filter off | 37.8 | 16.6 | 430.7 | 2 | Yes |
| Feather, filter on | 19.1 | 2.9 | 409.2 | 0 | Yes |
| uBlock Origin Lite alone | 20.8 | 2.7 | 495.0 | 0 | No |

Both filters prevented the two fixture loaders from running. Feather left a similarly named unrelated script on the same host intact. That precision trades away broad coverage. It also passed the other-tab, other-site, first-party button, pause and manual removal controls. Timing reflects the chosen local workload and fresh extension startup. The official uBOL release includes many more rules and may still have an active worker at the sample. This cannot rank general ad blocking or predict typical web savings. Both the host grants and blocking are optional. A manual grant dialog was not tested.

---

## Historical results from Feather 0.4

Four rotations × ten workloads × four configurations. The table shows median renderer main-thread milliseconds and whole test browser physical footprint in MiB on Apple silicon, Chrome for Testing 161.0.8219.4. The animation option was enabled for measurement. It ships off. [Raw results](bench/runs/product-0.4.json) and [test design](docs/bench.md).

| Workload | Stock | 0.3 | 0.4 Balanced | 0.4 Boost |
|---|---:|---:|---:|---:|
| Plain scrolling | 60.6 / 440 | 60.0 / 466 | 60.1 / 465 | 63.8 / 468 |
| Repeated width changes | 660.8 / 536 | 180.8 / 484 | 164.7 / 478 | 156.9 / 475 |
| Reserved gallery | 54.1 / 492 | 38.6 / 479 | 36.6 / 475 | 38.7 / 483 |
| Already loaded images | 53.6 / 510 | 54.6 / 572 | 53.4 / 573 | 53.1 / 578 |
| 160 distant CSS loops | 95.2 / 471 | 33.1 / 524 | 32.5 / 520 | 35.2 / 529 |
| Edit and save | 22.2 / 461 | 26.4 / 545 | 26.2 / 543 | 25.9 / 553 |
| Gallery added late | 48.1 / 525 | 36.6 / 568 | 35.8 / 566 | 39.1 / 576 |
| Inner column changes | 670.1 / 582 | 678.0 / 666 | 162.9 / 590 | 152.9 / 594 |
| Gallery under heading | 50.3 / 524 | 53.8 / 589 | 38.8 / 551 | 38.6 / 568 |
| 360 distant CSS loops | 117.6 / 483 | 129.3 / 549 | 47.2 / 535 | 46.8 / 543 |

Relative to 0.3, tracking the first article in a fixed-width outer column cut CPU by 76% and footprint by 11.4% on that workload. An expanded bounded check for decorative loops cut CPU by 63.5% on the 360-loop case. Under a heading, 7 of 56 images loaded initially, down from 56. Every image decoded at original size after scrolling. Those are targeted gains. Compared with stock, Balanced used more memory on eight of ten cases. Editing cost 4 ms more CPU. Profile reuse and preceding image decodes affect memory.

The [first threshold sweep](bench/runs/threshold-pilot.json) and [final sweep](bench/runs/thresholds.json) each include 100 trials. After one width change, first-change action took 31.0 ms compared with 20.2 ms at a threshold of two. After four changes, acting on the second took 51.6 ms against 69.0 ms on the third. Two changes followed by a stop were worse at threshold two (51.0 vs 39.0 ms). Balanced in 0.4 required two quick changes within 350 ms. This interval is a conservative design choice. Boost remains optional.

## Garbage collection

The [extension capability test](bench/runs/probe.json) succeeded with a control command and returned -32601 for HeapProfiler.collectGarbage. Chrome lists [available debugger domains](https://developer.chrome.com/docs/extensions/reference/api/debugger#restricted-domains) and [permissions that cannot be optional](https://developer.chrome.com/docs/extensions/reference/api/permissions#permissions_that_can_not_be_specified_as_optional). The scheduler is a separate laboratory implementation. None of the following savings are attributable to the installed extension.

Each row compares fresh control and scheduled browsers. Values are differences of median physical footprint in MiB. The return measurement includes two foreground frames. A positive return delta means slower.

| Scenario | Rounds | Saved after 360 ms | Saved after resumed work | Return delta | Collection duration |
|---|---:|---:|---:|---:|---:|
| [Ordinary switch](bench/runs/gc-normal.json) | 5 | −1.4 | 2.7 | +4.3 ms | Skipped |
| [Expired cache, visible idle](bench/runs/gc-late.json) | 5 | 140.8 | 119.9 | +3.2 ms | 26.3 ms |
| [Expired cache, switched](bench/runs/gc-late.json) | 5 | 136.7 | 116.7 | +5.2 ms | 21.1 ms |
| [Earlier expiry](bench/runs/gc-early.json) | 3 | 131.6 | 112.8 | −6.9 ms | 24.7 ms |
| [Ten-second wait](bench/runs/gc-linger.json) | 4 | 137.0 | 94.3 | +1.0 ms | 34.3 ms |
| [Still-live cache](bench/runs/gc-live.json) | 3 | 70.6 | 66.5 | +4.7 ms | 155.9 ms |

In ordinary churn Chrome had already recovered most of the transient memory before the 1.6-second gate. Both idle and hidden policies skipped all five ordinary runs. Forcing collection immediately at switch took 28.2 ms and saved only 1.9 MiB relative to the ordinary control at the first settled reading. Differences between two skipped runs illustrate measurement noise.

With an expired cache about 85% of the short switch saving survived resumed work, falling to 69% in the ten-second comparison. The active tab's median 95th-percentile frame interval stayed 16.7 ms in both short switch conditions. With the visible-idle policy the longest median timer gap rose from 17.2 to 27.2 ms. The ten-second run showed foreground throttling in both arms, with 66.7 ms p95. That run is useful as a memory check only.

Live and expired caches both showed about 62.6 MiB of used JS heap before collection. Collection left 61.6 MiB of the live heap and 0.6 MiB of the expired one. One live-cache command took 436 ms. The heap size, quiet time and tab visibility could not reliably predict a harmless opportunity.

A final [return race](bench/runs/gc-return.json) switched back 12 ms after dispatch in four rotated rounds on a minimal page. With a live cache the median return rose from 36.4 to 61.9 ms. With an expired cache it rose from 37.5 to 40.2 ms. Preflight checks cannot cancel a collection that has already started. These results rule out a promise of interruption-free forced collection.

## Competitor comparison

The [six-way test](bench/runs/stack.json) ran three rotations with the official [uBlock Origin Lite 2026.1228.1533](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1228.1533) and Chrome Memory Saver. Median foreground CPU for 32 active layout changes was 628 ms stock, 625 ms on Maximum, 629 ms with uBOL, 624 ms with both, 106 ms with Feather and 123 ms with all three. Screenshots and drafts matched. The stacked configuration used 591 MiB against 649 MiB for uBOL and Maximum together. This ad-free, short local test isolates layout work. It cannot rank ad blocking or long-term background tab management. CPU here excludes startup, unlike the first table.

The [codec screen](bench/runs/codecs.json) used three rotations of silent 720p clips. H.264, VP9 and AV1 median process CPU was 332, 324 and 319 ms. All played 90 frames. One H.264 trial dropped a frame. Encoded sizes and quality were not matched. We left browser codec negotiation unchanged.

These are small synthetic samples on one Mac. Some runs overlapped other work. No signed-in browsing, real battery tests, broad cross-platform conclusions, zero-interruption guarantee or universal speedup is claimed. See [prior experiments and decisions](DEVELOPMENT.md).
