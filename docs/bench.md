> Historical 0.1.0 document. See the [0.2 full-product benchmarks and desktop changes](../PERFORMANCE.md) for current behavior.

# Foreground benchmark · immediate engine mode

These tables describe the first experiment, with both mechanisms started immediately. The shipped extension uses an adaptive policy. See [default policy results](../RESULTS.md) and append `--adaptive` to each benchmark command below to measure it.

Feather's two switches can save different kinds of work. A long document that repeatedly changes text size exercises layout. A feed that allocates image slots before assigning URLs gives Chrome time to apply native lazy loading. A plain scroll and a feed with already loaded images check the cost when there is less work to avoid.

## Measured results

6 matched pairs per workload on Apple M4 Pro, macOS, Chrome for Testing 161.0.8219.4. Values are medians, stock → Feather. CPU and task time include activation. RSS includes three renderers per sample. “Lower CPU” counts pairs where Feather used less main-thread CPU.

| Workload | Main-thread CPU (ms) | Lower CPU | Task time (ms) | Renderer RSS (MiB) | JS heap (MiB) | Image requests |
|---|---:|---:|---:|---:|---:|---:|
| Resize | 643.9 → 136.4 (-78.8%) | 6/6 | 647.0 → 138.7 | 274.6 → 274.4 | 1.03 → 1.40 | 0 → 0 |
| Scroll | 39.4 → 58.4 (+48.3%) | 1/6 | 39.7 → 57.4 | 263.0 → 273.7 | 1.01 → 1.39 | 0 → 0 |
| Delayed images | 19.5 → 15.2 (-22%) | 5/6 | 18.7 → 15.3 | 259.4 → 256.6 | 1.02 → 1.34 | 56 → 5 |
| Static images | 5.4 → 9.1 (+68.9%) | 0/6 | 5.9 → 10.1 | 258.2 → 260.6 | 1.01 → 1.33 | 56 → 56 |

Repeated resizing is the clearest CPU win. Ordinary scrolling costs extra. On the scroll fixture, median CPU during activation was 0.8 → 13.5 ms, then 38.6 → 44.7 ms during motion. Loading fewer delayed images does not mean the same percentage decrease in memory. No broad RAM savings are demonstrated here. With six pairs, small differences should be treated cautiously.

## Reproduce

Use Node 20 or newer. From the Feather directory, run the following in a POSIX shell. The install downloads Playwright and its matching Chrome for Testing. Skip the browser download if this build is already installed. All page traffic uses a temporary loopback HTTP server.

```sh
deps="$(mktemp -d)"
npm install --prefix "$deps" --no-audit --no-fund playwright-core@1.66.1
node "$deps/node_modules/playwright-core/cli.js" install chromium --no-shell
NODE_PATH="$deps/node_modules" node bench/run.cjs 6 > "$deps/results.json"
```

A successful run exits zero and prints JSON to stdout, with progress on stderr. For a quick functional check, replace 6 with 1. The bundled [results](../bench/results.json) include the engine digest, hardware and software versions, all samples and screenshot digests. Compare only results from equivalent builds and machines. Run on an idle computer with a stable power source. No account, default browser, real browsing history or personal profile is involved.

## Optional large-image stress test

The [four extra pairs](../bench/media-results.json) use the delayed feed with 56 distinct synthetic 2560 × 1440 JPEGs totaling 116.4 MB. A separate browser generates seeded textures and closes before measurement. The server holds the JPEGs in memory outside Chrome. These large files and late URL assignments deliberately favor deferral.

| Median at the initial viewport | Stock → Feather |
|---|---:|
| Renderer RSS | 396.9 → 282.3 MiB (-28.9%) |
| Main-thread CPU | 63.3 → 21.3 ms |
| JS heap | 1.50 → 1.82 MiB |
| Distinct requests | 56 → 5 |
| Requested JPEG payloads | 116.4 → 10.4 MB |

Renderer RSS was lower in 4 of 4 pairs. Sampling follows a 1.1 s wait after URL assignment and completion of non-lazy requests. Savings apply while offscreen images remain deferred. After sampling, the harness scrolls to the final image, stops Feather and checks that all 56 originals decode at full dimensions in both conditions. The initial exact screenshot comparison failed. In a diagnostic pair, differences were confined to a downsampled JPEG and averaged 1.003 levels across changed pixels, with a maximum of 3 out of 255. The stress test therefore compares decoded pixels, requiring exact geometry, exact pixels outside the image rectangles and at most 3 levels of RGB difference inside them. The largest observed channel difference in these eight comparisons was 3/255. This tests settled appearance only. It cannot exclude transient delays or establish memory savings after viewing the whole feed.

After installing the dependencies above, run the separate test with the following command.

```sh
npm install --prefix "$deps" --no-audit --no-fund pngjs@7.0.0
NODE_PATH="$deps/node_modules" node bench/media.cjs 4 > "$deps/media-results.json"
```

## Measurement design

Each pair uses two fresh contexts, alternating which condition goes first. A single headless Chrome for Testing process runs one focused, visible tab at 1280 × 800. Stock uses the unchanged page. Feather runs the shipped engine in a CDP isolated world with both switches enabled. This isolates the page code from popup, service worker, optional native host and permission handling. It does not measure their costs. Neither side has third-party extensions, an ad blocker, or a deliberately discarded tab.

The clock starts after load and two animation frames. A 550 ms settling window follows injection or an equivalent wait on stock. The total includes injection, scan and the workload. It excludes initial navigation, forced garbage collection, verification and cleanup. The four workloads are separate.

- **Resize** uses 120 articles with 28 paragraphs each. A button alternates 920 and 1020 px reading widths and 16 and 17 px text 32 times, one toggle per animation frame. Each toggle reads the visible article width. This unusually busy case repeatedly invalidates layout across the document.
- **Scroll** moves 128 px per frame for 48 frames through the same text with the original width and font. It does not toggle styles.
- **Delayed images** assigns 56 URLs after the settling window, then waits 700 ms. Each unique URL returns the same locally generated 640 × 360 JPEG with caching disabled. The count covers distinct image requests issued by the measurement cutoff. Deferred requests can still run later.
- **Static images** uses the same URLs in the initial HTML. Chrome has finished fetching them before the timed interval starts. The request count includes navigation. CPU covers only activation and the subsequent 700 ms observation after settling.

CDP ThreadTime measures CPU on the renderer's main thread. TaskDuration measures time in renderer tasks and can include waiting. ProcessTime is renderer process CPU. None of these metrics represents the whole system. Memory is a single post-work, post-GC sample. The harness sums OS-reported resident set size (RSS) over the test browser's renderer PIDs, including any spare renderers. This can double-count shared pages and excludes GPU, browser, network and other processes. It cannot establish private memory, peak memory, or system RAM savings. JSHeapUsedSize is V8 heap usage, reported separately. RSS is omitted outside macOS and Linux.

## Functional checks

The run fails if the tab loses foreground status at the check points, a page error occurs during a trial, document height changes, or paired viewport screenshot hashes differ at the top, the end of the scroll, or the same deep anchor as applicable. The delayed feed must defer at least one request, then load a distant image on scroll and finish loading after navigation and cleanup. The engine must manage reader blocks and restore its styles. Separate checks cover application opt-out, explicit loading choices, articles with input or video controls and a newly inserted editor with a saved draft. Timing and memory results are recorded regardless of direction. Passing these synthetic checks cannot guarantee compatibility across sites, Chrome versions, accessibility tools, or user profiles.
