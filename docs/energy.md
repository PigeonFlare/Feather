# Energy Saver, idle animation callbacks and background tabs

**Follow-up.** We built and tested a [native Chromium prototype](fork.md). This earlier screen includes startup work in its first idle interval. The 26% Stripe control gap below is a median. Individual control differences were much larger. The page script occupied the same order slots as a repeat control in another run with different probes. Stripe's apparent third-round idle win nearly matches that earlier untreated visit. The two studies cannot isolate a script effect by comparing those slots. Deferrals were missing or rare on several pages. The short group results also cannot establish equal reclamation after collapse and discard. The follow-up adds a controller-only baseline, process tracking and previously viewed tabs.

**Chrome's Energy Saver substantially reduced active CPU on five selected sites. The extension-style prototype failed both the coverage and compatibility gates.** Collapsing a group saved memory in a separate test. No new feature ships in Feather.

[Reproduction commands](bench.md#frame-rates-and-tab-groups) · [Page prototype](#can-a-page-script-recover-the-saving) · [Background tabs](#twenty-background-tabs) · [Method](#how-we-tested-the-active-tab)

## Chrome's built-in setting

All 45 visits passed the content, scroll, focus and cadence checks. On each site we saw about 120 Hz for both untreated visits and 30 Hz in Energy Saver. Combined CPU fell at least 10% in **15 of 15** paired comparisons. The five pages are animation-heavy and the display is fast. These are favorable conditions for a frame limit.

Rates are whole-browser CPU milliseconds per second. Each triplet is the median for control A / Energy Saver / control B. The last column is the median paired saving across the entire timed window against the lighter control in each round. Its percentage cannot be calculated from separate medians.

| Page | Idle CPU ms/s | Scrolling CPU ms/s | Combined saving |
|---|---:|---:|---:|
| GitHub | 371 / 144 / 371 | 662 / 359 / 693 | 52.7% |
| Stripe | 778 / 334 / 534 | 1,158 / 644 / 1,180 | 52.0% |
| Apple iPhone | 237 / 116 / 261 | 759 / 360 / 768 | 53.5% |
| Cloudflare | 572 / 250 / 549 | 1,315 / 588 / 1,253 | 54.6% |
| Mozilla | 96 / 53 / 101 | 333 / 189 / 341 | 41.5% |

The noisiest page was Stripe. Its median control gap during idle was 26%, and its weakest combined saving was still 32%. Across all 15 comparisons the smallest combined saving was 25.4% on Mozilla. Lower CPU while scrolling can simply mean fewer visual updates. We would not describe that as faster scrolling.

[First screen data](../bench/runs/energy-mac.json) · [Exact first harness](https://github.com/PigeonFlare/Feather/blob/354f8f038973314299852971d0daea961fac567f/bench/energy.cjs)

## Can a page script recover the saving?

The [follow-up](../bench/runs/energy-cap-mac.json) used another three rounds. This time the arms were one untreated visit, the native Energy Saver reference and a [lab script](../bench/lab/idle-frames.js) installed before page code on the exact top-level origin and path. This models a main-world script. It omits the installation and permission workflow and overhead of an actual extension. We limited the prototype to idle periods so interactions could keep full speed.

The script recognizes a loop when the running callback requests itself again. It reschedules early repetitions on native animation frames until about 33 ms has elapsed. It gives one-shot callbacks their ordinary schedule, tracks cancellations and restores full speed during interaction and for 900 ms afterward. Changing callback identities, workers and browser-managed animation can escape the cap. Deferred calls still require the browser to schedule work, unlike limiting frame production inside Chromium. The test logged deferrals after the cadence probes to distinguish slowing a probe from actually affecting site work.

Each visit adds a brief repeating-callback calibration before measurement, a passive wheel listener and a frame-gap probe active during scrolling. The wheel metric measures event timestamp to listener delivery. The gap measures time between callbacks. Neither measures hardware input-to-display latency. Compare the three arms **within** this second study. The native reference has lower scrolling cadence by design.

Positive percentages indicate less CPU than the control from the same round. The last column counts median idle deferrals after calibration. Several deferrals can belong to one invocation.

| Page | Native combined | Script combined | Script idle | Script scroll | Rounds ≥10% combined with deferrals | Deferrals |
|---|---:|---:|---:|---:|---:|---:|
| GitHub | 52.6% | 15.9% | 27.1% | 5.2% | 2/3 | 416 |
| Stripe | 54.2% | 26.5% | 48.6% | 2.5% | 3/3 | 604 |
| Apple iPhone | 58.3% | 3.5% | 1.4% | 4.4% | 1/3 | 9 |
| Cloudflare | 56.1% | 3.9% | 7.9% | −2.2% | 0/3 | 217 |
| Mozilla | 38.4% | 4.8% | 8.1% | 3.3% | 0/3 | 0 |

**Two of five sites cleared the script's CPU screen.** We required three with at least two rounds each above the 10% threshold and observed site activity. GitHub's individual changes were 44.6% more CPU followed by 15.9% and 26.2% less. GitHub's text lengths also varied across visits. We cannot attribute those changes to the script alone. Stripe was the one consistent win, saving 19–28% combined and 47–50% idle. Mozilla's calibration reached 30 Hz while actual idle deferrals were zero. Cloudflare was the inverse case. The repeating calibration still ran at 120 Hz even with recorded deferrals during idle. We did not identify the cause.

All follow-up visits scrolled 1,260 px. Median control counts matched on all sites. Across sites, the median within-visit 95th percentile gap during scrolling ranged from 9–18 ms in controls, 9–17 ms with the script and 34–35 ms with native Energy Saver. The wheel event delay in the native arm was also higher, 94–101 ms versus 25–52 ms in controls. The automation uses synthetic wheel input every 125 ms. These values should not be extrapolated to physical trackpads. We did not interact with real account, payment or form controls.

### A compatibility failure even with fast input

In the [loopback check](../bench/runs/cap-input-mac.json), a Continue button enabled after 30 callbacks. Its median unlock time rose from **246 to 976 ms** across four alternating pairs. Every capped trial took at least 974 ms. A second loop using elapsed time to target 250 ms finished in 254 versus 272 ms. A script cannot reliably infer whether repeated work is a decorative frame or a prerequisite for enabling a button. A longer grace period could hide this particular case but would miss an equivalent sequence started later.

Text entry, clicks, scroll progress, two one-shot callbacks in order and simple cancellation worked in all eight trials. Median key event to next callback was 1.6 ms untreated and 1.1 ms capped. This limited fixture found no typing penalty. It does not rule out problems in editors or establish visual latency. The delayed button alone fails the gate. Energy Saver could also delay frame-count-dependent logic. We did not run it in this button test.

Keep the code in the lab. A future Chromium experiment could coordinate browser-level throttling of expensive, opted-in rendering roots only while idle and restore normal cadence before input. A native implementation would still need to pass the delayed-control test and respect existing frame limits. There is no evidence of a safe generic implementation for Feather.

## Twenty background tabs

The [short test](../bench/runs/group-idle-mac.json) used nine new visible browser profiles and a temporary local controller. Three rounds rotated the order of expanded, collapsed and discarded groups. The 20 pages in each group were 350-section loopback documents. Ten were static and ten updated their titles every two seconds. We kept the controller in front, attached no debugger to the documents and checked the actual frozen and discarded tab counts. We measured five whole-browser physical footprint samples from 3.5 to 11.5 seconds after the action using macOS `ri_phys_footprint`. Each RAM figure is the median across trials of the trial's median. The CPU interval includes residual startup activity.

| Group | Frozen / discarded | RAM MiB | CPU ms/s | Return ms | New page request on return |
|---|---:|---:|---:|---:|---|
| Expanded | 0 / 0 | 861 | 79 | 14.5 | Never |
| Collapsed | 20 / 0 | 750 | 63 | 14.4 | Never |
| Discarded | 0 / 20 | 753 | 59 | 37.3 | Every time |

The RAM difference between expanded and collapsed was present in all three rounds, about 111 MiB between medians. CPU was lower in only two of three. The CPU rates overlapped and we cannot claim a reliable CPU advantage. Return timing starts with the activation command and ends when the server hears from the first tab after two visible animation callbacks. The local server favors reloads. Actual pages can require a network round trip, authentication or reconstruction of lost state. We did not measure 20 distinct sites, audio, downloads, form persistence or hour-long Memory Saver behavior.

Despite confirmation that all 20 tabs were discarded, the short test still showed 32–33 processes. These are whole-browser measurements while startup and cleanup are still underway. [Exact short harness](https://github.com/PigeonFlare/Feather/blob/51918b8b217e5857b76969160447296995330221/bench/group-idle.cjs)

We [repeated each state once](../bench/runs/group-long-mac.json) with 64 seconds of measurement. In the last ten seconds the median footprints were **730 MiB expanded, 618 MiB collapsed and 618 MiB discarded**. All three ended with 28 processes. Whole-window CPU was 60, 56 and 60 ms/s. Even after waiting we observed no additional memory saving from discarding this particular small, same-origin workload. The tab API reported 20 discarded, and activating the first required a new document request. A reload and total process reclamation are distinct observations. We did not establish which allocations Chrome retained or whether a different use of automation would change this result.

For a user who already organizes tabs, manually collapsing a group is worth trying. This avoids a Feather permission request or an automatic change to their workspace. It does not establish a case for an extension that collapses groups or discards arbitrary tabs in the background.

## Why these comparisons matter

The [November 50-tab comparison](https://cleanmymac.com/blog/firefox-vs-chrome-ram-usage) reports 9.20 GB in Chrome and 3.74 GB in Edge after a five-minute wait. Even with **one** tab the readings were 1.97 GB and 0.61 GB. The author used clean profiles and three trials, and reported substantial swapping. Those data support testing browser policies. They cannot isolate how much of the difference came from sleeping tabs. Activity Monitor's momentary Energy Impact also cannot predict battery life for this workload.

[Edge distinguishes sleeping from discarding](https://blogs.windows.com/msedgedev/2026/12/16/edge-makes-the-most-of-your-memory-with-improved-sleeping-tabs/). [Chrome freezes eligible collapsed groups](https://chromium.googlesource.com/chromium/src/+/4158818c36295555c2fa9a8c6a39165d1c2c431f) and [exposes the tab states](https://developer.chrome.com/docs/extensions/reference/api/tabs). The three states have different consequences for a page with an open draft or a timer. A group can also include tabs the user expects to keep running.

Mozilla's [macOS scheduling change](https://bugzilla.mozilla.org/show_bug.cgi?id=1895985) is relevant. [Chromium already assigns background roles and macOS quality-of-service policies](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/base/process/process_mac.cc). A helper targeting process IDs would need evidence of an additional energy saving and a way to protect foreground work in a shared renderer. Our [process-sharing trial](browsers.md) found a foreground stall under contention. We left scheduling, site isolation and JavaScript memory policies alone.

## How we tested the active tab

The five signed-out pages were chosen because of their motion. Each visit used a fresh page in one disposable visible Chrome for Testing window on AC power. We verified uBlock Origin Lite rulesets and Maximum Memory Saver, then let setup activity settle for 40.5 seconds. There was no installed Feather. The same warmed profile and cache were shared by all arms. Two untreated visits estimate variability within that profile. Each condition ran first, second and third once per site across three rounds. Requests, page variants and temperature can still differ.

[Google's instructions](https://developer.chrome.com/blog/memory-and-energy-saver-mode) mention an old availability flag. Neither the installed Chrome 159 nor Chrome for Testing 161 exposed it here. We enabled internal debug pages through Chrome's own UI in temporary profiles, used the battery saver toggle in `chrome://discards` and checked the resulting cadence. In both versions the first click from the AC default left callbacks near 120 Hz, the second reached 30 and the third restored 120. Counting clicks alone would have mislabeled a control. [The toggle implementation](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/ui/webui/discards/discards_ui.cc#548) distinguishes a disabled setting from the other states.

The display reported a 120 Hz maximum. The harness samples requestAnimationFrame timestamps for about 300 ms on the control page and again on each target. This measures delivered callbacks, not physical panel refresh. The probe stops before CPU timing. After DOMContentLoaded and a 1.85 s wait, each trial samples cadence, measures 2.4 s without input and sends twelve 105 px wheel deltas over 1.5 s. Rates are milliseconds of process CPU per elapsed second across Chrome's reported process tree, including the GPU process's CPU time. Short-lived processes can escape endpoint sampling. These figures omit hardware GPU work, actual energy, startup and time to first paint.

We reject a visit for loss of app focus, page blur or hiding during measurement, missing scroll progress, invalid content or unconfirmed cadence. A local monitor checks the browser PID through app activation notifications and 100 ms polling. The page observer runs in an isolated world with simulated focus disabled. We record no app identities, URLs from personal profiles, page text or screenshots. Site text and control counts are diagnostics. Equal counts alone cannot establish full compatibility.

For each round we compare the combined CPU rate with the **lower** of the two control rates. The prototype gate requires all three rounds, at least 10% savings against both controls in at least two rounds per site and at least three qualifying sites. We also show idle and scroll separately. This is a screening threshold for a follow-up experiment. Three rounds are insufficient to establish a population effect.

## What Chrome can do internally

Chrome's [Energy Saver implementation](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/chrome/browser/performance_manager/user_tuning/battery_saver_mode_manager.cc#80) requests 30 Hz for the whole browser and also changes freezing policy. Chromium's [internal frame throttling API](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/content/public/browser/frame_rate_throttling.h#36) can target selected rendering roots and descendants. It replaces a shared list, so any new policy must coordinate with existing throttling and preserve more restrictive policies. This is C++ browser code, unavailable to an ordinary extension. Neither a browser rebuild nor changes to the installed app were part of these tests.

[WebKit's historical cross-origin frame policy](https://bugs.webkit.org/show_bug.cgi?id=170534) targeted particular frames and responded to interaction. Applying a blanket limit to the top page has a wider effect. Skipping alternate callbacks gives 60 Hz at 120 and 30 Hz at 60. Sites that advance by frame count rather than [elapsed time](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) can change speed. Worker animations, CSS, video and browser compositing also operate outside a top-level JavaScript wrapper.

## One correction about V8

The often quoted 22% less memory and 120% more CPU come from **different variants** in [V8's 2019 engineering report](https://v8.dev/blog/v8-lite). The CPU regression came from disabling feedback allocation entirely. V8 switched to lazy allocation, including in Lite mode. The 22% figure is V8 heap size on an Android Go device. Neither figure is a measurement of today's whole-browser footprint or CPU on this Mac. That removes the numerical argument against testing modern low-memory policies. It provides no basis to enable them in production.

In [the V8 revision pinned by Chrome 159](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.113/DEPS), [Lite implies both JIT-less execution and size optimization](https://chromium.googlesource.com/v8/v8/+/ac27cdef9f6b34eb0df0842974001cc4fcca4dbc/src/flags/flag-definitions.h#451). If memory policy is revisited, isolate size optimization first and measure garbage-collection pauses and interaction CPU. Combining the two obscures whether any regression comes from compilation or memory management.
