# Feather 0.3 • what the Mac app adds

**Use Balanced for ordinary reading, try independent Boost on frequently resizing articles and keep the Mac link optional.** I could reproduce the layout benefit without a native process. The native app is useful for measurement, diagnosing extension scripts and adapting to system conditions. None of the system-wide changes earned a default-on recommendation.

## The matched test

Chrome for Testing 161.0.8219.4, Apple silicon, 14 logical cores, 24 GiB. Local pages only. The foreground document alternates its reading width 36 times and allocates temporary JavaScript objects. Two workers in a different tab compete for CPU. Each of 24 background tabs holds a draft and a live buffer. Ninety-fifth percentile frame intervals include JavaScript work and time spent waiting for the next animation frame. Figures below are medians across three rotated runs.

| Mode | Foreground thread, ms | Frame p95, ms | Footprint at rest, MiB | After another 18 changes, MiB |
|---|---:|---:|---:|---:|
| Extension, Balanced | 166.20 | 19.4 | 1065.4 | 1090.0 |
| Extension, Boost | 136.89 | 17.6 | 1058.0 | 1089.5 |
| Boost through the native host | 141.77 | 17.5 | 1059.7 | 1086.5 |
| Lower priority on competing renderer | 168.97 | 19.2 | 1066.3 | 1093.7 |
| Simulated critical pressure | 175.58 | 19.2 | 1064.9 | 1101.5 |
| One forced collection | 171.28 | 19.3 | 1013.5 | 1058.7 |
| Boost and one collection | 129.25 | 17.6 | 1013.5 | 1060.1 |
| 2 MiB V8 semi-space | 167.04 | 19.4 | 1058.6 | 1075.0 |
| 4 MiB V8 semi-space | 165.70 | 19.6 | 1066.2 | 1081.3 |
| 8 MiB V8 semi-space | 161.62 | 19.3 | 1069.0 | 1080.4 |

**Timing matters.** The foreground CPU window ends before the pressure or garbage collection command. Any timing difference before that command is a control difference. The forced collection took a median 12.15 ms to return and dropped the median footprint from 1065.9 to 1013.5 MiB. After work resumed the gap against Balanced was 31.3 MiB. These short samples cannot predict long-term memory use. The difference between Boost modes was small. Both completed the foreground task in about 610 ms. Reduced CPU time does not imply proportionally faster interaction.

## Ten times as many changes

A [longer run](bench/runs/native-long.json) repeated the foreground changes 360 times over about six seconds with six background tabs. It adds 15 trials. Once both policies had activated, the early advantage disappeared.

| Mode | Foreground thread, ms | Frame p95, ms | Footprint at rest, MiB | On resuming, MiB | Resume CPU, ms |
|---|---:|---:|---:|---:|---:|
| Balanced | 961.55 | 17.5 | 615.1 | 691.4 | 58.58 |
| Independent Boost | 973.32 | 17.5 | 615.9 | 694.1 | 60.41 |
| Linked Boost | 987.24 | 17.4 | 619.4 | 698.0 | 60.41 |
| One collection after work | 1003.52 | 17.4 | 492.7 | 613.2 | 68.75 |
| 2 MiB semi-space | 1069.23 | 17.5 | 556.2 | 637.8 | 68.46 |

The collection command took 15.7 ms. The memory advantage over Balanced shrank from about 122 MiB at rest to 78 MiB after work resumed. The 2 MiB cap traded about 11% more foreground CPU for 10% less memory at rest. Both approaches raised median CPU on resuming by about 17%. The data favors the stock collector for an everyday browser. Do not extrapolate a six-second test to hours of browsing.

## Decisions by experiment

