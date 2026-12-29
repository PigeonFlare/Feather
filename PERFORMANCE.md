# Feather 0.9.0 · Auto on public websites

**Recommendation.** Start with individual sites. In the [20-page field study](docs/field.md) Auto intervened only on Cloudflare. Adding Auto to uBlock Origin Lite and Maximum Memory Saver changed median paired CPU by +0.62% and time-weighted RAM by +2.60%. Both were within the typical gap between identical setups. The clearest live effect was fewer layouts on a page with a large animated graphic. We did not establish lower overall CPU or memory across ordinary browsing. Turning on Auto for all HTTPS sites trades the convenience of automatic discovery for permission to check each page and a small injection cost.

## Separate browser preference experiment

In a [three-round test of reduced motion](docs/calm.md), seven pages passed the CPU threshold with uBlock Origin Lite and Maximum Memory Saver. Five still passed after excluding substantial text or scroll differences. The preference was emulated by the benchmark with Feather absent. No general RAM saving was established.

The [implementation follow-up](docs/calm-probe.md) tested actual registered content scripts on the seven selected pages. The JavaScript prototype met the CPU threshold on four. The mixed CSS and JavaScript preference test exposed a missing control and ruled out general deployment.

## Earlier public-page comparison

The [initial public run](bench/runs/auto-public-pilot-0.9.0.json) alternated stock Chrome and the installed extension in separate temporary profiles, three times per page. Values below are medians. Read CPU is renderer main-thread CPU during a 1.8-second stationary interval after the initial load. Memory is the sum of physical footprints across the browser processes reported at that checkpoint. Each browser retained its own caches, workers and process pool. Neither a gap in memory nor a difference on an untouched page isolates the effect of Feather.

| Signed-out page | Auto intervention | Stock CPU ms | Auto CPU ms | Stock MiB | Auto MiB |
|---|---|---:|---:|---:|---:|
| Cloudflare homepage | 204 animated circles | 452.53 | 314.42 | 835.14 | 871.50 |
| GitHub homepage | None | 451.77 | 456.65 | 873.34 | 783.97 |
| Wikipedia article on Chrome | None | 6.20 | 6.59 | 476.70 | 501.83 |
| BBC homepage | None | 10.15 | 15.71 | 486.97 | 526.41 |
| Apple iPhone page | None | 28.46 | 26.87 | 475.32 | 484.37 |
| Hacker News front page | None | 0.54 | 0.52 | 338.15 | 368.95 |
| Steam store homepage | None | 137.62 | 176.49 | 852.90 | 881.19 |

YouTube served a sparse signed-out homepage in both arms. All six attempts are in the raw data and excluded from comparisons. Sites that returned HTTP 403 during exploratory screening, including Stack Overflow, npm, Unsplash, Pexels, IMDb and The New York Times, were left out. No challenges were bypassed. The selection includes a known animation-heavy page and cannot estimate prevalence. No real page in the measured set qualified for video limiting.

The [final one-pair recheck](bench/runs/auto-public-0.9.0.json) repeats the seven usable URLs after tightening the icon check and fixing re-evaluation. On Cloudflare the final run measured **392.96 ms** with Auto versus **375.10 ms** stock despite restoring all 204 animations on approach. That reversal illustrates why the 31% decrease in the first three pairs is a poor prediction of routine savings. Whole-browser memory was also highly variable.

## Testing the same live document

We alternated Auto and page pause on the same loaded Cloudflare homepage to hold the content and network more nearly constant. An [initial crossover](bench/runs/auto-steady-pilot-0.9.0.json) exposed an error. A repeated resume could mistakenly treat Feather's own paused animations as ineligible. Four intended Auto windows were inactive. We fixed that condition and kept the failed pilot separate.

In the [corrected crossover](bench/runs/auto-steady-0.9.0.json), all ten enabled windows held 204 distant animations, all ten paused windows held zero, and all animations resumed on approach. Each sample lasted about 1.6 seconds.

| Metric | Feather paused | Auto active | Lower with Auto |
|---|---:|---:|---:|
| Median layout passes | 98 | 5 | 10/10 |
| Median main-thread CPU, ms | 399.05 | 383.16 | 7/10 |
| Median renderer process CPU, ms | 458.48 | 468.42 | 5/10 |

