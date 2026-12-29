# Reproducing Feather measurements

Run from a checkout after the [test setup](../README.md#verify-from-source). Use a quiet machine on the same power source. Keep the raw files and include negative results. Chrome for Testing and the normal Chrome profile are separate.

## Experimental Chromium build

The [research build and reproduction steps](../bench/fork/README.md) use a dedicated checkout and disposable profiles. The [results](fork.md) distinguish the local ARM64 build from the separate Chrome for Testing reference runs.

## Chrome and Firefox

See [the results and limitations](browsers.md). These macOS-only research tools use clang, Node and the existing Playwright dependencies. The local fixtures require installed Chrome and Firefox release bundles. Set `FEATHER_FIREFOX` to the full Firefox .app path if it is outside /Applications. The public runs use Playwright's own Firefox build, installed with the Playwright CLI for the matching version. Set `FEATHER_FF` to the executable if using a separate Playwright browser cache. No personal profiles are used.

```sh
mkdir -p build
node bench/browser-pool.cjs 3 1 chrome firefox repeat > build/one.json
node bench/browser-pool.cjs 3 8 > build/eight.json
node bench/browser-pool.cjs 3 8 chrome bounded2 bounded4 repeat > build/bounded.json
node bench/browser-pool.cjs 3 8 chrome site repeat --split > build/split.json
FEATHER_PUBLIC=1 node bench/browser-pages.cjs 3 > build/pages.json
node bench/browser-report.cjs build/eight.json
```

Run serially. Only the last benchmark makes intentional public page visits. The local browsers can still run their normal startup services. The native helper samples only the test browser process tree. The reporting command accepts any one of the raw files. The bounded variants change specific experimental allocation settings on loopback. Avoid using them on a normal browsing profile. The split case changes only the hidden fixture URLs to a second loopback hostname and uses the same split in both controls.

## Reduced motion and reading pages

This is an opt-in comparison of browser preferences. No Feather extension is involved. Use the same verified unpacked uBlock Origin Lite directory, Mac, Chrome for Testing and external dependencies as the field study. Run without other benchmarks at the same time. No signed-in profiles are used. The public site lists are fixed in the [field data](../bench/runs/field-0.9.0.json) and [reading check](../bench/reading.cjs).

```sh
mkdir -p build
FEATHER_PUBLIC=1 node bench/calm.cjs "$UBOL" > build/calm.json 2> build/calm.log
node bench/calm-report.cjs build/calm.json > build/calm-summary.json
node bench/calm-report.cjs build/calm.json --markdown > build/calm-tables.md
FEATHER_PUBLIC=1 node bench/reading.cjs "$UBOL" > build/reading.json
FEATHER_PUBLIC=1 node bench/reading.cjs "$UBOL" --reserve > build/reading-reserve.json
```

### Three rounds per page

The runner checks what `--force-prefers-reduced-motion` does in a separate browser. It then uses Chrome's media emulation before navigation on every scored visit. The two control pages both receive `no-preference`. The test page receives `reduce`. At both observation points the two opposing `matchMedia` queries must return the expected values. This measures how a page responds to the CSS media feature. It does not measure an operating system change or establish that a normal extension could implement that preference per site.

Use the same 20 pages, five groups, process counters and scroll timing as the field study. To attribute CPU and RAM to a single page, close it before the next visit. Keep the profiles across rounds. Each setup gets three isolated browser processes and runs one simultaneous group of three visits at a time. The other setup waits. Each preference rotates through all three profiles per site. Rotate site and group order too. Earlier visits can warm caches. Concurrent controls reduce time-of-day variation, though they also compete for computing and network resources. These short headless runs do not represent battery drain or foreground app behavior on other hardware.

- Measure CPU across Chrome processes and time-weighted macOS footprint from the blank tab through navigation, a 2.1 s wait, three scroll events and settling. The reported mean includes the browser's base cost. Exclude screenshots and tab closure from timing. Sample approximately every 410 ms. As with the other field study, CPU that falls between the last sample and process exit may be missed.
- Count running animations whose target boxes intersect the viewport, visible canvas boxes and playing video boxes. After scrolling, compare two downscaled 1200 × 680 CSS pixel crops about 450 ms apart. Count a pixel as changed when any RGB channel differs by more than 24. Discard the images immediately. Moving pixels may be video, loading or dynamically changing content. This is a proxy for visible change. It is not a visual correctness test. The JSON report also compares corresponding frames across browsers to expose changes in page content.
- Record challenge, redirect, visibility, media-query, scroll and sparse-page failures. Do not repeat access-limited visits. Require all three complete triples for a site to pass. A secondary check flags any round with text lengths differing by more than a factor of 1.25 or scroll positions differing by more than 300 px.
- For each round compare the test against the arithmetic mean of both controls. The control gap is their absolute difference divided by their mean. Report medians across the three rounds. To qualify, the median CPU reduction must exceed that gap and reach 10% against **each** control independently. It must also beat both by at least 10% in the same round twice. Score plain and stacked browsers separately. Do not pool different sites between setups to reach five. Treat qualifying sites as candidates for independent serial and visible-window validation.

### Visible-window confirmation

The two strongest early cases, GitHub and Apple, were selected during round one. Repeat them serially in one visible Chrome for Testing window with the same uBlock Origin Lite and Memory Saver settings. This test opens a separate temporary profile and checks both motion and document visibility. It logs focus at both checkpoints. It rotates the three roles through the three time slots for each site. Keep the window visible and avoid interacting with it. The screen and the confirmation have different cache and scheduling conditions. Use each comparison within its own method.

```sh
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/calm-window.cjs "$UBOL" > build/calm-window.json
```

### Site-specific Calm and direct pause

Calm was withdrawn in 0.10.1. The historical public runs used the harness before the timing and keyboard windows were separated. For a local reproduction of the popup conflicts in a full checkout, run `node tests/site-calm.cjs --legacy`. It loads the 0.10.0 popup and action from local Git commit `6c24819` into a temporary copy with a simulated Cloudflare origin. Lines marked REJECT identify expected failures of experimental strategies. The normal test uses the current popup. Neither local fixture requires a public visit.

Use the same unpacked uBlock Origin Lite directory as above. Run one benchmark at a time on macOS. These checks open a visible disposable browser, pre-grant only the test origins in a temporary extension and check Maximum Memory Saver and uBlock rulesets before and after. They do not write the extension directory.

```sh
node tests/site-calm.cjs
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/site-calm.cjs "$UBOL" > build/site.json 2> build/site.log
node bench/site-report.cjs build/site.json
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/pause-screen.cjs "$UBOL" > build/hold.json
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/site-video.cjs "$UBOL" > build/site-video.json
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/site-video.cjs "$UBOL" --warm > build/site-video-warm.json
node bench/site-report.cjs build/site-video-warm.json --video
```

- The [serial comparison](site-calm.md) uses one foreground profile. It rotates the first arm and reverses order across rounds. Two controls estimate repeat variability within that profile. All strategies share cookies, cache and site variants. This does not balance every possible order or measure variation across profiles.
- Chrome's simulated focus is disabled for the test page. An isolated observer counts blur and visibility changes. An external macOS helper compares the foreground app against the test browser via activation notifications and a 100 ms timer. It reports transitions and aggregate system CPU, without identifying any other app. Avoid interacting with the benchmark window. A short switch can be missed. Background work, thermal state, site updates and network timing can still affect the results.
- The site comparison retries a focus interruption, a timeout or a missing early paint once if the browser is already frontmost. A failed trial remains in the raw data. Only complete foreground triples count. Capture and Tab-key focus transitions after the timed sample are logged separately as `captureQuality` and `keyboardQuality` for new runs. A CPU pass requires three valid triples and the earlier noise and win thresholds. Evaluate both CPU time and CPU per second. Check original counts, scroll, first paint, keyboard focus, pixel changes and restoration separately. Matching counts cannot establish identical content.
- Direct pause uses an isolated script, a random order and two ten-second periods per page. One invocation scans only. The other also sets eligible playback rates to zero, then restores only rates it still owns. It never calls play. This is a feasibility screen of the action, with no actual toolbar click or user grant prompt. Stop if the local compatibility test exposes a broken indicator. No single pair qualifies a feature for release.
- The video follow-up measures only Cloudflare’s homepage. The --warm option first visits GitHub, Apple and Stripe. The original cold run used the harness at eee8126. The warm run added initial downlink measurement and the optional warm-up. On each of four fresh documents, let playback settle, then alternate the order of one ten-second scan-only window and one ten-second hold. Require at least 10% and 20 CPU ms/s saved in at least three pairs, with zero foreground, text, focus, control or resume failures. Check that video frame counts stop advancing and then increase after release. Browser screenshots, site text, control labels and other apps’ identities are never saved.

### Extension implementation probes

The [per-site investigation](calm-probe.md) uses a disposable copy of Feather. The lab files are never included in the shipped extension. The target list is the seven pages that passed the earlier stacked CPU screen. The harness gives the copy access only to those exact origins and registers the active strategy on one origin at a time. The browser-level reference is the only arm emulating reduced motion. The other five arms all receive the normal preference.

```sh
node tests/calm-lab.cjs
FEATHER_PUBLIC=1 node bench/calm-probe.cjs "$UBOL" > build/calm-probe.json 2> build/calm-probe.log
node bench/calm-probe-report.cjs build/calm-probe.json > build/probe-summary.json
node bench/calm-probe-report.cjs build/calm-probe.json --markdown
```

Three independent profiles use uBlock Origin Lite and Maximum Memory Saver. For each page, rotate the three profile assignments in each of two groups across three rounds. One group tests the first control, browser reference and JavaScript option concurrently. The other tests the second control, CSS option and combined option. Alternate which group goes first. Check registrations before navigation, start timing from a blank tab, wait 2.1 seconds after commit, scroll three times and finish at 3.54 seconds after commit. Collect viewport and text counts and compare the final scrolled crop with the reference after timing ends. Retain only aggregate observations. The control gap includes live-content and scheduling variability across the two groups.

Compare median relative CPU, time-weighted footprint, peak, CPU per second and first paint on complete six-way trials. Reuse the ten percent CPU screen from the earlier study. Do not treat a successful CPU screen as approval for deployment. A different page variant, missing interaction or poor restoration is a separate reason to reject a strategy. The fixture intentionally exercises incompatibilities. Its passing test confirms that the failure modes can be reproduced.

For an independent check of a site-owned control, the next command opens Mozilla's signed-out English homepage in a disposable profile. It alternates that page's Pause animation button and its matching resume state over five pairs. The harness checks the origin, button label, visibility and absence of an enclosing form or link before each action. It returns the button to its starting state and closes the profile. It measures steady-state work in two-second windows, excluding load, toggling and a 400 ms settling interval.

```sh
FEATHER_PUBLIC=1 node bench/calm-button.cjs "$UBOL" > build/calm-button.json
```

### Reading sample

Check a separate roster of eight articles, eight learning pages and four community links under uBlock Origin Lite and Maximum Memory Saver. Inspect the top document on arrival and after three scrolls of 90% of the viewport. Count the maximum concurrent number of qualifying cross-origin iframe boxes at least 160 × 90 CSS px. Record YouTube, Vimeo, maps and social services separately. Keep other large frames unclassified. The scan skips hidden elements, does not require them to be onscreen, and misses shadow trees, nested players, facades and some injected players. It does not show that media data downloaded or that the frame could safely be deferred. Report all attempted pages and separate failures from zeros.

The [original reading run](../bench/runs/reading-0.9.0.json) used revision `883860f`. Seven pages failed. The reserve option adds an ordered list, ending at the seventh successful replacement without consulting embed counts. It does not retry any host that returned 403. Keep the two samples separate in reporting because the reserve list was chosen after observing the first run.

## Public sessions for 0.9.0

Use the [field study](field.md) to judge ordinary browsing claims. Local fixtures still test safety, rollback and specific mechanisms. The eight-site test below is an earlier pilot. Run public tests only with explicit permission for the named public sites. Use a quiet Mac, clang, the Node dependencies in the README, and a verified unpacked Chromium release of uBlock Origin Lite. Supply its directory as `UBOL`. Keep personal profiles closed to the harness. Neither browsing history nor Chrome preferences are inputs.

```sh
mkdir -p build
FEATHER_PUBLIC=1 node bench/field.cjs "$UBOL" > build/field.json 2> build/field.log
node bench/field-report.cjs build/field.json > build/summary.json
FEATHER_PUBLIC=1 node bench/field-trace.cjs > build/trace.json
FEATHER_PUBLIC=1 node bench/field-scroll.cjs > build/scroll.json
FEATHER_PUBLIC=1 node bench/field-player.cjs "$UBOL" > build/player.json
```

Run these sequentially. The main study takes roughly nine minutes. It uses five independent temporary profiles, with one active workload at a time. The other browsers remain open on blank pages. Memory includes each measured browser's own processes. The test uses a temporary manifest with only the twenty listed origins granted. Normal users still choose where to allow Auto.

- **stock** has no test extensions and Memory Saver off. **auto** adds per-site Auto.
- **stack** uses uBlock Origin Lite with its enabled rulesets and Maximum Memory Saver. **repeat** independently repeats this baseline. **all** adds Auto to that baseline.
- The harness configures Memory Saver in Chrome's UI. It verifies the controls, ruleset IDs and Auto registration before and after the run. It closes setup, restarts without Playwright auto-attachment, waits at least 40 seconds and rejects a live Feather worker at the start of any group. Workers that wake during the session count toward the result.
- The group list and site order are fixed. Rotate arm order by one for each group. Each arm runs once in each ordinal position. Load one new tab per site, wait 2.1 seconds after the navigation response, send three wheel events, observe the page again, detach and leave it open. Switch back to the first tab and wait two animation frames, then sample for at least another 1.2 seconds. Close the four tabs before the next group. Profiles retain caches across groups.
- Sample the macOS footprint of Chrome's reported process tree about twice per second, including navigation and tab return. Reject incomplete PID snapshots after retries. Integrate successive readings by the trapezoidal rule. Peak means the highest observed sample. CPU sums per-PID cumulative changes and includes new processes. Short-lived processes and work between a PID's last sample and exit can be missed. CPU per second helps check variation in network and session length.
- Exclude incomplete, sparse, challenged, redirected or unpainted visits, missing Auto worlds and failed document scrolls on tall pages. A complete pair requires four valid visits on each side and a visible, populated return within 100 px of the saved position. Keep attempted results separately. The stricter sensitivity check also requires per-page text lengths within a factor of 1.25 and scroll differences within 300 px. These coarse checks cannot prove identical content or detect every consent overlay. First paint uses valid page pairs individually.
- Compare **all** against **stack** first and **repeat** second. Include non-interventions in the primary denominator. Report median within-group percentage changes, wins, ranges and pooled results. For identical setups, look at median absolute differences. The five groups are distinct tasks. Each page has one observation per setup. A 5% point estimate alone is insufficient. Require a repeatable benefit relative to both controls beyond their own variation, without worse interaction or loading behavior. Repeat across days, machines and page mixes before recommending a change broadly.

The separate CPU profiles summarize sampled frames and Chrome process counters during two four-second windows. The scroll check observes an untouched page at the top, three viewport heights down and back. The player test uses one deliberately selected real YouTube iframe on a loopback page. Warm up once, then alternate order over four pairs. Load immediately or reserve the same space until 3.2 seconds, then load in both cases. Verify the paused player UI and reject unavailable or broken players. A failed validation makes the test inconclusive. Never count this fixture in site coverage.

For video compatibility, run the original instant jump and a second test with a 750 ms pause after scrolling. Both use a local generated test clip. Keep first-frame latency, stalls, playback progress and the final footprint. The weighted and peak rows include all available feed samples on playback trials. These fixtures do not measure memory during the preceding article or the return to the draft.

```sh
node bench/journey.cjs 6 --paired --auto --stress > build/jump.json
node bench/journey.cjs 6 --paired --auto --stress --lead > build/lead.json
node bench/journey-report.cjs build/jump.json
node bench/journey-report.cjs build/lead.json
```

## Earlier 0.9.0 pilot

These commands run public network tests only when explicitly requested. They are excluded from the normal test suite. Use a quiet machine, macOS with clang for memory readings, and Chrome for Testing with Playwright Core. Each public run creates disposable profiles, grants the test copy only the specified host patterns and stores aggregate timings and counts. No sign-in, challenge solving, ad clicks, request interception or personal profiles. Actual pages, redirects and network costs will change.

```sh
mkdir -p build
FEATHER_PUBLIC=1 node bench/public.cjs 3 > build/public.json
FEATHER_PUBLIC=1 node bench/public.cjs 1 cloudflare apple github wikipedia hackernews bbc steam > build/recheck.json
FEATHER_PUBLIC=1 node bench/steady.cjs 10 > build/steady.json
```

The public comparison alternates which arm goes first and rotates the site order. Each browser has its own persistent temporary profile spanning the run. A new tab loads each URL at 1280 × 800. After DOMContentLoaded, wait 2.3 seconds and record renderer CPU across the following 1.8 seconds. Collect the process footprint, then scroll three times. Check the actual isolated-world status and, separately, approach the animated SVG if present. An HTTP error, cross-origin redirect, likely challenge, missing paint, very sparse text or missing extension context disqualifies a reading. Compare only complete pairs. The worker may be resident, and browser memory includes caches from previous visits. Do not interpret a memory difference on one navigation as a change in the active tab's working set.

The crossover keeps one live document open, alternating **Pause page** and resume. It waits 350 ms after each transition, then measures 1.6 seconds. Check the held count in every window. This measures ongoing work separately from injection and navigation.

The public pilot used `7f61741`. The first crossover used `cf08b1b` and exposed a repeated-resume bug. The final crossover and one-pair public recheck use the corrected build. The following synthetic runs used `e76c4a8`, before the permission-release and repeated-resume fixes. They use disposable local fixtures only. Video generation requires FFmpeg with libvpx.

```sh
node bench/overhead.cjs 9 --auto > build/gate.json
FEATHER_AUTO=1 FEATHER_ISOLATE=1 FEATHER_CASES=loops,motion node bench/product.cjs 3 > build/motion.json
node bench/journey.cjs 3 --paired --auto --spread > build/spread.json
node bench/journey.cjs 3 --paired --auto --stress > build/stress.json
```

## Version 0.8.0

Use the macOS setup below with clang, FFmpeg, Playwright Core and Chrome for Testing. Use one benchmark at a time. To include the previous version, extract the 0.7.0 source from Git into a new temporary directory.

```sh
mkdir -p build
old=$(mktemp -d)
git archive dff51c7 extension | tar -xf - -C "$old"
node bench/journey.cjs 10 "$old/extension" > build/journey.json 2> build/journey.log
node bench/journey-report.cjs build/journey.json
node bench/journey.cjs 6 "$old/extension" --paired --spread > build/spread.json 2> build/spread.log
node bench/journey.cjs 4 "$old/extension" --paired --stress > build/stress.json 2> build/stress.log
node bench/journey-report.cjs build/spread.json
node bench/journey-report.cjs build/stress.json
node bench/journey.cjs 4 --paired --stress > build/recheck.json 2> build/recheck.log
node bench/video.cjs --installed > build/six.json
before_motion=$(mktemp -d)
git archive 992c4ce extension | tar -xf - -C "$before_motion"
FEATHER_ISOLATE=1 FEATHER_CASES=motion,loops node bench/product.cjs 3 "$before_motion/extension" > build/motion.json
node bench/readiness.cjs > build/readiness.json
node bench/overhead.cjs 9 --video > build/video-gate.json
node bench/prerender.cjs 5 --article > build/article.json
```

Each journey starts a fresh headless profile with a draft and a second tab. It resizes a responsive article three times without changing fonts, checks text length, visits a three-player feed and returns to the original draft. One video uses a direct URL and two use single nested sources. Chrome gets a fresh copy of the extension with only the loopback host pre-granted. Every installed arm opens Settings. Only the video option is enabled in active arms. Startup and configuration CPU are outside the measured window. Their resident memory can still contribute. There is no profile warm-up and no inference about steady-state installation cost.

- The full run includes stock twice, installed with no sites enabled, optional previous version and candidate. The order is shuffled with a fixed seed. The paired follow-ups omit the second stock and inactive arms. With no path to another extension the prior arm is omitted.
- In the default mix, half of visits end at three seconds. Others jump to a player, start muted playback and stay until five seconds. Spread mode spaces the clips by 4,400 pixels and always plays one. Stress mode adds a 150 ms wait before sending each response body and lowers the per-request limit from 64 KiB to 9 KiB per 24 ms. The streams have separate limits. Neither configuration emulates a shared last-mile link. There is no cache reuse. Both modes alternate direct and nested players.
- The samples give summed physical footprint of Chrome processes returned by the browser, cumulative CPU from before reading the article for processes still alive, and media bytes sent by the server. Exited processes may be missed. CPU includes browser automation work. The sample mean weights five readings equally. A sampled peak can miss a real peak. Server bytes include partial transfers and may exceed bytes consumed. The readiness count records actual canplaythrough events. Playback measures the first video-frame callback from the play request. Waiting events are counted after play resolves.
- The report shows arm medians, paired differences and win counts. The stock repeat estimates run-to-run variability. Inspect the raw rows for stalls, readiness, source type and outliers. Failed sessions emit partial results and the command exits unsuccessfully. Preserve stderr. These samples cannot measure the share of real sites that qualify or predict a general speedup.

The first journey used revision `0a504ab`, rotated arms and played only the nested clip. Its story CPU reading included initial tab work. Its report retains both the launch hash and a file hash read at exit while the next harness was being prepared. The second used `dfd5f62`, with shuffled arms, both formats and a slower network. Revision `a0ed254` produced the three-arm deadline test, loading barrier and first video gate result before adding the body scroller exclusion. The spread and final slow recheck, plus the last video gate run, used `992c4ce`. Only motion code changed afterward and the video-only registration does not include it. For exact historical reproduction use those checkouts. The final harness hashes itself at launch and subtracts the initial document's thread time.

The video gate test rotates the installed video-only rule with the generic gate and a paused extension. This measures startup through first paint on non-video pages. The article prerender test runs without DevTools. It compares stock, an inert extension and the isolated document-start script on one short article with no artificial memory allocation. It follows the link after 1.8 seconds. The target waits 80 ms before responding. The test estimates the cost of forgoing a prerender under those conditions, independently of the rest of Feather.

## Version 0.7.0

Use the external dependencies in the README. macOS and clang are required for process footprints. The alternatives and video tests also use FFmpeg with libvpx. Test pages and video files are synthesized locally. Use a checkout of the referenced revision for an exact historical comparison.

```sh
mkdir -p build
node bench/states.cjs 20 > build/states.json
node bench/readiness.cjs > build/readiness.json
node bench/alternatives.cjs > build/alternatives.json
node bench/worker.cjs > build/worker.json
FEATHER_ISOLATE=1 FEATHER_CONTROL=1 FEATHER_CASES=resize,gallery,late,loops,finish node bench/product.cjs 3 > build/installed.json
node bench/video.cjs > build/video-pilot.json
node bench/video.cjs --installed > build/video.json
```

- The first 0.7 pilot used `982000b`. The installed video iteration with early restoration used `5ca6e3f`. The resize correction used `8de1d56`. The final video run also uses weak references for distant players. The earlier image-wait test runs with `node bench/readiness.cjs /path/to/0.6.0/extension`. A comparison path reports outcomes without enforcing the new release deadline.
- The memory-state experiment rotates fresh stock, a minimal isolated script and a retained 300 KiB typed array allocated in the page. The 32 changes affect both width and font size. CPU ends before tracing. Each trial records renderer footprint, starts memory-infra tracing, takes one dump, ends tracing, samples again, requests collection once and samples once more. Report the count under 185 MiB, from 185 to under 205 MiB and at or above 205 MiB. These are descriptive cutoffs for this machine. Memory dump categories overlap. Do not add them together. The benchmark saves aggregates, never raw traces.
- The worker comparison launches paired headless browsers with separate profiles and no debugging connection. It samples all descendants at three and forty seconds. Both pages are idle. The product comparison runs fresh profiles with automation attached, so an active worker may contribute to footprint throughout. The inert arm has no site enabled. The imagesOnly arm explicitly selects images, and candidate selects images and motion. The gallery checkpoint measures initial requests, then requires actual loading without scrolling and decoding on scroll.
- The width-only alternative removes the font change, alters the column from 500 to 1,020 CSS pixels and checks in-flight dimensions. The stacking case compares screen pixels with and without a layer hint. The video pilot in alternatives uses generated 15-second clips and changes preload before insertion.
- The dedicated video test uses six same-origin 45-second VP8 clips at a controlled server chunk rate and samples at 2.4 seconds. The basic arm applies a raw DOM change at DOMContentLoaded. The installed arm compares the same installed extension paused and enabled, in alternating order across ten pairs, with a fresh page each time. It requires six distinct readiness events, verifies the hint count, scrolls to the first video, tests playback and checks restoration. A server byte count is bytes handed to the response stream, not a client-side cache or decoding measurement.
- Historical containment tests use the retired engine under `bench/lab/`. It is intentionally excluded from the extension. Use current installed tests for performance claims.

## Historical version 0.6.0

The initial measurements used revision `dec2d3a`. For the section-only follow-up use revision `638955f`. Run from the repository root. The prerender test requires macOS and clang. Use a quiet test machine and close other performance tests first.

```sh
mkdir -p build
node bench/prerender.cjs 5 > build/prerender.json
node bench/frames.cjs > build/frames.json
FEATHER_ISOLATE=1 FEATHER_CONTROL=1 FEATHER_CASES=grid,single,controls,spa,windowSize,finish,resize,gallery,late,loops node bench/product.cjs 3 > build/controls.json
FEATHER_ISOLATE=1 FEATHER_CONTROL=1 FEATHER_GATE_CHECK=1 FEATHER_CASES=resize node bench/product.cjs 5 > build/gate.json
node bench/overhead.cjs 5 --profiles > build/profiles.json
node bench/containment.cjs > build/containment.json
FEATHER_ISOLATE=1 FEATHER_CONTROL=1 FEATHER_SCOPE=1 FEATHER_CASES=resize,gallery node bench/product.cjs 5 > build/scope.json
```

The controls comparison loads four fresh profiles per task. Stock has no extension. Inert loads Feather, opens Settings and verifies zero registrations. Defaults enables images only. Candidate enables images, rendering and motion in Balanced. None enables ad filtering or prerender limits. The window case measures viewport changes, not dragging a native window. Its timing includes two animation frames per step. Full reading scrolls to the end in 32 steps. The same-profile overhead study separately compares paused, the generic gate with only images enabled, the image gate, prerender only and rendering plus images. It records CPU through first paint and separately through 32 edits after one warm-up rotation.

The gate follow-up replaces the image check in temporary copies with a bare skip flag or a single selector. It remeasures after 700 ms. The scope follow-up enrolls the same gallery page in both active arms, checks for the extension execution context via CDP and requires zero injection outside the selected section in the scoped arm.

The standalone prerender benchmark starts Chrome for Testing directly without attaching DevTools. It loads just the shipped early script through a loopback-only test manifest for the start and end cases. The inert arm loads the same empty manifest with no scripts. The installed dynamic registration and rollback are tested separately in `tests/sections.cjs`. Three synthetic targets each touch and retain 24 MiB. The server delays responses by 80 ms. After 1.8 seconds, the harness samples descendant processes, follows one link and measures elapsed time to a callback at the target’s first animation frame. Check both hidden-state reports and navigation activation. A request alone proves neither. Do not compare these absolute footprints with the Playwright harness.

## Reproducing the 0.5.1 comparison

Use commit `63ae961` for the historical harness and candidate.

Run these commands from the checkout with the external test dependencies installed. The git archive command needs Git history. An extracted 0.5 extension also works as the reference folder.

```sh
mkdir -p build/prior
git archive dc0b321 extension | tar xf - -C build/prior
FEATHER_CASES=resize,spreadsheet,grid,read,column,forms,transform,loops,motion,late,gallery,heading,loaded,pair,triple,burst FEATHER_ISOLATE=1 node bench/product.cjs 3 build/prior/extension > build/selected.json
node bench/activation.cjs build/prior/extension 8 > build/activation.json
node bench/overhead.cjs 8 > build/overhead.json
node bench/distance.cjs 6 > build/distance.json
node bench/distance.cjs 12 combined > build/combined.json
```

The installed comparison rotates Chrome, 0.5 Balanced and 0.5.1 Balanced with fresh profiles. The original spreadsheet keeps its application role. The extra grid fixture uses a grid role, a sort control and repeated cell focus and edits. The separate overhead test alternates site registration and global pause within a single installed profile. It discards one warm-up round, checks for an extension context and verifies that no page controller responds on either table. It measures renderer main-thread time through two animation frames and the following 32 updates separately. JS heap is different from physical footprint. Neither metric establishes a universal minimum cost.

The activation test compares raw scripts on blocks with a trailing control and on distant paint loops. It measures activation and cleanup separately, verifies zero containment on the interactive blocks, and checks all animations resume.

The distance test injects the raw engine with only the offscreen rendering threshold changed. It runs 32 reflows, 32 scrolls, or eight reflows followed by 24 scrolls. It checks page height, scroll position and screenshot equality before and after undo. These costs include initial activation. On ordinary scrolling the shipped policy does not proactively activate rendering. The scroll case stresses a page where rendering was already engaged.

## Fresh browser comparison for 0.5

```sh
mkdir -p build
FEATHER_ISOLATE=1 node bench/product.cjs 4 > build/product.json
node bench/report.cjs build/product.json
node bench/tabs.cjs 4 > build/tabs.json
node bench/filter.cjs 4 /path/to/verified/unpacked/uBOL > build/filter.json
node bench/tune.cjs 5 > build/thresholds.json
```

The 0.5 version of the first command ran 27 cases. The current full suite adds a grid for 28 cases on stock and Balanced. Pass an unpacked 0.4 extension as a second argument for a third arm. Every cell starts a new Chrome profile, closes the initial tab after setup and measures one fresh foreground page. The order rotates each round. The same loopback host is enabled with all three DOM options for all Feather cases to expose costs even on nonspecialized pages. The separate filter stays off. There is no preload of an earlier gallery. The browser and renderer sums include any spare processes. ThreadTime includes startup of that renderer. JS heap includes page data and test code. The driver samples memory before the full-gallery scroll and decode checks. On other platforms the product run omits macOS process counters. Range and paired results matter more than tiny median differences. Synthetic cases cannot cover arbitrary sites.

The tabs test requires macOS and counts isolated script contexts by extension origin in ten application tabs. Verify both the untouched drafts and the no-injection cases. The filter test uses Playwright stubs with external DNS disabled. It pregrants the listed permissions only in a temporary test copy. Two loaders create 200,000 records each. An unrelated same-host script with a similar path and a first-party button test scope. There is no actual ad code or remote traffic. Omit the optional uBOL directory to run without a competitor. The benchmark verifies behavior after site changes, pause, manual clearing and a second tab. Timing covers a fresh load and button action. The competitor may still have its service worker running.

## Historical shared-profile comparison

```sh
bash bench/compare.sh build/runs 4 bench/runs/product-0.4.json
FEATHER_CASES=column,heading,loops bash bench/compare.sh build/focused 4
node bench/tune.cjs 5 > build/thresholds.json
```

The current comparison script uses stock, the 0.6.0 extension at commit `638955f` and the working tree with image and motion options selected. Without Git history set FEATHER_RELEASE_DIR to an extracted 0.3 extension folder. The temporary manifest pregrants access only to the loopback fixture. All switches including experimental decorations are enabled for the product comparison. The harness rotates configuration order. The ten cases share a profile per configuration within a round. Memory can carry over after image decoding.

The CPU field is cumulative renderer main-thread ThreadTime measured at the end of the test after enabling performance counters before navigation. The script latency column covers synchronous frame work. The macOS footprint sample uses the Apple toolchain and sums the accessible physical footprints of processes reported by the test browser. It includes extension processes. It can count shared pages across processes. It is not per-tab memory. The driver and local server are outside the browser.

Set FEATHER_STRICT=1 to fail on review flags when a reference is supplied. Thresholds are an increase above both 5 ms and 10% for CPU or both 15 MiB and 5% for footprint, or extra initial image requests. Correctness failures always stop the run. Check equivalent versions and repeat before promotion. Extra isolated-engine tests are available through `node bench/run.cjs 6 --adaptive` and `node bench/media.cjs 4 --adaptive`. The latter is memory intensive. `tests/public-smoke.cjs --online` is separate and requires explicit consent for live web visits.

## Collection laboratory

```sh
node bench/probe.cjs
node bench/idle.cjs 5 1600 normal
node bench/idle.cjs 5 1600 late
node bench/idle.cjs 4 1600 late 10000
node bench/idle.cjs 3 1600 early
node bench/idle.cjs 3 1600 live
node bench/return.cjs
```

The first command generates a temporary debugger extension. It attaches to a loopback page, runs a control command and attempts collection once. The remaining commands use a separate process with a unique temporary profile, an inherited debugging pipe and no extensions. No debugging listener or existing user browser is used. Direct control avoids the default automation focus emulation that made both tabs appear visible. The tests assert actual visibility and focus.

Normal churn creates and drops temporary objects. Other cases add a million-record synthetic cache. Early releases it about 100 ms after switching, late just before the delayed check, and live verifies the records are still accessible after resuming. The scheduler requires quiet time, no detected editing or playback, at least 16 MiB total JS heap and a focus recheck. It lets visible pages proceed only with at least 20 ms of requested idle time remaining. A per-trial token prevents duplicate work. Returning early, forms, recent activity and cancellation are exercised. The immediate comparison deliberately bypasses these guards. The return-race test deliberately switches while the command may be in flight.

Footprint is measured before switching, near the command, 360 ms afterward, again after the specified wait, then after 18 resumed layout changes and three more allocations. The late visible-idle test uses a 16 ms timer to measure interference without continually animating the idle tab. Other tests measure animation frames on the foreground tab. Return time ends after two frames. Samples are rotated. The first normal pilot predated extra pre-command counters. The scenarios test synthetic behavior and cannot predict collectability on arbitrary pages.

## Competitor and codec controls

```sh
node bench/stack.cjs /path/to/verified/unpacked/uBOL 3
node bench/codecs.cjs
```

Use the [official Chromium uBOL archive](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1228.1533). The tested ZIP SHA-256 was `df2da56b58a3322df722771caad81fdf334a482f44254f9f010956d978a7daf0`. The stack test verifies active rulesets and toggles Memory Saver through Chrome's UI only within disposable profiles. The local article includes no ads. CPU is measured just during 32 width changes, excluding startup. It checks identical screenshots, intact draft and document height. The clip comparison needs FFmpeg with libx264, libvpx-vp9 and libsvtav1. Generated clips are silent. CPU comes from browser-reported process deltas. Quality, file sizes and hardware acceleration can differ.

## Frame rates and tab groups

These are optional macOS experiments. Use the external Playwright Core dependency, its matching Chrome for Testing installation and Apple's developer tools. Both public runs use a disposable window, the verified unpacked uBlock Origin Lite directory described above and Chrome's own settings UI. They visit only the five signed-out sites listed in `energy.cjs` and their subresources. Run each command separately and keep the window in front. No benchmark requires a change to your regular browser profile.

```sh
mkdir -p build/energy
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/energy.cjs /path/to/verified/unpacked/uBOL >build/energy/screen.json
node bench/energy-report.cjs build/energy/screen.json
```

Run the second screen only after at least three sites pass the first. It compares a fresh untreated visit, Energy Saver and a page script in place of the duplicate control. Each window closes at the end of the run. The input fixture and tab groups use only temporary loopback pages. Discards are limited to IDs created in that test's empty profile.

```sh
FEATHER_PUBLIC=1 FEATHER_VISIBLE=1 node bench/energy.cjs /path/to/verified/unpacked/uBOL cap >build/energy/cap.json
FEATHER_VISIBLE=1 node bench/cap-input.cjs >build/energy/input.json
FEATHER_VISIBLE=1 node bench/group-idle.cjs >build/energy/groups.json
FEATHER_VISIBLE=1 node bench/group-idle.cjs long >build/energy/long.json
node bench/energy-report.cjs build/energy/{screen,cap,input,groups,long}.json
```

[Results and limitations](energy.md). Input rows include button readiness and elapsed times. A successful lab command means the measurements completed, even if the candidate failed a compatibility check.