| Approach | Evidence and decision |
|---|---|
| Renderer scheduling | Identified a busy background renderer using a controlled pulse. Verified a separate active process and the disposable profile path before setting its niceness to at least 10. No consistent foreground win. Only the lab changes priority, and that browser exits after one test. |
| Hardware-based launch configuration | Tested two raster threads on this 14-core Mac. The six-tab screen measured 171.86 ms of foreground work against 166.46 on Balanced. No reason to override Chrome on this hardware. |
| Memory pressure | Sent moderate and critical notifications through a browser-scoped CDP session. Neither reliably reduced memory. The existing native Automatic mode still listens for real macOS pressure, low power and thermal signals. Its narrower intervention is a change of layout threshold. No OS pressure was induced. |
| Direct browser control | Forced one collection in a disposable tab using CDP. The memory benefit was partly temporary and it adds a synchronous wait. Chrome excludes debugger access from [optional extension permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions#permissions_that_can_not_be_specified_as_optional). No permanent debugger permission, debug port or automated collection ships. |
| Finding expensive add-ons | A synthetic second MV3 extension spent about 5 ms per frame. Six-tab foreground CPU climbed from 166.46 to 333.67 ms. With profiling enabled it measured 344.58 ms. The native analyzer identified the planted add-on in every follow-up profile. The app accepts files selected by the user. No background profiler or extension disabling. |
| Native recommendations | The 15-second sampler interprets average CPU, footprint relative to installed RAM, low power and thermal state. Its suggestions are heuristics. Compare like-for-like runs before changing a setting. |
| Engine tuning | Size optimization and forced V8 memory-saver mode cut the six-tab footprint by about 41 and 36 MiB but moved p95 from 19.1 to 29.3 and 28.7 ms. Battery-saver mode gave no clear CPU win. The follow-up explored intermediate semi-space caps. The 2 MiB cap cut about 15 MiB after resuming but increased resume CPU from 68.24 to 73.06 ms. Leave defaults alone. |

To investigate a suspected leak without giving the extension additional permissions, Chrome exposes **Collect garbage** during a [DevTools Performance recording](https://developer.chrome.com/docs/devtools/memory-problems#visualize_memory_leaks_with_performance_recordings). Compare the heap before and after repeating the same activity. The manual action can interrupt work and is intended for diagnosis.

### Source experiment

The [pinned Chromium revision](https://chromium.googlesource.com/chromium/src/+/3dacba2955826493d51e29f0f3ef29a9812225af/DEPS) uses [this V8 flag declaration](https://chromium.googlesource.com/v8/v8/+/f24caf2b208024b2e2c6b5beb47d7bdb18803832/src/flags/flag-definitions.h). The [research patch generator](bench/v8-default.py) checks the upstream header digest and prints a change to its default. All three patches passed git apply checks in the V8 checkout and reversed byte-for-byte on a test copy. Clang expanded the V8 defaults and verified the resulting size constants for the original and patched declarations. The numbers above used the corresponding runtime settings in the existing test browser. Chromium build generation did not complete during dependency setup. I stopped pursuing a separate browser build after the runtime sweep showed a CPU cost for the most promising memory setting. No rebuilt Chromium binary was benchmarked. Changing a compiled default could affect flag interactions and other workloads. No browser binary is bundled or modified.

## Page regression tests

Three rounds of stock Chrome, 0.2 Balanced, 0.3 Balanced and 0.3 linked Boost, in that order below. The optional animation rule was on. Each cell is renderer main-thread milliseconds / whole browser physical footprint in MiB.

| Workload | Stock | 0.2 | 0.3 | 0.3 linked |
|---|---:|---:|---:|---:|
| Scrolling | 48.7 / 440 | 53.6 / 470 | 53.3 / 462 | 52.9 / 476 |
| Repeated reflow | 657.2 / 535 | 175.3 / 485 | 173.6 / 485 | 141.1 / 476 |
| Reserved gallery | 47.0 / 493 | 33.8 / 481 | 33.0 / 481 | 32.4 / 478 |
| Images already in markup | 43.0 / 522 | 48.0 / 562 | 48.0 / 577 | 48.0 / 563 |
| Distant decorative loops | 60.5 / 485 | 28.3 / 511 | 30.0 / 526 | 29.3 / 513 |
| Edit and save | 19.0 / 473 | 21.5 / 537 | 23.1 / 530 | 21.5 / 537 |
| Late gallery | 45.6 / 534 | 36.5 / 558 | 38.3 / 561 | 31.7 / 558 |

The gallery tests initially requested 5 or 7 of 56 images and eventually decoded all 56. Ordinary images still requested all 56. The stock browser used less RAM on five of seven workloads. Only the repeated reflow workload is designed to exercise the linked profile’s earlier layout trigger. Workloads share a profile within a round, so allocation history can affect the readings.

## How to reproduce

Use [the test setup](README.md#verify-from-source) on macOS with FFmpeg including libvpx-vp9. No access to personal browser profiles is needed. The lab drives Chrome for Testing over Playwright's private connection. It generates a silent two-second, 60-frame test clip locally. The test checks playback completion and frame counts and reports dropped frames, including occasional drops in controls. No hardware-decoder, streaming or battery-life conclusion follows from it.

```sh
mkdir -p build
bash tests/check.sh build/check
swiftc -parse-as-library -D FEATHER_PROFILE_TEST native/Profile.swift -o build/profile
FEATHER_CHECK_PROFILE="$PWD/build/profile" FEATHER_TABS=24 \
  FEATHER_MODES=diagnose,extension,boost,linked,young2,young4,young8,gc,critical,boostGC,schedule \
  node bench/lab.cjs 3 build/check/Feather.app > build/recovery.json
FEATHER_CYCLES=30 FEATHER_TABS=6 FEATHER_MODES=extension,boost,linked,gc,young2 \
  node bench/lab.cjs 3 build/check/Feather.app > build/long.json
git archive a76141c extension | tar -x -C build
node bench/product.cjs 3 build/extension build/check/Feather.app > build/product.json
```

The 171 measured cases comprise 39 initial trials, 33 recovery trials, 15 longer trials and 84 page checks. Discarded setup attempts included a long-running worker pilot and a failed profile-count assertion. The [six-tab screen](bench/runs/native-screen.json) used [the historical harness](https://github.com/PigeonFlare/Feather/tree/53b5a9b791998ac384dcce18ad5c9f4e972b83da) and 0.2. It simulated the independent threshold in local extension storage. The [24-tab recovery test](bench/runs/native-recovery.json) used the new user setting, the real native host for linked runs and the Swift parser on synthetic CPU profiles. The follow-up counts recorded samples by node ID because profiler hit counts and actual samples can disagree. The [seven-page run](bench/runs/product-0.3.json) used the 0.2 checkout as the release column. See [the earlier methodology](PERFORMANCE.md#reading-the-numbers) for measurement windows.

All footprints sum accessible macOS physical footprints across the test browser and linked host, with the dashboard closed. Shared memory and process turnover can affect totals. Browser CPU in the raw lab data is the sum of CPU deltas for processes present at both ends, excluding the host. Test clips and profile parsing can add overhead. These small rotated samples were collected on one working Mac with other tasks running. They do not establish universal compatibility or improvements for signed-in sites, multi-hour sessions, actual system-wide pressure or battery drain.