This supports a reduction in layout work, with a modest main-thread signal and no reliable process-wide CPU gain. The comparison does not measure battery life, other hardware, signed-in feeds or memory savings from installation.

## Local controls

- [No eligible work](bench/runs/auto-gate-0.9.0.json) · The full check added 2.40 ms, 2.14 ms and 1.91 ms of median main-thread time through first paint on a single article, grid and icon list versus disabling injection. A gate-only script saved 0.15–0.51 ms versus the full registration. These three cases installed no page controller. We kept direct registration to avoid waking a worker to deliver the rest of the code on positive pages.
- [Animation stress](bench/runs/auto-motion-0.9.0.json) · Over three rotations, 360 eligible offscreen paint loops used 50.23 ms of median main-thread CPU with Auto versus 121.17 ms stock. Fresh browser footprint was 417.52 versus 409.09 MiB. With 160 loops, CPU was 33.15 versus 93.56 ms. These deliberately large workloads produced far larger gains than the live crossover.
- [Fast feed](bench/runs/auto-spread-0.9.0.json) · Across three pairs with three spaced videos, median server data at five seconds was 6.89 MiB with Auto versus 16.36 MiB stock. Footprint at three seconds was 231.46 versus 251.93 MiB.
- [Slow feed](bench/runs/auto-stress-0.9.0.json) · Auto released the hints. Both arms transferred about 5.12 MiB at five seconds. Median first frame was 45 ms versus 36 ms stock. Fresh browser footprint was 416.95 versus 388.09 MiB. Returning control to Chrome does not erase setup costs.

See the [reproduction guide](docs/bench.md) for source revisions, fixtures and sampling details.

---

## Historical results for 0.8.0

Feather can save work when distant videos would otherwise buffer and the user leaves them unwatched. A rapid jump into playback can erase the advantage. Leave the video option off for players where startup latency matters. Ordinary reading still costs a little more when Feather is enabled. All features remain opt-in.

Tests used local synthetic pages, macOS on an Apple M4 Pro and Chrome for Testing 161. All journey process measurements include the browser, GPU and extension processes Chrome reported at sampling time. This differs from renderer-only figures in older tests. The [reproduction guide](docs/bench.md) describes the controls and limitations.

## Why playback changed the design

The [first 50 sessions](bench/runs/journey-pilot-0.8.0.json) compared two stock controls, a fresh inactive install, 0.7.0 and the first candidate, ten times each. Every installed arm opened Settings. The test kept a draft, resized a responsive article, visited a feed with one direct and two nested video sources, and returned to the draft. Half the visits jumped to the same nested clip. The first candidate released all players on playback.

| Median | Stock | Stock repeat | Inactive | 0.7.0 | First candidate |
|---|---:|---:|---:|---:|---:|
| Article main thread, ms | 31.75 | 31.56 | 31.73 | 33.45 | 33.05 |
| Mean of five feed samples, MiB | 425.93 | 425.85 | 449.05 | 437.78 | 406.30 |
| Footprint at 3 seconds, MiB | 252.56 | 252.97 | 279.90 | 265.87 | 230.07 |
| Media sent by 3 seconds, MiB | 16.36 | 16.36 | 16.36 | 11.59 | 2.06 |
| Footprint at 5 seconds with playback, MiB | 393.93 | 394.85 | 425.29 | 418.43 | 412.40 |

The candidate used less memory than stock in all ten pairs at three seconds and more in all five playing pairs at five seconds. The inactive install carries recent setup costs. Subtracting that arm would exaggerate user savings relative to Chrome. The nested player was never limited by 0.7.0, so this first run cannot compare its cost of restoring playback.

The [next 30 sessions](bench/runs/journey-slow-pilot-0.8.0.json) spaced the videos apart, played both markup types across six rounds and added latency. The candidate kept distant players limited and still took **191 ms** to show a frame versus **43 ms** stock. It lost all six comparisons. The three direct-source 0.7.0 results were 186, 186 and 205 ms. The three nested results were 42, 32 and 44 ms. Chrome reported enough data to play all three clips by the old 2.5-second check. This did not guarantee a fast resume. The median absolute gap between two stock runs at the three-second footprint sample was 112.91 MiB. A memory conclusion from that checkpoint alone would be unreliable.

