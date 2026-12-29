# Feather 0.9.0 on 20 public pages

**Leave Auto off globally.** Auto paused animations on Cloudflare, a site that informed its design. We saw no intervention on the other 19 pages and no repeatable saving over uBlock Origin Lite with Maximum Memory Saver. These data cannot support an estimate of 0–1% savings for your browsing, either.

## What changed in the benchmark

[All 25 sessions and 100 visits](../bench/runs/field-0.9.0.json) passed the page, registration and tab-return checks. Each session opened four real pages one at a time, scrolled, left them open and returned to the first. Five setups each visited the same five groups. No personal history or accounts were used. Auto had permission for the 20 exact public origins in a test copy. Both setups with Auto held 204 animations on Cloudflare before and after scrolling. Neither held any videos at the observation points. Short interventions between samples could be missed.

The main question is what adding Feather saves for someone already using uBlock Origin Lite and Memory Saver. **Stack** below means uBlock Origin Lite with six rulesets and Memory Saver on Maximum. **Repeat** is an independently configured copy of Stack. Plain Chrome had Memory Saver off. The extension workers had settled before the first group. No Feather worker was present at a session boundary. Worker activity during the session is included.

| Change | CPU time | Time-weighted RAM | Sampled peak RAM | Lower CPU / RAM out of 5 |
|---|---:|---:|---:|---:|
| Stack → Stack + Auto | +0.62% | +2.60% | +0.70% | 1 / 2 |
| Repeat → Stack + Auto | +1.00% | +1.33% | +0.28% | 2 / 1 |
| Typical absolute gap between identical stacks | 1.28% | 3.43% | 2.87% | — |
| Plain Chrome → Auto | −4.84% | −4.40% | −1.51% | 5 / 5 |
| Plain Chrome → Stack | −21.96% | −9.76% | −19.66% | 4 / 4 |

Values are medians of within-group percentage differences. Negative favors the second setup. Absolute gaps describe variability and are not confidence bounds. Relative to Stack, adding Auto ranged from −0.12% to +3.34% CPU and −5.66% to +9.79% mean RAM. Pooling all five sessions gives **+1.50% CPU and +0.68% mean RAM**. All five pairs also passed the stricter text-length and scroll comparison. With the Cloudflare group removed, the median changes were +0.33% CPU and +3.91% mean RAM.

First contentful paint was 7.05% later versus Stack and 4.57% earlier versus Repeat. The median absolute difference between the two baselines was 13.91%. Tab return to two animation frames was 3.85% quicker versus Stack, with an identical-stack gap of 7.52%. These data establish neither a responsiveness improvement nor a reliable regression. The first tab in each session retained its scroll position. None reported being discarded.

### Why I would discount the plain Chrome result

Auto used less CPU and RAM than plain Chrome in all five groups. The largest CPU difference, 30.57%, occurred in the developer group where Auto observed no work to do. The plain run lasted 18.88 seconds versus 17.46 seconds with Auto and loaded a different mix of small frames. Even the four groups without an observed intervention showed a median 4.95% CPU reduction. The measurement is real. Its attribution to Feather is weak. Plain Chrome did not have a second independent control. Live pages, ad auctions, prior cache state and timing are uncontrolled. The separate Stack control cannot bound the variance of plain Chrome.

| Four tabs, in order | Stack CPU s | With Auto s | Stack mean MiB | With Auto MiB |
|---|---:|---:|---:|---:|
| Wikipedia, BBC, Hacker News, The Verge | 8.27 | 8.27 | 861 | 906 |
| GitHub, MDN, W3Schools, Bootstrap | 8.80 | 8.79 | 948 | 973 |
| Steam, Twitch, Giphy, Apple | 15.63 | 15.73 | 1,379 | 1,300 |
| Mozilla, NASA, National Weather Service, Microsoft | 7.02 | 7.21 | 866 | 951 |
| Cloudflare, Slack, Notion, Stripe | 16.99 | 17.56 | 1,404 | 1,374 |

