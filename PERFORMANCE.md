# Feather 0.4 performance report

**The extension is the product.** Use Balanced on long, frequently resizing reading pages. Keep quiet sites, forms and editors off by default. The 0.3 Mac link offered no consistent gain over extension-only Boost. The new extension drops native messaging and retains local profile analysis.

## Installed extension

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

The [first threshold sweep](bench/runs/threshold-pilot.json) and [final sweep](bench/runs/thresholds.json) each include 100 trials. After one width change, first-change action took 31.0 ms compared with 20.2 ms at a threshold of two. After four changes, acting on the second took 51.6 ms against 69.0 ms on the third. Two changes followed by a stop were worse at threshold two (51.0 vs 39.0 ms). Balanced now requires two quick changes within 350 ms. This interval is a conservative design choice. Boost remains optional.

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