## Playing one clip in a longer feed

The final version restores the selected video and nearby players. It leaves the two other clips limited when they are still distant. A readiness check after about 180 ms gives control back to Chrome on slow loads.

The [fast-feed comparison](bench/runs/journey-spread-0.8.0.json) used six rounds and three arms. Each player was separated from the next by 4,400 pixels. The test alternated direct and nested sources. The first three columns are medians. The last column is the median within-round difference, which can differ from subtracting the two medians.

| Metric | Stock | 0.7.0 | 0.8.0 | Paired 0.8.0 minus stock |
|---|---:|---:|---:|---:|
| Article main thread, ms | 31.45 | 33.14 | 33.14 | +1.67 |
| Mean of five feed samples, MiB | 426.49 | 436.72 | 407.44 | −18.80 |
| Time-weighted footprint across sampled feed and playback, MiB | 433.48 | 444.51 | 409.01 | −20.73 |
| Sampled peak including playback, MiB | 489.28 | 500.14 | 474.01 | −14.05 |
| Sampled peak before playback, MiB | 481.22 | 485.26 | 456.81 | −24.57 |
| Footprint at 3 seconds, MiB | 252.50 | 264.81 | 231.57 | −19.25 |
| Cumulative CPU through 3 seconds, ms | 629.17 | 680.26 | 580.65 | −51.30 |
| First video frame, ms | 43.50 | 40.50 | 42.50 | −2.50 |
| Footprint during playback at 5 seconds, MiB | 394.22 | 413.50 | 389.27 | −5.78 |
| Cumulative CPU through 5 seconds, ms | 1,043.07 | 1,123.42 | 1,036.93 | +1.42 |
| Media sent through 5 seconds, MiB | 16.36 | 13.94 | 6.58 | −9.78 |

All six 0.8.0 runs kept two distant players limited. Relative to stock the five-second footprint was 2.21 to 7.80 MiB lower. Cumulative CPU by that point was lower in three pairs and higher in three. Every player reached canplaythrough, the draft survived and no post-start stalls or dropped frames were recorded. This is a short playback window. The extra data can still transfer if the reader visits the remaining players. Little or no saving is expected when all players are close together.

The [first 180 ms check](bench/runs/journey-deadline-0.8.0.json) restored all three slow-loading videos by the three-second checkpoint. In four rounds, median first frame was 47 ms versus 42 ms stock. This avoided the large delay from the previous experiment at the cost of the data saving. It also left about 28 MiB more browser memory than stock during playback in these fresh profiles.

The [final slow-load recheck](bench/runs/journey-slow-0.8.0.json) included the additional body-scroll guard. It left zero limits active in all four trials. Median first frame was 41 ms with Feather and 38 ms stock. The five-second media transfer was 4.98 MiB in both arms. The median paired five-second difference was **25.68 MiB more memory** and **38.89 ms more cumulative CPU** for Feather. This comparison includes fresh settings activity and does not isolate its contribution. Neither stalls nor dropped frames were observed. The deadline is a heuristic, and timer delays, codecs and other networks could still change startup.

As a [separate regression check](bench/runs/video-0.8.0.json), six adjacent 45-second videos with direct sources used a median 88.09 MiB of summed renderer footprint at 2.4 seconds versus 167.05 MiB with the same installed extension paused. Median server bytes were 8.25 versus 48.85 MiB. All ten pairs passed readiness, restoration and playback checks. The larger effect here comes from a different workload, a renderer-only metric and a paused installation as the baseline. Use the browser-wide results above for the comparison to stock Chrome.

## Cost on other pages

In [nine rotations](bench/runs/video-gate-0.8.0.json) a video-only startup check reduced median CPU through first paint compared with the generic check. The [earlier run](bench/runs/video-gate-pilot-0.8.0.json) had the same direction. On the icon list, the generic check installed a page controller with no work to do. The specialized check avoided that controller every time. Chrome still injects the registered files. Section exclusions avoid the injection entirely.

