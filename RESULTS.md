> Historical 0.1.0 document. See the [0.2 full-product benchmarks and desktop changes](PERFORMANCE.md) for current behavior.

# Feather 0.1.0 — what the tests showed

**Use this preview selectively.** It can reduce CPU work when an article repeatedly reflows. In a gallery that assigns image addresses late, it can lower the amount of memory in use until those images are needed. On static pages the checks themselves can make performance slightly worse. The evidence does not support turning Feather on everywhere.

## Default adaptive behavior

Medians on an Apple M4 Pro, macOS arm64, headless Chrome for Testing 161.0.8219.4 with the foreground tab at 1280 × 800. Arrows show stock → policy plus engine. Each of the first four rows covers six alternating pairs. The final row covers four. Compare within a row only.

| Workload | Main-thread CPU, ms | Change | Lower CPU in pairs | Renderer RSS, MiB | Change | Requests for images |
|---|---:|---:|---:|---:|---:|---:|
| Long text, 32 width and font changes | 655.4 → 163.0 | −75.1% | 6/6 | 274.4 → 280.4 | +2.2% | 0 → 0 |
| Same text, ordinary short scroll | 37.1 → 39.5 | +6.6% | 2/6 | 263.2 → 264.2 | +0.4% | 0 → 0 |
| Small images assigned late | 13.6 → 9.4 | −31.1% | 5/6 | 259.5 → 256.6 | −1.1% | 56 → 5 |
| Small images already loaded | 3.9 → 5.4 | +37.6% | 1/6 | 258.4 → 259.1 | +0.3% | 56 → 56 |
| Large images assigned late | 74.6 → 27.5 | −63.2% | 4/4 | 396.3 → 280.4 | −29.2% | 56 → 5 |

The largest memory difference was **115.8 MiB** in a deliberately favorable stress case. The server offered 56 different 2560 × 1440 JPEGs totaling 116.4 MB. The page reserved slots before setting sources. Feather let Chrome defer most requests, so the initial requested payload fell to 10.4 MB. After scrolling to the end and stopping Feather, every one of the 56 images decoded at the original resolution. The test demonstrates a shift in when work happens. It does not show permanent savings after all images have loaded. JavaScript heap in this case increased from 1.50 to 1.81 MiB.

The first immediate-rendering build added 19.0 ms of main-thread time during the scroll workload. That led to a change in the shipping policy. The adaptive version waits for repeated column resizing. Its median scroll overhead was 2.4 ms in a separate run. The cost on static images was about 1.5 ms. This is why an opt-in site list matters.

## Evidence and limits

- **Measurement.** Engine and adaptive policy were injected into an isolated world on synthetic local pages. CPU includes activation and the timed activity. It measures renderer main-thread CPU time, not a system CPU percentage. RSS is one post-GC sample summed across the test browser's renderer processes. Shared pages may be counted multiple times. The memory figure excludes other processes and is neither peak nor private RAM. No background tabs were suspended. These benchmarks exclude popup, service worker, permission flow and helper startup.
- **Compatibility.** All 24 ordinary pairs matched initial height and compared screenshots, including anchor jumps. The large-image comparison originally exposed small differences. Its pixel test allows up to 3 of 255 per color channel inside displayed JPEG rectangles only. Two of eight top or bottom comparisons in the adaptive stress run differed within that tolerance. Text, surrounding pixels and image geometry matched. We cannot guarantee identical rasterization.
- **Browser integration.** The unpacked production manifest loaded with no initial site origins. A temporary copy pregranted only the local fixture origin to exercise the native toolbar popup in automation. It enabled, paused, resumed, removed, and isolated settings across hosts. The real content script initially requested five images and restored all 56. Chrome's interactive user permission prompt remains a manual release check.
- **Recovery.** Eight engine cases covered site-owned styles, controls, drafts, late editors, app shells, printing, focus, same-document navigation, excessive churn and rollback. The Mac build passed universal architecture and ad hoc signature checks, temporary installation, repair, removal, conflict handling, malformed message tests and a message from Chrome for Testing to the packaged helper. Windows and Linux setup used simulated OS inputs, with a mocked Windows registry.
- **Public-page smoke test.** Four public pages on web.dev, Chrome Developers, MDN and Wikipedia kept the same heading and link geometry and document height at activation. No hints were applied in these four snapshots. This verifies a conservative no-op path only. It supplies no real-site speedup evidence. No signed-in workflows were exercised.
- **Open gates.** No comparative run with uBlock Origin Lite or Chrome Memory Saver, no user-profile test, no broad real-world compatibility claim, no sustained energy measurement and no live Windows or Linux install. The release targets in [the plan](DEVELOPMENT.md) remain unproven.

## Reproduce and inspect

See [test commands](README.md#verify-from-source), [method and immediate-mode results](docs/bench.md), [adaptive trials](bench/adaptive.json), [large-image trials](bench/media-adaptive.json), and [public-page checks](bench/public.json). The benchmark commands require no account. The optional public smoke test contacts the four listed web pages.