Chrome for Testing 161.0.8219.4 ran headless on Apple silicon. The verified Chromium uBlock Origin Lite archive was 2026.1228.1533, SHA-256 `df2da56b58a3322df722771caad81fdf334a482f44254f9f010956d978a7daf0`. The extension source digest was `f3c744e26aec3399e3b6812de3a397161b04e5b5e0cdaafdb4a5a37e358a44e6`. See the [protocol and commands](bench.md#public-sessions-for-090).

## Where idle CPU went

[CPU profile summaries](../bench/runs/field-trace-0.9.0.json) cover a four-second window starting about 2.3 seconds after DOM readiness and another about 12.3 seconds after readiness. One signed-out stock visit per site. Values below are **milliseconds of CPU over four seconds**. The GPU column measures CPU consumed by the GPU process. It cannot tell us device utilization or battery impact.

| Site | Main thread, early → late | Renderer processes, late | GPU process, late | All processes, late |
|---|---:|---:|---:|---:|
| GitHub | 911 → 806 | 1,262 | 1,040 | 2,366 |
| Cloudflare | 1,348 → 1,316 | 1,958 | 721 | 2,685 |
| Steam | 581 → 563 | 1,758 | 487 | 2,259 |

- **GitHub.** Both videos stayed paused. The JavaScript samples include matrix updates and WebGL drawing calls. The GPU process alone used more CPU than the renderer main thread. The profile points toward graphics work but cannot assign that process's entire cost to a specific canvas.
- **Cloudflare.** The later window spent about 634 ms recalculating styles and 17 ms on layout. There were 228 running animations at its start, and one video advanced 120 frames. Even eliminating all the measured layout time would leave most work in place. The profile does not identify how much style work belongs to the 204 circles.
- **Steam.** There were 44 video elements, one playing. The later window recorded about 95 additional frames and less than 1 ms of script execution. Most renderer CPU was off the main thread. Counting tags overstates the number of active players.

These are separate profiling visits. Do not sum sampled JavaScript stack weights, Chrome task categories and process CPU. They overlap. Neither profiling nor a correlation between scrolling and lower CPU proves a particular script is safe to suppress.

### Scroll away and return

The [separate scroll check](../bench/runs/field-scroll-0.9.0.json) used Playwright's 1280 × 800 viewport and three roughly three-second windows. The CPU profiles used a browser window set to 1280 × 800. Browser flags and viewport behavior can differ. The numbers are useful within a visit.

| Site | CPU seconds at top → down 2,400 px → back | What changed |
|---|---:|---|
| GitHub | 1.07 → 0.41 → 0.87 | Visible canvases went 1 → 0 → 1. One video played in all three windows, unlike the profiling visit. |
| Cloudflare | 1.11 → 2.21 → 1.18 | The video moved offscreen and kept advancing. Total CPU rose while it was offscreen. |
| Steam | 1.31 → 1.01 → 1.15 | Playing videos went 1 → 0 → 1. Total video frames advanced by 71, 0 and 73. |

All 44 Steam players reported `preload="none"`, only one had buffered data and the observed media responses totaled 1.79 MiB. The transfer counter did not increase after the first window. This is weak evidence for widening preload rules on Steam. The observed GitHub and Cloudflare players did continue offscreen. Deliberately stopping a playing video could affect user intent, audio or page state. These observations do not justify that change.

## How common were useful embeds?

Across both checkpoints on all 20 pages, no cross-origin YouTube, Vimeo, map or social iframe met the 160 × 90 px screen-size threshold. The scan checks top-document iframe URLs and layout boxes. It misses nested frames, facades, shadow trees, late insertion and players served directly by a site. Small frames include ads and tracking. The only other large cross-origin frame was on BBC. A separate signed-out spot check found a viewport-sized privacy frame from `cdn.privacy-mgmt.com`. It should be left alone. This also illustrates why the automated scroll check alone cannot prove an unobstructed page. Dropping the entire BBC group changes the Stack → Stack + Auto comparison to +1.68% CPU and +0.23% mean RAM.

### A single player can matter

We deliberately placed **one real, paused YouTube embed** in a fixed-size slot on a local page. The browser had uBlock Origin Lite and Maximum Memory Saver. This measures the potential of delaying an embed. Feather did not block the player, and this page does not count toward the 20 public sites.

The [first pilot](../bench/runs/field-player-pilot-0.9.0.json) failed UI validation. A separate check identified the player variant's accessible Play video button. We added that selector and ran [one warm-up and four order-balanced pairs](../bench/runs/field-player-0.9.0.json). The test confirmed a paused player with visible controls in every loaded case. Playback itself was never requested.

| Window | Median paired change in time-weighted RAM | CPU change | Ending RAM change |
|---|---:|---:|---:|
| First 3.2 s, empty slot versus loaded player | −118.63 MiB (−22.13%) | −503.29 ms (−79.25%) | −85.32 MiB |
| Full 6.4 s, both sides load the player | −15.12 MiB (−3.14%) | −19.54 ms (−2.50%) | +6.90 MiB |

The initial RAM advantage exceeded 20 MiB in all four pairs. Once both players loaded, the final footprint was **higher** in every delayed run. The delayed player had only half as long to settle. These are short, warm-cache, whole-browser differences. Do not multiply them by the number of players or assume the first-window difference will persist. The test omits placeholder code, click latency, player APIs and site integration.

**Decision.** Keep click-to-load as a research option for embed-heavy pages. No matching large embed appeared in this field sample, and once both players loaded the median paired CPU and RAM savings were each below 5%. Neither a general Lite mode nor silently changing site behavior is justified here.

## Checking the 750 ms playback suggestion

In a [two-pair slow-feed check](../bench/runs/journey-lead-0.9.0.json) we waited 750 ms after scrolling and measured another two seconds from the requested play time. Median first frame was 28.5 ms stock and 27.5 ms with Auto. There were no stalls or dropped frames. **No preload limit remained active in either Feather run.** This timing cannot justify removing the 180 ms safety check. Weighted feed footprint was 28.39 MiB higher with Auto in this fresh-setup test. It did not isolate settings-worker cost.

The [older fast-feed result](../PERFORMANCE.md#historical-results-for-080) now includes the peak across every feed sample through playback. Its paired saving falls from 24.57 MiB before playback to 14.05 MiB over the sampled interval. Neither number includes the preceding article or later draft return.

## What this can and cannot decide

The field run screens for opportunity in a fixed, signed-out sample. The sites were selected for variety and accessibility, including a known positive. Homepages and technology sites are overrepresented. Four short visits in each group do not exercise long idle sessions, realistic tab pressure, private work applications, mobile browsing or sustained media playback. The data cannot isolate Memory Saver's contribution, show whether a native companion would help or predict a specific person's savings.

Keep the extension's permissions and page behavior unchanged. A useful next test would be a separate group of public article or course pages known to contain real players, paired with a group that has none. Measure never-played, partially played and fully played sessions separately, including time to usable controls, playback, scrolling, accessibility and restoration. Keep any screen for broad benefit independent of that deliberately enriched sample.