| Page without video | Paused, ms | Generic check, ms | Video-only check, ms | Faster than generic |
|---|---:|---:|---:|---:|
| Single article | 35.37 | 37.67 | 37.10 | 7/9 |
| Feed with controls | 35.99 | 38.66 | 38.17 | 8/9 |
| List with empty icons | 14.79 | 17.68 | 16.52 | 9/9 |

The [loading barrier test](bench/runs/readiness-0.8.0.json) completed without scrolling. The page with an explicit busy indicator took 316 ms with gallery hints enabled versus 313 ms with them off. Feather applied zero hints there. The unmarked eight-image gallery still took 2,033 ms versus 314 ms. The extension cannot detect every page waiting for images. Keep this feature opt-in.

In the [one-article prerender experiment](bench/runs/article-0.8.0.json), stock Chrome activated the hidden target five times in five visits. The document-start script prevented that in four visits. Whole-browser median footprint before following the link was 247.32 MiB with the script versus 261.61 MiB stock and 262.93 MiB with an inert extension. The median time from the server's navigation signal to the target's callback rose from 8.6 to 108.9 ms. The target included an 80 ms server wait. A separate prefetch request still ran in every trial. This isolates the script and does not measure an entire installed extension or how often sites request prerenders. The old three-target fixture deliberately held 72 MiB across its pages. Its result should not be used to predict savings for ordinary links.

## Decorative animation

The [installed animation test](bench/runs/motion-0.8.0.json) compared stock Chrome, the build before the pending-animation fix and the final build in three rotations. For 360 eligible loops, median main-thread CPU through the test was 150.81, 52.14 and 52.18 ms respectively. Median whole-browser footprints were 410.55, 418.34 and 416.24 MiB. At 160 loops CPU was 114.66, 36.33 and 37.38 ms. Footprints were 396.29, 409.04 and 410.70 MiB. Pausing these animations saves CPU while the fresh extension profiles used more memory.

The one-time retry addresses a missed pause when an animation starts in the same frame as observation. A regression test reproduces that sequence and checks restoration. Ordinary loops saw no clear additional speed gain from the retry.

## What the architecture comparison supports

