# Site-specific Calm experiment and withdrawal

**Feather 0.10.1 removes the Cloudflare action introduced in 0.10.0.** Reload a tab after upgrading if the old action was active. The measured CPU savings apply to a lab experiment. No Calm strategy is enabled in the current extension.

## Why we withdrew the button

We reproduced the following failures in a disposable Chrome profile using the 0.10.0 popup and a local page with a real looping video. These are controlled counterexamples. We did not observe a live Cloudflare user encounter them.

- With Auto active, focusing a text field put the page controller into its protected state. The popup hid Resume while the video remained held. Resume page also failed while the field had focus. Manual decoration mode could suppress the button whenever the background video played.
- When the page independently set the rate to zero, Chrome emitted no new rate-change event. Feather could not tell that the page also wanted zero. Releasing the hold restored speed one and frames began advancing again. A normal pause or an explicit *different* nonzero rate remained respected. Keeping Resume visible would have fixed only the first problem.
- Any site configuration change could release the hold, including changes unrelated to the current page. The benefit was limited to one URL with a playing video. The timings excluded opening the popup and using its controls.

The [archived action](../bench/lab/calm-action.js) and the original [0.10.0 file](https://github.com/PigeonFlare/Feather/blob/6c248195af9e3ba305657177468c1e4621a71146/extension/calm-action.js) have the same SHA-256 recorded in both video runs, `e493e8447b43a552c21661bba9097babab5c6d985ef6d68ceef1830f29951a07`. [Reproduction instructions](bench.md#site-specific-calm-and-direct-pause) cover the legacy popup and the current package.

## What the button saved

In [four fresh documents after warm-up](../bench/runs/site-video-warm-0.9.0.json) on the same signed-out homepage, the action saved a median **20.6% of whole-browser CPU**, or **94 CPU ms per second**, while stationary at the top. Each pair alternated which action came first. The scan checked eligibility and changed nothing. Each measurement lasted ten seconds after a 350 ms settling period. The same browser instance and profile were reused.

| First action | Scan CPU ms/s | Held CPU ms/s | CPU saved | New frames during hold | New frames in 0.8 s after release |
|---|---:|---:|---:|---:|---:|
| Scan | 467.51 | 383.78 | 17.91% | 0 | 24 |
| Hold | 465.25 | 390.13 | 16.15% | 0 | 25 |
| Scan | 443.36 | 335.16 | 24.40% | 0 | 23 |
| Hold | 447.83 | 343.85 | 23.22% | 0 | 25 |

The controls produced 300–301 frames per window. In pairs one and three those control windows directly show playback before the hold. Pairs two and four started with the hold. Their prior playback is inferred from the player's state and frame count. In pair four system load was about 4.5 percentage points lower during the hold. Pair one had nearly equal load and still saved 17.9%. All four pairs cleared 10% and 20 ms/s, with unchanged text, control signatures, page height and active element at the checks. Mean browser footprint was lower by a median 217 MiB during holds, but peak footprint was higher in one of four holds (pair two, +12.69 MiB). The test does not isolate video buffers, allocator behavior or other page state. We do not claim a lasting RAM reduction.

**Eligibility matters.** In [four earlier documents](../bench/runs/site-video-cold-0.9.0.json) where Cloudflare was the first public site visited in a fresh profile, its video stayed paused with zero frames. The action declined every time. Paired CPU differences still ranged from −34 to +20 ms/s, showing how much timing can vary without an intervention. These are separate visits, so they cannot replace a second control with the video playing. In a separate diagnostic, the site checked estimated downlink at startup and skipped video below 3 Mbps. Chrome reported 1.6 Mbps at startup and 10 Mbps later. We did not record startup downlink in the first four documents, so the exact cause there is uncertain. The warm run opened GitHub, Apple and Stripe first, as in the serial study. Chrome reported 10 Mbps at startup on each Cloudflare visit. We did not force the player to load or spoof the network.

The live test invoked the same isolated action from a staged copy of 0.9.0 with temporary access. The code was moved unchanged into 0.10.0. A separate local test exercised the actual popup with pre-granted access. The live benchmark excluded popup startup and did not test Chrome's temporary permission grant UI, every page variant, scrolling during the hold or a redesign. The effect applies only while this video would otherwise play. There is no demonstrated gain across typical browsing.

## How to read these results

We tested signed-out public pages in one visible Chrome for Testing window on Apple silicon. The disposable profile had uBlock Origin Lite and Maximum Memory Saver enabled. Chrome's own reduced-motion emulation was the reference. It was never available to Feather. Controls had an inactive copy of Feather. All extension prototypes used only existing permission types. The lab pre-granted the selected origins and did not exercise a real permission prompt.

An earlier run stopped after 132 attempts. Its focus checks covered only two instants. We set those timings aside, changed GitHub's candidate after the first one failed to stop the canvas and narrowed Cloudflare's experiment to one video. The [fresh run](../bench/runs/site-calm-0.9.0.json) is independent of those earlier numbers.

- The [method](bench.md#site-specific-calm-and-direct-pause) puts all strategies and both controls in the same profile, one visit at a time, varying order over three rounds. This removes the earlier split between batches and fixed profile assignments. It cannot eliminate cache or order effects.
- The CPU window covers navigation, about 2.1 seconds at the top and a short scroll ending about 3.54 seconds after response. Whole-browser CPU per elapsed second accounts for different durations. It does not predict an hour's battery use. Mean memory includes the entire browser and carries over state from previous visits.
- We disabled simulated page focus and monitored app changes, blur and visibility. The benchmark records whole-system load as context. It neither measures other apps individually nor mathematically subtracts their work. Browser CPU comes only from processes in the disposable instance.
- Text lengths and visible control counts are coarse checks. A Tab press confirms that some element can receive focus, without checking every action, accessibility, mobile layout or signed-in workflow. Pixel differences include intentional changes in animation.

## Why the page-specific script route failed

The GitHub, Apple and Stripe candidates intercept only known motion queries from pinned script locations at the exact URLs. Calls from other scripts and CSS keep the real preference. Even that narrow split can cause a page to select a different control from the one its stylesheet displays. A [local simulation](../tests/site-calm.cjs) supplied a script at the expected Apple call position. The Continue button was visible normally and on an excluded path. With the targeted script active the button disappeared. This proves a failure mechanism, without implying it occurred on Apple's live page. Removing the wrapper later cannot undo initialization or invalidate a preference object already retained by the site.

## Four site-specific prototypes

Chrome for Testing 161.0.8219.4, uBlock Origin Lite 2026.1228.1533 with six active rulesets. There were 156 scheduled trials across 11 pages and nine retries. All 147 non-BBC trials passed the foreground checks. All 18 BBC attempts recorded exactly one blur, zero app transitions and zero tab hides, with focus present at both timed checks. No app switch was detected across the 165 attempts, eight cold windows, eight warm windows or ten direct-pause windows. The monitor combines app notifications and 100 ms sampling. It cannot exclude every very short transition.

The original harness counted blurs through a Tab press after the CPU window ended. In a local fixture, Tab moved focus into an iframe and reproduced one blur. The old data cannot establish when BBC lost focus, so its trials remain excluded. As a sensitivity check, including the three retained BBC triples would give −3.24%, +1.37% and −6.92% CPU per second. None reaches 10%. The updated harness records capture and keyboard checks separately after timing.

Each column below is the median of three paired differences from the mean of the two controls, except the control gap itself. Negative means lower. CPU rate is whole-browser CPU time per elapsed second. “RAM” is time-weighted macOS footprint. Paint is first contentful paint and includes server latency.

| Page | CPU rate | Control gap | Total CPU | RAM, MiB | Paint, ms | CPU wins by ≥10% vs both |
|---|---:|---:|---:|---:|---:|---:|
| GitHub home | −49.17% | 4.06% | −48.37% | +2.00 | −92 | 3/3 |
| Apple iPhone | −37.19% | 4.34% | −37.22% | +2.69 | +40 | 3/3 |
| Stripe home | −34.97% | 2.71% | −34.84% | −34.69 | −4 | 3/3 |
| Cloudflare home | −1.06% | 1.29% | −0.25% | +11.96 | +22 | 0/3 |

- **GitHub** switched away from the visible canvas and video. Six in-view animations remained in each round against zero under Chrome's own preference. Visible controls after scrolling went from three to two, also seen under Chrome's preference. Text grew by roughly 1,550 characters. This could be an alternative page presentation. We could not verify functional equivalence.
- **Apple** kept text and control counts but left three in-view animations against zero in the reference. In the last round one control reached 44.51% total system CPU against 22.76% for the other. An exploratory check excluding triples with over ten percentage points of system-load spread gives −36.03% over the remaining two rounds. The other three targeted results are unchanged by that check. System load includes Chrome itself, so we retain the primary estimates.
- **Stripe** had 71 additional characters before scrolling and 51 after in all three rounds. The median scrolled crop differed from the first control by 12.76% of pixels, against 1.83% between controls. This measures a visible change and does not establish a defect by itself.
- **Cloudflare** tested a guarded zero playback rate on one silent decorative video at document end. It did not hold the video in any round. There was no opportunity to demonstrate live restoration in this arm. The CPU difference was smaller than the control gap. We discarded this startup strategy.

All twelve targeted trials passed the single Tab-key check. The RAM figures do not establish memory savings. Starting browser state was not reset between visits. The results are page-specific and affected by how long the page remains open.

## Comparison with broader strategies

CPU per second relative to the same control pair. Only the reference sets Chrome's actual media preference. The experimental CSS code cannot report every unreadable rule, late stylesheet or rollback. Its results measure that implementation alone.

| Page | Chrome reference | Script | CSS | Both | Share of reference saving recovered by both |
|---|---:|---:|---:|---:|---:|
| Apple | −36.75% | −42.77% | −13.70% | −39.93% | 109% |
| Stripe | −46.47% | −35.39% | +0.30% | −33.20% | 71% |
| Cloudflare | −35.77% | −21.98% | −11.17% | −36.10% | 101% |
| Mozilla | −8.00% | −11.05% | +4.04% | −10.74% | 134% |
| Steam | −9.38% | +0.49% | −8.61% | −2.51% | 27% |

The combination recovered two-thirds of the measured reference savings on four of five pages. Mozilla's ratio divides by a small effect that missed the CPU threshold. Only the first three cleared the independent CPU screen for the combination. The combination also failed the [cross-origin button test](calm-probe.md). On GitHub the separate Chrome reference gave −57.47%.

On five comparison pages the combination was supposed to add at most 2% CPU. The observed changes were +23.07% on Hacker News, +2.98% on MDN, −0.96% on weather.gov and −4.89% on Microsoft. BBC had no usable triple. The Hacker News and MDN control gaps were 21.07% and 3.96%. The test cannot certify low overhead or establish that the observed penalties are persistent.
## A temporary pause on the current page

In a [separate screen](../bench/runs/pause-screen-0.9.0.json), the disposable extension scanned once for running infinite animations and muted autoplay loops without controls. On one invocation it changed nothing. On the other it set playback rates to zero, then restored rates it still owned. Both windows lasted ten seconds after settling. Each page had one pair in randomized order. Every window passed the foreground checks.

| Page | Items held | Scan only, CPU ms/s | Hold, CPU ms/s | Difference, CPU ms/s |
|---|---:|---:|---:|---:|
| GitHub | 18 | 375.32 | 404.15 | +28.83 |
| Apple | 0 | 23.94 | 21.50 | −2.44 |
| Stripe | 0 | 468.90 | 510.34 | +41.44 |
| Cloudflare | 224 | 488.92 | 239.26 | −249.66 |
| Mozilla | 12 | 26.07 | 2.64 | −23.43 |

Only Cloudflare and Mozilla cleared both 10% and 20 ms/s. The Cloudflare hold ran at 36.7% system load against 23.5% for the scan, another reason to avoid extrapolation. The two pages with no targets show how much timings can vary even without intervention. All 254 modified rates were restored. Rate restoration alone cannot verify playback or interaction.

**The local compatibility test rules out the generic action.** A simulated page showed an animated status indicator next to “Still processing”. The script left a marked progress bar alone but froze the unmarked indicator. It respected a later pause by the page and relinquished control on same-document navigation. This was a test fixture, with no evidence of a frozen indicator on the public pages. We stopped at the feasibility screen instead of running 15 pairs per site. These one-pair measurements do not establish stable effects.
