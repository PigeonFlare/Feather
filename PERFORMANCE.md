# Feather 0.2 • desktop and page performance

**Boost helped with repeated text reflow. The strongest new CPU result came from pausing distant decorative animations. The general RAM goal remains unmet.** On light pages the extra processes often cost more than the savings. Keep Desktop control off unless you want live modes. Only enable a page feature on sites that benefit from it.

## Full-product comparison

Four rotated rounds × four configurations × seven foreground workloads, 112 samples. Headless Chrome for Testing 161.0.8219.4 on a Mac with Apple silicon. The released extension was downloaded from [v0.1.0](https://github.com/PigeonFlare/Feather/releases/tag/v0.1.0). The 0.2 columns use the same extension, first on its own and then linked to the native host in Boost mode. Both have the optional animation experiment enabled. All figures are medians of short controlled runs, not a claim about general browsing.

### Renderer main-thread CPU time, milliseconds

| Workload | Stock | 0.1.0 | 0.2 alone | 0.2 linked | Linked vs 0.1.0 | Linked vs stock |
|---|---:|---:|---:|---:|---:|---:|
| Scroll through text | 66.8 | 66.9 | 68.5 | 69.8 | +4.3% | +4.6% |
| 32 width and font changes | 655.0 | 186.7 | 189.6 | 169.0 | -9.5% | -74.2% |
| Reserved image slots | 54.0 | 38.7 | 42.8 | 40.6 | +4.9% | -24.9% |
| Images in original markup | 51.8 | 55.0 | 56.0 | 53.0 | -3.6% | +2.4% |
| 160 offscreen CSS loops | 91.6 | 101.5 | 36.9 | 38.7 | -61.8% | -57.7% |
| Editor and save | 23.5 | 26.0 | 28.3 | 27.2 | +4.7% | +15.7% |
| Gallery mounted late | 54.8 | 55.8 | 41.4 | 40.3 | -27.8% | -26.5% |

### Browser and linked helper physical footprint, MiB

| Workload | Stock | 0.1.0 | 0.2 alone | 0.2 linked | Linked vs 0.1.0 | Linked vs stock |
|---|---:|---:|---:|---:|---:|---:|
| Scroll through text | 442.5 | 464.2 | 467.1 | 471.2 | +1.5% | +6.5% |
| 32 width and font changes | 536.9 | 495.1 | 492.5 | 477.5 | -3.6% | -11.1% |
| Reserved image slots | 495.2 | 477.2 | 482.4 | 487.0 | +2.0% | -1.7% |
| Images in original markup | 511.3 | 564.7 | 585.0 | 579.6 | +2.6% | +13.4% |
| 160 offscreen CSS loops | 464.4 | 519.8 | 535.1 | 528.2 | +1.6% | +13.7% |
| Editor and save | 453.1 | 517.3 | 541.4 | 533.8 | +3.2% | +17.8% |
| Gallery mounted late | 515.9 | 580.4 | 565.5 | 557.0 | -4.0% | +8.0% |

The native control changes the reflow threshold. It does not implement CSS changes by itself. Differences between 0.2 modes in unrelated workloads should be treated as noise or overhead. Desktop control did not earn a default-on recommendation. The gallery added after page load went from 56 requests to 7 during the measurement. All 56 eventually decoded. In the preallocated case, 0.1.0 already deferred 51 of 56 images. Neither build cut requests for ordinary, already-loaded images.

**Order check.** The final suite showed six memory regression flags against the earlier prototype on the editor, animation and original-markup image cases. Between those runs the test began scrolling and decoding the entire preceding gallery after timing it. To check for carryover, I [reran those three cases first](bench/runs/reordered.json) in four rotations, adding 48 samples. Memory fell across all configurations. For example, the editor measured 409.1 MiB stock and 437.6 MiB linked, down from 453.1 and 533.8. The smaller gap still favors stock Chrome. Animation CPU savings persisted (119.7 ms stock, 34.9 ms linked). The change in order and preceding workload prevents attributing the full memory difference to the code.

The 15-second standalone CPU/footprint meter was exercised separately. It samples actual Google Chrome across profiles and reports no per-tab savings claim. Packaging checks validated the universal app signature, install and removal in a temporary directory and an actual Chrome native port with live mode changes. No Developer ID signing or notarization is included.

## What changed and why

1. **Reproduce the release.** Downloaded the GitHub 0.1.0 extension and Mac archives, verified their SHA-256 checksums and matched the extension to the source checkout. Only disposable Chrome for Testing profiles were used. The old release had an on-demand snapshot helper. This build adds a Mac dashboard, a native policy stream and separate automatic and manual controls.
2. **Measure the cost of the bridge.** A pilot included a 34.5-second wait after configuration. It did not establish a general memory win for a persistent port. The live link is off by default. When enabled, its native host watches system power, thermal state, memory pressure and the mode file using OS events. The Mac GUI can close. The host and MV3 worker stay resident until disconnected. The standalone meter runs for 15 seconds on demand only.
3. **Sweep the activation threshold.** Five rotations across one, two, three, four and no trigger, over four workloads, produced 100 measurements. With one column resize, acting immediately took 28.45 ms versus 19.85 ms with no action. With 16 changes, the medians were 60.02 ms at the first change, 80.10 ms at the second, 95.90 ms at the third and 314.38 ms with no action. Balanced waits for three. Boost uses the first change for sustained resizing. Automatic uses macOS signals to choose between them. These trials used isolated scripts rather than the installed browser UI.
4. **Control CSS loops.** A first prototype re-read animations for every decoration. The final code builds one target count, checks eligibility and uses an intersection observer to resume near the viewport. It only targets empty, explicitly aria-hidden infinite CSS paint loops. This can change animation events. The user has to enable it separately. No timer patch, video change, blanket CSS override or replacement of application scripts.
5. **Catch late galleries.** 0.1.0 checked the initial document only. The new policy gives an initially empty main element a single 2.5-second window for a first batch of sized, unassigned image slots. It then disconnects. An early trial cut initial image requests from 56 to 7. Parsing an already populated gallery is a negative control. We avoid intercepting requests or removing DOM to reclaim memory.
6. **Retest negative controls.** Keep the unmodified browser, released product and old pilot runs in the report. Narrow guards protect editors, controls, explicit loading policies, drafts, navigation, app shells and interrupted layouts. Reject hidden-tab tricks, process trimming, blind codec forcing, priority changes, timer interception, broad network blocking and permanent debugging access. These alternatives change behavior or move costs around and were excluded from implementation, not counted as successful experiments.

## Reading the numbers

The harness uses local fixtures, disposable profiles, one warm-up tab and a focused test tab. A temporary manifest copy grants only the loopback fixture origin so automation needs no permission prompt. It enables both page options and the new optional decorative loop switch where supported. Desktop also links the actual Mac messaging host in Boost. The app window is closed. No browser file, real user profile or system preference changes. Chrome for Testing runs headless on Apple silicon. Trials rotate the order of builds. The same seven workloads run in order within each build, so cache, allocation and process reuse can influence the memory sample.

CPU is the renderer’s cumulative main-thread ThreadTime at the end of the short test, measured after enabling performance counters before navigation. The raw file also includes post-DOMContentLoaded and post-settling deltas. This is neither whole-device CPU nor energy. Footprint is one macOS sample summing accessible physical footprints for Chrome’s reported processes plus the native host when linked. It includes extension process costs but excludes the closed dashboard and external driver. Do not compare these figures directly to the older renderer RSS report. No forced garbage collection. Positive differences can be real overhead. Four pairs are screening data, not a population estimate.

Regular controls check focus, scroll distance, unchanged document height, draft, save, editor and screenshot parity for reading, resizing and forms. Media cases scroll to the last image and check every image decodes at original size after the measurement. The motion case checks that an approaching decoration resumes. The tests do not establish zero compatibility risk, battery life gains, or improvement versus uBlock Origin Lite. They do not cover signed-in sites.

## Repeat after a change

Use the Node and browser setup in [README](README.md#verify-from-source). Run from a Mac checkout with the Apple toolchain and the original tag, or set FEATHER_RELEASE_DIR to the unpacked original extension. No external page visits are needed.

```sh
bash bench/compare.sh build/runs 4 bench/runs/product.json
node bench/tune.cjs 5 > build/thresholds.json
```

The comparison command builds a fresh app, benchmarks the extension and linked host, emits an immutable timestamped JSON run and prints separate CPU, footprint, request and latency columns. The latency field is the median of each trial’s 95th-percentile synchronous frame script duration, not a page-wide interaction score. Run FEATHER_CASES=late for a single workload or FEATHER_SETTLE=34500 for the idle trial. Set FEATHER_STRICT=1 to exit 2 on review flags. The thresholds against a supplied previous result are CPU up by both 5 ms and 10%, physical footprint up by both 15 MiB and 5%, or additional initial image requests. Correctness failures exit nonzero regardless of that setting. Investigate flags on a repeated matched run rather than treating a small difference as proof.

[Final data](bench/runs/product.json) · [Threshold sweep](bench/runs/thresholds.json) · [Earlier layout and animation candidate](bench/runs/before-late.json) · [Gallery trial](bench/runs/late-pilot.json) · [Early pilot](bench/runs/early-pilot.json) · [Settled pilot](bench/runs/settled-pilot.json)

Pilot files are historical diagnostic observations. Their code and workloads changed between stages. The final product run is the matched comparison for this build.