A standalone extension delivers the tested changes. The retired companion tests estimated the effect of adding a helper. They did not measure the same work with only a native app, so they cannot establish a percentage split between the two architectures. There is no demonstrated need to install a second program. No hardware tuning was applied or attributed any saving. See [how to check Chrome](docs/setup.md) and the [comparison design](DEVELOPMENT.md#architecture-evidence).

---

## Historical results for 0.7.0

All results here are synthetic, local tests on an Apple silicon Mac using Chrome for Testing 161.0.8219.4. The extension is standalone. No feature or site is selected by default. There is no general CPU or RAM saving across websites. See the [reproduction guide](docs/bench.md).

## Distant video preload

In [ten installed pairs](bench/runs/video-0.7.0.json), six distant 45-second videos used a median **88.0 MiB** of summed renderer footprint with the video option versus **167.4 MiB** with Feather paused. Paired differences ranged from 77.6 to 81.2 MiB at 2.4 seconds. Median bytes sent by the local server fell from 48.9 to 8.2 MiB. The two arms used the same installed extension and permission grants.

All six videos reached canplaythrough in every trial. Scrolling restored the first player's hint. The first video began playing and all six attributes returned to auto on playback. We did not test every codec, network or player. This is a temporary reduction in buffering and can make later playback slower. The option is experimental and off by default.

The [initial prototype](bench/runs/video-pilot-0.7.0.json) applied a preload change directly during DOMContentLoaded. In the [first installed version](bench/runs/video-resize-0.7.0.json), the renderer medians were 167.45 MiB paused and 131.31 MiB enabled. All six hints had disappeared by the checkpoint. A captured resize event from the media elements themselves caused early restoration. Restricting the resize listener to the window preserved the hints in [ten further pairs](bench/runs/video-timing-0.7.0.json). The final build uses weak references to avoid retaining detached players.

## Loading and text correctness

With [0.6.0](bench/runs/readiness-0.6.0.json), a page waiting for scripted image load events did not become ready within six seconds without scrolling, for both one image and eight images. In the [revised test](bench/runs/readiness-0.7.0.json) the single image finished at 313 ms and the opt-in gallery at 2,035 ms. The same gallery with hints off finished at 315 ms. The option intentionally delays distant images briefly, and a site can still wait for them. Timing depends on scheduling, visibility and network conditions. Native scrolling is no longer required to complete the test.

The shipped extension does not apply text containment. Tests check entire body and distant article text, the pixels of chapter 61, nested quotes, editing, playback, geometry rollback and migration. The old CPU win on repeated reflows required a feature that changed what scripts could read. It is no longer a product benefit.

A [width-only screen](bench/runs/alternatives-0.7.0.json) removed the font-size change in the older workload. For 32 changes the six-rotation medians were 260.1 ms with no hints, 266.9 ms with layout containment and 104.1 ms with pinned widths. Pinning exposed a stale 500 px width when the correct width was 1,020 px. Removing will-change altered stacking pixels in the overlap control. Both experiments were rejected.

## The high-memory resize state

The [60 trials](bench/runs/states-0.7.0.json) used the original mixed width and font-size fixture. The empty script here is a bare `void 0` in its own minimal extension. The older empty arm still loaded the rest of Feather's files after an early-return flag. They are different experiments.

| Condition | Under 185 MiB | 185 to under 205 MiB | At least 205 MiB | Median before | Median after GC |
|---|---:|---:|---:|---:|---:|
| Stock | 20 | 0 | 0 | 169.48 | 90.31 |
| Minimal isolated script | 20 | 0 | 0 | 169.50 | 90.62 |
| Page retains 300 KiB | 3 | 8 | 9 | 198.55 | 89.08 |

In the 17 elevated trials the median renderer footprint was 209.47 MiB versus 169.49 in the other 43. Blink's managed heap was 149.38 versus 109.63 MiB. Its allocated-object category differed by only about 2 MiB. Tile memory was 15 MiB in both groups. Other renderer CPU was 72.63 versus 39.80 ms. The large footprint gap disappeared after collection, consistent with heap growth or collection timing. This does not establish the exact trigger, prove a leak or explain every older trial. The dump itself perturbed memory. Collection took roughly 28 ms and remains confined to the benchmark.

## Installation and active-tab costs

The [worker check](bench/runs/worker-0.7.0.json) compared three pairs of fresh browsers without DevTools. At three seconds the median sum of renderer footprints was 131.10 MiB with Feather and 113.44 MiB stock. By 40 seconds both had three renderers, with medians of 72.22 and 72.53 MiB. An idle settings worker can stop. There is still a transient cost at installation and when managing options.

In the [initial installed pilot](bench/runs/pilot-0.7.0.json), the extension worker was present at measurement. The three-rotation medians below include it. This pilot preceded the video feature. The opt-in profile enabled only images and motion. These early gallery checkpoints describe temporary deferral. All images had to load without scrolling before the subsequent decode check.

| Workload | Stock main CPU ms | Opt-in CPU ms | Stock renderer MiB | Opt-in renderer MiB |
|---|---:|---:|---:|---:|
| Repeated layout | 663.66 | 672.17 | 168.86 | 216.61 |
| Reserved gallery | 50.81 | 37.44 | 113.46 | 95.57 |
| Late gallery | 53.19 | 39.59 | 114.30 | 99.91 |
| 360 decorative loops | 144.09 | 55.02 | 85.99 | 96.35 |
| Scroll to end | 94.12 | 91.48 | 72.66 | 96.65 |

Avoid enabling unrelated sections. In particular the resize fixture has no eligible media. Small CPU differences, including the earlier image-only animation result, are inconclusive. The historical prerender and ad filtering experiments are separate workload-specific tests.

---

## Historical results for 0.6.0

**Choose by workload.** Image hints helped delayed galleries. Two opt-in features reduced work during repeated changes to a reading column and during continuous offscreen animation. Neither result applies to ordinary browsing. The new prerender limit saved substantial memory in a deliberate stress test at the expense of the next navigation.

## Final iteration on mixed sites

The [section-only experiment](bench/runs/scope-0.6.0.json) compared five rotations of two pages on one host. The final build enabled images either site-wide or only for `/gallery`. Chrome created a Feather execution context on every selected gallery and on zero of five off-section resize pages in the restricted arm.

| Task | Stock | Site-wide images | Gallery only |
|---|---:|---:|---:|
| Gallery renderer CPU, ms | 52.40 | 39.08 | 39.97 |
| Gallery renderer memory, MiB | 113.21 | 72.83 | 72.89 |
| Initial images requested | 56 | 5 | 5 |
| Other section resize CPU, ms | 668.47 | 680.74 | 670.00 |
| Other section resize memory, MiB | 168.83 | 211.94 | 169.10 |

Section-only registration preserved the gallery benefit and avoided the large median memory penalty on the other page. One site-wide sample was near stock. Differences of a fraction of a MiB are inconclusive. Scope is an explicit user choice. This test does not predict how often the pattern occurs on real sites.

## Installed extension

The remaining version 0.6 experiments used [the preceding revision](https://github.com/PigeonFlare/Feather/commit/dec2d3a) before adding section-only enrollment. The JSON records the corresponding executable source digests where applicable.

The [four-way comparison](bench/runs/controls-0.6.0.json) used Chrome for Testing 161.0.8219.4 on Apple silicon. Each of 120 trials used a fresh browser profile. Values below are medians of three rotations. CPU is renderer main-thread time in ms and RAM is summed renderer physical footprint in MiB. Inert means installed and never enabled. Defaults enables image hints. Opt-in adds experimental rendering in Balanced mode and motion. The early prerender and ad options were off throughout. See [methods and commands](docs/bench.md).

| Workload | Stock CPU | Inert CPU | Default CPU | Opt-in CPU | Stock RAM | Inert RAM | Default RAM | Opt-in RAM |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Grid edits | 123.1 | 111.8 | 117.3 | 116.1 | 85.6 | 85.8 | 86.4 | 86.2 |
| Single long article | 667.8 | 673.1 | 663.7 | 672.5 | 167.1 | 183.8 | 167.6 | 185.9 |
| Feed with controls | 677.9 | 666.7 | 676.6 | 678.0 | 175.3 | 174.9 | 193.1 | 172.1 |
| Same-page navigation | 658.0 | 663.5 | 660.6 | 671.8 | 169.0 | 169.3 | 169.6 | 170.6 |
| Viewport resizing | 87.9 | 89.0 | 92.0 | 88.0 | 70.7 | 70.4 | 71.8 | 71.5 |
| Scroll to end | 88.0 | 93.6 | 87.3 | 95.0 | 72.6 | 72.6 | 73.1 | 73.3 |
| 32 column changes | 664.2 | 673.8 | 685.5 | 178.3 | 168.9 | 168.9 | 212.2 | 94.6 |
| Reserved gallery | 48.1 | 49.3 | 37.1 | 36.6 | 113.7 | 114.1 | 73.1 | 72.8 |
| Late gallery | 50.7 | 49.4 | 38.5 | 37.7 | 115.6 | 114.2 | 77.1 | 76.6 |
| 360 CSS loops | 127.1 | 139.8 | 153.5 | 50.4 | 85.8 | 85.8 | 87.0 | 72.4 |

At the first checkpoint the two gallery cases requested 5 and 7 of 56 images with defaults. Chrome requested all 56. Scrolling verified every image eventually decoded. The savings are temporary. The image-only resize case regressed. The animation timing spread was too large to conclude a regression. The feed, article and same-page cases changed width repeatedly but were ineligible or disarmed. Small deltas are inconclusive. Some integration checks ran on the same machine during the first rotation.

A key correction to older results is the control. Across these tasks the median difference in non-renderer footprint relative to stock was −4.4 MiB even for the inactive extension. That is close to the −4.2 MiB for defaults. The old 26-of-27 whole-browser result cannot establish a general memory benefit. The previous three-round 4.7% change is also too small a sample to establish a version improvement.

A [five-rotation follow-up](bench/runs/gate-0.6.0.json) reproduced the image-only resize regression. Stock median renderer memory was 168.72 MiB, inactive Feather 168.80, an unconditional early return 192.29, a selector without the live images collection 211.69 and defaults 211.64. After another 700 ms defaults were still at 212.99. Individual defaults varied from 169.8 to 213.7. This also happens when Feather performs no page work. The data do not identify the cause or show a leak. Changing the selector did not resolve it.

## Skipped pages still cost CPU

In [five same-profile rotations](bench/runs/profiles-0.6.0.json), an image-specific check reduced the median CPU through first paint from 40.41 to 38.52 ms on a single long article, and from 40.84 to 38.95 ms on a feed with controls. Both had previously loaded a controller despite having no eligible images. Paused values were 36.10 and 36.88 ms. On a grid the new and old checks took 25.19 and 25.22 ms. The early prerender option by itself took 25.95 ms on that grid and 39.30 and 40.34 ms on the other two pages, despite finding no rules. Leaving a site off or skipping a section avoids this injection.

## Text and numbering

In a [six-rotation CSS test](bench/runs/containment-0.6.0.json), 32 column changes took 632.8 ms with no containment, 627.3 with layout containment, 640.9 with paint containment and 66.5 with automatic content visibility. Only the last cut `body.innerText` from 258,063 characters to 6,487. This idealized test excludes setup and extension cost. Neither narrower option justified a new default. The [installed regression tests](tests/semantics.cjs) check full text with defaults, old settings and rollback, and compare chapter 61 with reference pixels for 61 and 1. Opting in can still truncate script-visible text. The counter check cannot anticipate later stylesheet changes.

## Prerender memory versus navigation

The [five-rotation standalone test](bench/runs/prerender-0.6.0.json) asked Chrome to preload three hidden pages. Each held 24 MiB of synthetic data. The table gives medians. Navigation includes an artificial 80 ms server delay on a cold load.

| Mode | Hidden pages | Renderer MiB | Process tree MiB | Navigation ms |
|---|---:|---:|---:|---:|
| Stock | 3 | 231.17 | 368.23 | 9.0 |
| Empty extension | 3 | 231.06 | 366.89 | 8.9 |
| Document end | 3 | 232.63 | 367.95 | 9.4 |
| Document start | 0 | 113.24 | 245.90 | 100.4 |

The early script avoided all three requests in every round. A separate prefetch still ran. The late script saved nothing. An initial pilot lost a short-lived PID during sampling. The final harness resamples the complete tree on a race. We did not measure how often sites use qualifying rules. The result is a conditional saving on this synthetic workload.

## Frame loading

In the [27 frame trials](bench/runs/frames-0.6.0.json), parser-created and script-inserted frames with a source always requested it before scrolling, with or without a document-end hint. Native lazy loading specified at creation worked. A hint also worked when set before a delayed source assignment, but the former engine required an existing source to check its origin. Feather now leaves frames alone. Rewriting URLs or guessing the future origin would change site behavior.

---

## Historical results for 0.5.1

## What changed

This build keeps motion-only registration, batched animation reads and writes, simpler media and application checks, closed-tab cleanup and an early exit for grid applications. It preserves per-effect keyframe checks, computed styles, the bounded DOM walk, JSON validation and exact ad URL matching. One shorter distance applies to rendering only. See the [test instructions](docs/bench.md).

The [installed comparison](bench/runs/selected-0.5.1.json) ran three rotations of 16 focused cases on Apple silicon with Chrome for Testing 161.0.8219.4. Each cell opened a fresh browser. Both extensions ran Balanced with all three page options on. Filtering was off. CPU is the median renderer main-thread time in ms and RAM is the median sum of renderer footprints in MiB. Positive deltas indicate extra work or memory. Small samples cannot establish universal gains.

| Case | Stock CPU | 0.5 CPU | 0.5.1 CPU | CPU vs 0.5 | RAM vs 0.5 |
|---|---:|---:|---:|---:|---:|
| resize | 653.5 | 188.4 | 179.5 | -4.7% | -0.7 |
| spreadsheet | 116.5 | 108.5 | 111.3 | +2.5% | -0.1 |
| grid | 121.0 | 127.1 | 132.8 | +4.5% | +0.5 |
| read | 62.8 | 68.0 | 65.3 | -3.9% | +0.9 |
| column | 661.5 | 183.2 | 181.0 | -1.2% | -1.1 |
| forms | 23.1 | 25.0 | 25.7 | +3.0% | -2.3 |
| transform | 26.2 | 32.0 | 31.3 | -2.3% | -0.1 |
| loops | 132.8 | 54.4 | 53.9 | -0.9% | +0.0 |
| motion | 105.0 | 36.6 | 38.1 | +4.3% | +2.0 |
| late | 51.4 | 38.9 | 40.1 | +3.0% | +0.0 |
| gallery | 51.6 | 39.8 | 37.9 | -4.9% | +0.3 |
| heading | 48.9 | 38.9 | 38.4 | -1.4% | +1.3 |
| loaded | 54.0 | 52.7 | 52.8 | +0.3% | -0.8 |
| pair | 88.9 | 93.7 | 96.1 | +2.5% | +0.3 |
| triple | 112.2 | 123.2 | 125.7 | +2.0% | +0.2 |
| burst | 149.8 | 132.7 | 131.7 | -0.7% | -0.2 |

The 0.5.1 resize median was 4.7% lower than 0.5 in this small sample. A version gain of that size remains unproven. The renderer footprint showed no consistent general improvement. The grid took 5.7 ms longer than 0.5 and 11.8 ms longer than stock in this small comparison. Grid protection keeps the application untouched. It does not establish a speedup. The original spreadsheet case did not reproduce its earlier 8.7 ms gap against stock.

## Where the changes help

A [separate eight-pair test](bench/runs/activation-0.5.1.json) used the raw engine to scan blocks containing a button at the end. Structural rejection before style checks took 1.81 ms compared with 5.68 ms, faster in eight of eight pairs. Restoring 160 animations took 0.62 ms down from 1.34 ms. Restoring 360 took 1.06 ms down from 3.26 ms. Both improved in eight of eight pairs. Activation itself was slightly slower at 360 loops, 13.12 ms against 12.76 ms. We kept batching for the lower cost of restoring animations when Feather steps aside.

The regression suite covers fixed and sticky descendants in scoped CSS, live regions, logical overflow, traversal depth, animations sharing a name with different keyframes, malformed and escaped profile events, exact URL scope and cleanup of closed tabs. These protections matter even when removing them would reduce measured CPU.

## Cost before a page opts out

The spreadsheet already declares an application role. The new grid has a grid role and an empty decorative icon. In a [separate eight-pair comparison](bench/runs/overhead-0.5.1.json) both cases exited before installing page listeners. Chrome created an isolated world on every enabled page and none on paused pages. The table shows the median of enabled minus paused within each pair. These are measurements for this setup, not fixed V8 costs.

| Workload | Startup CPU Δ ms | 32 edits CPU Δ ms | Used JS heap Δ KiB |
|---|---:|---:|---:|
| spreadsheet | +1.49 | -2.37 | +350 |
| grid | +1.97 | -1.71 | +357 |

Neither page used an active optimization during editing. Negative edit deltas can reflect ordinary timing variation. Section exclusions avoid injecting scripts at navigation. A runtime check can only stop further work. Use an exclusion for a frequent app section or leave the host off.

## Rendering distance

The [initial paired test](bench/runs/distance-0.5.1.json) changed only the rendering margin. The mixed sequence varied, so the [follow-up](bench/runs/mixed-0.5.1.json) added 12 pairs to its original six. Each row measures raw engine activation plus 32 foreground frames. The engine verified geometry and screenshots matched after undo. The live extension waits for repeated width changes before rendering in Balanced.

| Sequence | Previous margin CPU ms | Shorter margin CPU ms | Shorter margin wins |
|---|---:|---:|---:|
| resize | 83.0 | 73.5 | 6/6 |
| scroll | 45.9 | 36.2 | 5/6 |
| combined | 51.1 | 53.4 | 8/18 |

With an 800 px viewport, the first eligible text block can now start at 1,600 px from the top instead of 2,400 px. This targets sustained reflows. The mixed sequence cost an additional 2.3 ms at the median. The media threshold stayed at 2,400 px. The test uses synthetic content and does not measure real-world battery life.

---

## Historical Feather 0.5 report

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
