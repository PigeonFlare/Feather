# Experimental Chromium fork on Apple silicon

> **Follow-up** — The [public pressure study](pressure.md) adds an unpatched build, a policy-disabled control and installed Google Chrome. The older guard missed a cross-origin iframe case. Keep these earlier patches for reproduction only.

**One result survived as a lab option.** Chromium sometimes reserved renderers after discarding their pages. Releasing those reservations after a five-second grace period saved a median **676 MiB for 20 already discarded local tabs**, with a cost of about **62 ms on a later reload**. We observed zero automatic discards on the 20 public reading pages. There is no general active-tab saving to claim.

We built three versions of Chromium 159.0.8154.113 for ARM64 on a 24 GB M4 Pro. The [final research patch](../bench/fork/grace.patch) contains only the discard experiment, off by default. The [first](../bench/fork/experiment.patch) and [second](../bench/fork/discard.patch) patches are independent reproductions of rejected alternatives. The Chrome extension, its permissions and the installed Google Chrome stay unchanged.

[Final results](#five-second-grace-period) · [Build and repeat](../bench/fork/README.md) · [Raw runs](../bench/runs/) · [Chrome and Firefox comparison](browsers.md) · [Earlier Energy Saver and page-script study](energy.md)

## What was compared

Within each experiment the native controls use the same release-mode executable with the experimental switches absent. That controls for compiler and branding differences. A separately compiled vanilla build was not part of this study. The switches are independent. The reference Energy Saver study uses Chrome for Testing 161.0.8219.4, which has its own implementation. Never compare its absolute figures with this build's. Feather was absent throughout.

The tests use disposable profiles, a private browser pipe, no personal session, normal sandboxing and unchanged site isolation. The Chromium harness uses a mock Keychain only for its temporary profiles. The [functional probe](../bench/runs/fork-check-mac.json) checked cross-origin iframe access and a separate iframe target, a worker, storage, text, a draft, focus, history and a minimal WebAssembly module. This is a narrow smoke test. It cannot certify compatibility or security.

**Do not install this development build for daily use.** All three bundles had local ad hoc signatures and failed strict deep signature verification. The baseline build did not advertise H.264 in the media support probe. Chrome account integration, DRM, automatic Google updates, signing and notarization are outside the experiment. No binary is published.

CPU is cumulative process time in milliseconds, or milliseconds per elapsed second for rates. A rate of 1,000 occupies one core. Short-lived processes that start and exit between polls can be missed. RAM is summed macOS process physical footprint in MiB at sample times, with incomplete samples retried. It is neither peak allocation nor a battery measurement. Process IDs are replaced by consistent numbers within each launch.

## V8 memory policy

The [first trial](../bench/runs/fork-heap-mac.json) rotates two unmodified controls, size mode and Lite mode over eight rounds. It builds 36,000 records, then filters, sorts, updates and lays out 48 batches. All rows had the same checksum and retained the draft. Each run uses a fresh headless process tree. The [follow-up](../bench/runs/fork-nursery-mac.json) limits young-generation semi-spaces individually while leaving the rest of the size bundle alone.

For each round we subtract the midpoint of its two controls, then take the median of eight differences. Negative values mean less usage. The RAM snapshot and total CPU include 1.6 seconds after work. Main-thread time covers the task itself. P95 is the within-run batch latency.

| Mode | Browser MiB | Main thread ms | Browser CPU ms | P95 ms | WebAssembly |
|---|---:|---:|---:|---:|---|
| Size | −25.39 | +97.66 | +143.43 | +3.70 | Pass |
| Lite | −43.28 | +304.10 | +444.56 | +11.05 | Fail |
| 4 MiB semi-space | −7.97 | −3.19 | −9.29 | −0.08 | Pass |
| 8 MiB semi-space | +1.56 | −1.05 | −27.51 | +0.05 | Pass |

Size and Lite used less settled RAM and more CPU in all eight rounds each. Lite failed even an empty WebAssembly module. A single post-work heap reading also ranked the modes differently from browser footprint. A heap snapshot alone would mislead here.

The 4 MiB setting looked promising. It won seven of eight rounds for main-thread time and settled footprint. After subtracting each run's starting footprint its memory saving was 4.94 MiB. We repeated the comparison at [128,000 records](../bench/runs/fork-large-mac.json), adding row IDs to the checksum because a correct result could now consist entirely of zero-amount records. At that size the 4 MiB setting saved **0.09 MiB** in growth, added **92 ms** on the main thread and **235 ms** of browser CPU, losing both CPU metrics eight times. The 8 MiB setting saved 1.86 MiB in growth and improved P95 by 1.57 ms, but cost 75 ms of CPU. We retain the normal heap policy.

## Twenty background tabs

The [local comparison](../bench/runs/fork-groups-mac.json) uses 20 distinct loopback hosts with text, an SVG and timers on half the pages. Each page was selected and signaled two animation frames before the next tab opened. The controller was then selected. No debugger was attached to an article. Maximum Memory Saver was configured in the test profile. Each of the four states ran in three launches with rotating order. The test browser was consistently in the background at the OS level during all 12 measured intervals. This represents switching away from the browser. We keep it separate from foreground results.

RAM and renderer counts are the median of the last five samples per run, then the median across launches. CPU is measured over the last 20 seconds. Return time ends after the first tab signals two frames through a local request. It includes network overhead.

| State after one minute | MiB | Renderers | CPU ms/s | Return ms | Reload |
|---|---:|---:|---:|---:|---|
| Controller only | 243 | 4 | 5 | — | — |
| Expanded | 1,138 | 24 | 72 | 26 | No |
| Collapsed | 989 | 24 | 58 | 26 | No |
| Discarded | 948 | 24 | 27 | 91 | Yes |

The collapsed groups had **zero tabs marked frozen**. Chromium [protects recently visible pages for five minutes](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/components/performance_manager/features.cc#227). The earlier study opened never-viewed tabs. We cannot assign the early RAM difference to freezing.

All three discard launches reported 20 discarded tabs. Returning fetched the test page a second time. Yet in every discard run 21 of 31 renderer IDs newly observed at the loaded snapshot were still present at 60 seconds, just as in both other loaded states. The footprint remained about 705 MiB above the empty baseline. A renderer ID alone cannot establish which document or cached resources it retained.

### Why discarded tabs can still cost memory

A [second discard experiment](../bench/runs/fork-discard-mac.json) compared unchanged launches, requesting in-place discard explicitly and closing the same synthetic tabs. All three conditions had three runs and the same background-window classification. They settled at **1,011, 1,006 and 325 MiB** respectively, with 24, 24 and 4 renderers. Chromium's [test configuration](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/testing/variations/fieldtrial_testing_config.json#20425) already enables in-place discard on this platform. Explicitly enabling it again is a control. It does not compare the two implementations.

We captured the change in Chromium's shutdown histogram. Both discard conditions logged exactly 20 visibility-handler delays and **1,280 pending-reuse delays per run**. Closing produced 20 visibility-handler delays and no pending-reuse delays. The [delay enum](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/content/browser/renderer_host/render_process_host_impl.h#619) and the [retry loop](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/content/browser/renderer_host/render_frame_host_impl.cc#1371) explain how an individual tab can record many failed attempts. This led us to test the [transient reuse policy](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/chrome/browser/performance_manager/policies/transient_keep_alive_policy.cc#117). It reserves a process when a main frame arrives and starts the expiry clock after the last main frame is removed. In-place discard can leave that frame in place.

### Public pages beyond the five-minute guard

In the [public group run](../bench/runs/fork-reading-groups-mac.json) we opened the same 20 signed-out reading URLs in two fresh profiles with Maximum Memory Saver and uBlock Origin Lite 2026.1228.1533. All 20 per profile reached the expected origin with a completed load and a nonempty title that passed basic challenge checks. These checks do not certify full content. Each tab was selected before moving on. The browser remained in the background during the measurements. We reversed page order and group order in the second launch.

Early observations at 38 and 56 seconds after switching to the controller showed no frozen tabs. We left the group expanded until 310 seconds. Each later observation started eight seconds after setting the group state and covered ten seconds, with six RAM snapshots. The table reports medians of the two within-state snapshot medians per sequence, plus both CPU rates in observation order.

| Launch | Expanded MiB | Collapsed MiB | Expanded CPU ms/s | Collapsed CPU ms/s |
|---|---:|---:|---|---|
| Expanded first | 3,174.29 | 3,174.21 | 3.52, 15.20 | 3.38, 3.06 |
| Collapsed first | 3,123.95 | 3,124.26 | 7.38, 3.19 | 6.22, 12.18 |

Every late collapse froze all 20 tabs. Expansion thawed all 20. Each state had 30 renderers. No tab was discarded. RAM differed by **less than 1 MiB** between states in both sequences, and CPU did not consistently improve. Closing all test tabs brought RAM down to 607 and 518 MiB, still above the initial 336 and 333 MiB. These observations cover quiet reading with the browser behind another app. They say little about busy web apps or memory pressure. We found no reason to automate tab management.

## Releasing the reservation

We built [a second browser](../bench/fork/discard.patch) from the same revision without the idle and pooling patches. The new switch observes an in-place discard already initiated by Chromium. For an eligible hidden, silent page in a single-frame renderer without workers, the transient policy gives up only its own speculative reservation. It uses the policy's asynchronous decrement. It never forces shutdown, changes a process lock, touches another owner's reservation or discards a tab by itself. Chromium retains the decision to shut down.

The [four-round experiment](../bench/runs/fork-release-mac.json) compares two untreated launches, the targeted release and disabling the whole transient policy as a diagnostic. All used previously selected synthetic tabs. We sampled at 4–40 seconds after discard and then activated all 20 in sequence. RAM is the median of five samples at 20–40 seconds per run, then the median across rounds. Return latency includes two animation frames and a loopback signal. The reload CPU covers the entire browser tree during the sequence.

| Mode | MiB | Renderers | Return median / P95 ms | CPU to restore 20 tabs |
|---|---:|---:|---:|---:|
| Control A | 1,009 | 24 | 81 / 89 | 4.09 s |
| Control B | 1,014 | 24 | 82 / 89 | 4.09 s |
| Release on discard | 335 | 4 | 144 / 153 | 6.44 s |
| Disable transient reservation | 336 | 4 | 145 / 152 | 6.44 s |

The targeted switch saved 602, 678, 682 and 677 MiB against the midpoint of each round's controls. It reduced the pending-reuse delays from 1,280 to 40 and recorded 20 successful shutdowns each round. The diagnostic that disabled reservations globally recorded zero such delays. This supports a specific cause for this build and fixture. It cannot establish which field trials are active in a particular Google Chrome installation.

Every arm had 80 successful returns in 80 attempts. Checks required a second request, the discarded marker, session storage, history state, article count and loaded SVG. The reload penalty was consistent. CPU during shutdown retries cannot be projected indefinitely because the retry loop stops. We would not switch off the transient policy globally or recommend immediate release as a default.
### Five-second grace period

We compiled the [third build](../bench/fork/grace.patch) separately. It keeps the reservation for five seconds. Before scheduling and before releasing, it checks for a simple inactive page without user edits, visible or audible content, capture, a pinned tab, active debugging, connected devices, child frames, workers or a shared process. It requires the same page, frame token and navigation, plus Chromium's discarded state at release. Destruction invalidates the weak references. It acts only when the transient policy and in-place discard are active. The patch has no setting, data collection or effect in Feather.

The [three-round confirmation](../bench/runs/fork-grace-mac.json) rotates the new switch and two untreated controls. We reopened the first tab about 800 ms after the 20 discards, then discarded it again. We captured seven snapshots, measuring steady footprint over the last five at 10–30 seconds. At 30 seconds we restored each tab in sequence. These were separate, previously selected synthetic pages in a consistently backgrounded browser. Results are per arm across three launches.

| Mode | Settled MiB | Renderer count | Quick return ms | Later returns median / P95 ms | CPU to restore 20 |
|---|---:|---:|---:|---:|---:|
| Control A | 1,016 | 24 | 101 | 82 / 88 | 4.13 s |
| Five-second grace | 337 | 4 | 102 | 144 / 151 | 6.40 s |
| Control B | 1,015 | 24 | 102 | 82 / 91 | 4.14 s |

The three within-round savings were **621, 682 and 676 MiB**. Renderer count was unchanged at the two-second sample and lower by 20 at seven seconds. Chromium recorded 20 successful shutdowns in each treatment launch. All nine quick returns and all 180 later returns passed the checks above. Three quick returns per arm cannot rule out a small latency penalty. Later returns consistently cost more.

The [immediate](../bench/runs/fork-recovery-mac.json) and [grace](../bench/runs/fork-return-mac.json) recovery probes also checked a second tab, forced same-site sharing, a cross-origin child, a worker, the absence of the transient policy and the older discard path. The old implementation replaces tab IDs. The first harness assumed a stable ID and failed on the untreated legacy path. We corrected it to use the returned ID and reran the suite. A fresh input value in a reloaded document is not proof of draft recovery. We checked the draft on the **other**, untouched tab. We did not test accounts, DRM, arbitrary web apps or memory-pressure crashes.

**Decision.** Keep only the guarded switch as a research option for a memory-constrained session where Chromium already discards simple tabs. Leave it off by default. Reopening all 20 pages costs about 2.3 extra seconds of aggregate CPU. No eligible discards means no demonstrated saving. The 20 public reading tabs above produced none. Do not turn the lab numbers into a normal-browsing percentage.

## Native idle scheduling

The first build requests a 30 Hz frame interval for selected rendering surfaces after 1.5 seconds of quiet. Input releases that request. The patch shares Chromium's throttle list, preserving a conflicting existing interval, and releases or avoids the request on navigation, hiding, capture, fullscreen, picture-in-picture and audio activity. The code uses a local fixture and five exact public URLs as its lab allowlist. We stopped at the failing local compatibility check and left the native switch off for public browsing.

All nine [initial window trials](../bench/runs/fork-frames-mac.json) had visible pages but failed the macOS foreground check. Even the controls missed the typing check. We exclude their CPU numbers. A [fresh headless run](../bench/runs/fork-controlled-mac.json) had a focused page, verified the input caret position and rotated the three arms. It is a controlled 60 Hz test with no desktop foreground claim.

| Three runs per arm | CPU ms/s during quiet animation | Quiet Hz | Scroll Hz | Quiet again Hz | After route change Hz | Button ready ms |
|---|---:|---:|---:|---:|---:|---:|
| Control A | 446 | 60 | 60 | 60 | 60 | 498 |
| Native idle | 300 | 30 | 60 | 30 | 60 | 979 |
| Control B | 413 | 60 | 60 | 60 | 60 | 498 |

The animated canvas used 33%, 26% and 28% less whole-browser CPU against the cheaper control in each round. Text and control counts, typed draft, click handler, scroll progress and same-document exit passed. The button was disabled for 30 frame callbacks. That doubled the wait before it could be used. Returning to full speed on input cannot recover callbacks already missed. The click was scripted after the button enabled, so success there does not neutralize the failure. A longer delay before limiting frames would leave the same problem for a control started later. We reject the policy.

## Bounded renderer sharing

The first build could exclude hosts with visible clients when Chromium considered bounded main-frame reuse. It did not migrate existing documents. Tabs in these tests share an origin and use a synthetic CPU stressor. When a barrier opens, each hidden tab computes 40 million square roots and the visible page measures callback gaps for 520 ms. The selected page changes from 0 to 1 to 4 and back to 0. We check text and draft preservation, and time the switch to a two-frame signal separately from frame gaps during subsequent work.

1. We excluded the [window run](../bench/runs/fork-pool-mac.json) from foreground comparisons. The browser lacked focus. A [headless stress run](../bench/runs/fork-stress-mac.json) still showed 11 renderers in each condition. A requested ceiling cannot establish that pooling happened.
2. [Launching page zero directly](../bench/runs/fork-direct-mac.json) yielded 10 renderers in the controls and nine with either ceiling. Only two main-frame decisions recorded bounded eligibility. Three reported prior DevTools attachment. Protecting the visible tab restored the control count. A forced process-per-site diagnostic reached six renderers and a 119 ms median first-page gap.
3. We replaced DevTools tab creation with a [temporary, permission-free opener](../bench/runs/fork-tabs-mac.json) using the tabs API. We delayed target enumeration until all five pages had loaded. All five bounded decisions recorded eligibility in Chromium's [admission histogram](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/content/browser/renderer_host/render_frame_host_manager.cc#377). The loopback and headless eligibility switches were confined to these offline fixtures. No isolation check was removed.

The last comparison has six launches per arm in rotating order. Each gap column gives the median per-run worst gap in the indicated phases. RAM is the total browser snapshot including the opener.

| Policy | Renderers | Initial MiB | End MiB | First page gap ms | Worst after switching ms |
|---|---:|---:|---:|---:|---:|
| Control A | 11 | 473 | 732 | 18.1 | 18.1 |
| Control B | 11 | 475 | 733 | 18.3 | 18.5 |
| Ceiling 2 | 9 | 424 | 681 | 46.2 | 44.1 |
| Protect visible, ceiling 2 | 9 | 422 | 681 | 18.3 | 46.9 |
| Ceiling 4 | 8 | 401 | 658 | 77.6 | 79.5 |
| Protect visible, ceiling 4 | 8 | 399 | 655 | 17.6 | 76.9 |

The protected four-frame case saved about 74 MiB at rest. Switching itself remained quick. Work in a shared renderer later blocked the newly selected page. These tasks intentionally amplify contention. They demonstrate a compatibility cost, without estimating its frequency in ordinary tabs. We reject both ceilings and the visible-client filter.

## Ordinary reading and the blank control

The [original Energy Saver screen](../bench/runs/fork-settled-mac.json) used 20 public articles, tutorials and discussions with uBlock Origin Lite and Maximum Memory Saver in Chrome for Testing. The page loaded, settled for 30 seconds and stayed open across two alternating pairs. We reversed the starting condition on alternating pages. Each window measures four seconds of process CPU. The cadence check uses callbacks before timing, then stops requesting frames. A pass requires at least **50 ms/s less browser CPU in both pairs** on at least seven of 20 pages. This is a decision rule for this study.

We monitored app switches, page focus, blur and hiding. The [six excluded visits](../bench/runs/fork-retry-mac.json) were rerun separately. Some first-screen work overlapped downloads and a low-priority local build preflight. Across the 20 valid visits the median saving was 52.56 ms/s for the browser and 43.01 ms/s for renderers. Nine pages met the raw threshold. But the [blank control](../bench/runs/fork-blank-mac.json) saved **68.98 ms/s** with no article at all. All four blank pairs exceeded the threshold. Only the Mars page exceeded that median by another 50 ms/s in both pairs. Subtracting a different visit's baseline cannot give an exact correction.

The first approach left chrome://discards in a second window during measurement. We changed it to navigate that window back to about:blank and wait 1.5 seconds before measuring. A same-window attempt failed the controller visibility check before measuring anything. We kept separate windows. The [visible blank repeat](../bench/runs/fork-park-excluded-mac.json) failed the foreground gate. We then ran a separate 60-to-30 Hz headless comparison with a visible and focused test document. Its [blank control](../bench/runs/fork-park-blank-mac.json) measured **−0.75 ms/s** across four pairs. The change of display mode and settling delay prevents attributing the difference solely to the diagnostic page.

In the [cleared-window repeat](../bench/runs/fork-park-read-mac.json) all 20 pages passed the document and cadence checks. The median across 40 pairs was **0.44 ms/s saved** for the browser and **0.08 ms/s more** for renderers. Only NASA's Mars page cleared 50 ms/s twice. This fails the seven-page gate. These are specific reading URLs, not necessarily the corresponding homepages. They are a public convenience sample, not personal browsing history.

Positive numbers below mean less CPU with Energy Saver. Each column gives the first and second within-visit differences in ms/s. The visible and headless results are separate studies.

| Reading page | Diagnostics open, visible | Diagnostics cleared, headless |
|---|---:|---:|
| wikipedia | 50.6 / 54.7 | 19.6 / 14.1 |
| howstuffworks | 26.8 / 25.9 | 6.4 / 7.2 |
| patagonia | 18.8 / -3.9 | -2.6 / -0.4 |
| ourWorldInData | 19.2 / 29.1 | 1.1 / 0.7 |
| harvard | 17.4 / 23.1 | -1.8 / 0.2 |
| mit | 35.4 / 27.3 | -0.8 / 0.0 |
| freecodecamp | 29.9 / 47.1 | -3.3 / 1.1 |
| javascript | 109.3 / 107.5 | 0.0 / 1.0 |
| react | 41.0 / 50.6 | -9.1 / 0.7 |
| w3schools | 54.5 / 58.1 | 8.4 / 8.5 |
| hn | 54.6 / 45.7 | -2.3 / 0.1 |
| python | 72.4 / 33.8 | -0.5 / 0.9 |
| github | 33.7 / 31.1 | -3.9 / 1.1 |
| mars | 1061.6 / 760.5 | 154.4 / 125.3 |
| nps | 79.1 / 35.1 | -2.0 / 1.0 |
| webdev | 78.5 / 73.7 | 0.2 / -0.2 |
| go | 68.1 / 96.9 | -2.3 / 0.0 |
| kubernetes | 96.0 / 82.8 | 1.4 / 4.2 |
| apple | 68.4 / 66.2 | -2.7 / 0.2 |
| pythonDocs | 71.2 / 80.3 | 0.8 / 1.5 |

The evidence supports an unusually busy page benefiting from the native browser mode. Energy Saver changes browser-wide behavior. These numbers do not transfer to the per-surface patch. A clean visible 120 Hz repeat would be needed to separate display rate from diagnostic overhead.
