# Feather Chromium lab for macOS ARM64

This experiment is separate from the extension. The original experiments used three alternative patches against [Chromium 159.0.8154.113](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2), the release corresponding to the local Google Chrome version at checkout. It creates no remote Chromium repository. Feather includes the patches, a build recipe and the [upstream notice](CHROMIUM-LICENSE) for Chromium source context. No Google credentials, account, personal browser profile or code-signing identity are required.

For the new study, see [pressure and restoration](#pressure-and-restoration). Treat all fork builds here as research artifacts.

Use a dedicated development machine with full Xcode, Apple's command-line developer tools, Git, Python, ample free storage and a reliable connection. Follow [Chromium's Mac build instructions](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/docs/mac_build_instructions.md) for prerequisites. A build downloads and executes upstream tools and can run for hours. The script refuses a nonempty destination. Monitor available disk space throughout the build. Start at the Feather repository root.

```sh
scratch=$(mktemp -d "${TMPDIR:-/tmp}/feather-chromium-XXXXXXXX")
bash bench/fork/build.sh "$scratch" grace
exe="$scratch/chromium/src/out/Feather/Chromium.app/Contents/MacOS/Chromium"
```

The default research build uses only [grace.patch](grace.patch). Its optional `--feather-lab-discard-grace` switch waits five seconds and rechecks the document and browser state before giving up the reservation. To reproduce the earlier builds as well, use separate directories. Each patch applies independently to the same upstream revision. We reused the compiled objects between builds during development.

```sh
initial=$(mktemp -d "${TMPDIR:-/tmp}/feather-first-XXXXXXXX")
bash bench/fork/build.sh "$initial" initial
first="$initial/chromium/src/out/Feather/Chromium.app/Contents/MacOS/Chromium"
immediate=$(mktemp -d "${TMPDIR:-/tmp}/feather-second-XXXXXXXX")
bash bench/fork/build.sh "$immediate" discard
second="$immediate/chromium/src/out/Feather/Chromium.app/Contents/MacOS/Chromium"
```

The switches default to off. The only experimental switch in the [second build](discard.patch) is `--feather-lab-release-on-discard`. It lets the speculative process recycling policy retire its own reservation when Chromium initiates an in-place discard of an eligible hidden page. It cannot request a discard or skip Chromium's ordinary shutdown checks.

The [initial build](experiment.patch) had two different switches.

* `--feather-lab-idle` adds an idle vote for selected frame sinks after 1.5 seconds of quiet. A new input event restarts the delay. Starting navigation, hiding, capture or audio changes can also release the vote. It uses a narrow test allowlist, has no stored setting and never changes the site's JavaScript APIs. It shares the existing per-frame throttle list, yielding to any incompatible stock interval. A native timing change can still delay logic that counts callbacks.
* `--feather-lab-protect-visible` excludes processes with a visible client when Chromium is already considering a candidate for bounded main-frame reuse. It cannot force reuse or move a loaded tab. It never relaxes Chromium's site or process-lock checks.
* The V8 trials select existing size and Lite modes individually on the command line. The tab trials use the browser's existing group policy. They require no custom engine code.

Only run the browser through the disposable test harnesses. A research build does not inherit Google Chrome's update service, signing, proprietary codecs, DRM or account integrations. Do not make it a default browser, install extensions for daily use in it, sign in to it or use an existing profile. Use an up-to-date browser for normal browsing.

## Repeat the measurements

Use the same external Node dependencies as the Feather benchmark suite. The visible runs open browser windows. Keep foreground tests in front. Group runs record whether the browser stayed in front, stayed behind other applications or switched. Treat these groups separately. The offline tests use local fixtures. The reading group test opts into signed-out visits to the public reading sample and needs a verified unpacked copy of uBlock Origin Lite. Temporary controllers get their permissions in disposable profiles only. No automatic unloading is part of Feather. Only the local fixture explicitly discards tabs it created.

```sh
mkdir -p build/fork
node bench/fork/check.cjs "$first" >build/fork/check.json
node bench/fork/heap.cjs "$first" >build/fork/heap.json
node bench/fork/heap.cjs "$first" nursery >build/fork/nursery.json
node bench/fork/heap.cjs "$first" large >build/fork/large.json
FEATHER_VISIBLE=1 node bench/fork/frames.cjs "$first" >build/fork/frames.json
node bench/fork/frames.cjs "$first" --headless >build/fork/controlled.json
node bench/fork/pool.cjs "$first" --stress >build/fork/stress.json
node bench/fork/pool.cjs "$first" --direct >build/fork/direct.json
node bench/fork/pool.cjs "$first" --tab-api >build/fork/tabs.json
FEATHER_VISIBLE=1 node bench/fork/pool.cjs "$first" >build/fork/pool.json
FEATHER_VISIBLE=1 node bench/fork/groups.cjs "$first" >build/fork/groups.json
FEATHER_VISIBLE=1 node bench/fork/groups.cjs "$first" --discard-study >build/fork/discard.json
FEATHER_VISIBLE=1 FEATHER_PUBLIC=1 node bench/fork/reading-groups.cjs "$first" "$ubol" >build/fork/reading-groups.json
# Second build only
FEATHER_VISIBLE=1 node bench/fork/groups.cjs "$second" --release-study >build/fork/release.json
node bench/fork/recovery.cjs "$second" >build/fork/recovery.json
# Third build only
FEATHER_VISIBLE=1 node bench/fork/groups.cjs "$exe" --grace-study >build/fork/grace.json
node bench/fork/recovery.cjs "$exe" --grace-study >build/fork/return.json
node bench/fork/report.cjs build/fork/*.json
```

## Energy Saver screen

The screen separately uses Chrome for Testing through Playwright. Supply the same uBOL path. Both methods use a second window. With `--park`, the controller goes to about:blank after changing mode and stays there through CPU timing. The headless check keeps the two-window arrangement and tests page visibility and focus. It has no desktop foreground measurement. Cadence is measured on the reading page before CPU timing. Access failures stay in the data. The retry command selects only focus, cadence, timeout or measurement failures on the fixed public roster.

```sh
export FEATHER_VISIBLE=1 FEATHER_PUBLIC=1
node bench/settled.cjs "$ubol" >build/fork/settled.json
node bench/settled.cjs "$ubol" retry build/fork/settled.json >build/fork/retry.json
node bench/settled.cjs "$ubol" blank >build/fork/blank.json
node bench/settled.cjs "$ubol" blank --park >build/fork/visible-blank.json
node bench/settled.cjs "$ubol" blank --park --headless >build/fork/park-blank.json
node bench/settled.cjs "$ubol" --park --headless >build/fork/park-read.json
node bench/fork/report.cjs --merge build/fork/settled.json build/fork/retry.json
```

Each saved run has a SHA-256 digest of its entry script. For earlier iterations use the following Git revisions of Feather to inspect the exact entry script. The common harness digest refers to lab.cjs where present. External browser versions and public content can change. The source checkout contains the latest harnesses.

| Run name without fork- or -mac.json | Revision |
|---|---|
| settled, blank, retry | d274b35, d70e4c3, 45b99bd respectively |
| check, heap | 40eac48 |
| frames, pool | f8f28c9, ba9d758 respectively |
| groups, reading-groups, controlled, nursery, stress | 1154c11 |
| discard | c5fb565 |
| direct | 424ab1d |
| large, tabs, release | 6b0be0d |
| grace, recovery, return, park-* | Current research snapshot |

## Pressure and restoration

Read [the study](../../docs/pressure.md) before running these tests. The commands below assume the existing external Node dependencies, macOS and Apple silicon. Run the two report scripts to examine the archived results without opening a browser.

```sh
node bench/fork/pressure-report.cjs
node bench/fork/chrome-report.cjs
```

Build `stock` and `pressure` with build.sh in separate empty scratch directories using the recipe above. Set `stock` and `patched` to their respective absolute Chromium executable paths. The [pressure patch](pressure.patch) applies directly to the original revision. The regular browser, its profile and the Feather extension need no changes. The early-start test is a research driver available only in the patched browser with a dedicated switch and browser-level debugging pipe. Keep these experiments confined to disposable profiles.

```sh
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
node bench/fork/reservations.cjs "$chrome"
node bench/fork/pressure-guards.cjs "$patched"
node bench/fork/pressure-guards.cjs "$patched" --child
node bench/fork/restore.cjs "$patched" short 4
node bench/fork/restore.cjs "$patched" long 1
```

The long version samples up to 600 seconds per arm. For the archived retry check we ran a copy of restore.cjs with `90,180,300,450,600` replaced by `90`. The earlier study and rejected prototypes in the probes file have their own source digests. Their results are excluded from the current comparisons.

The following checks contact public websites. They open fresh, signed-out test profiles. Chrome's internal debugging pages are enabled via the user interface only in the temporary tab-test profile. This study deliberately discards disposable pages. Expect substantial network, memory and CPU use. Run one command at a time. Stop if the host is under pressure. The browser-only signals in pressure.cjs run after the ten-minute protection interval. The operating system receives no forced pressure.

```sh
FEATHER_PUBLIC=1 node bench/fork/opening.cjs "$chrome" 3
FEATHER_PUBLIC=1 FEATHER_DISCARD=1 node bench/fork/chrome-tabs.cjs "$chrome" full 3
export FEATHER_PUBLIC=1 FEATHER_PRESSURE=1
for pair in stock-1 grace-1 hint-1 grace-2 hint-2 stock-2 hint-3 stock-3 grace-3
do
  mode=${pair%-*}
  exe="$patched"
  if [ "$mode" = stock ]; then exe="$stock"; fi
  node bench/fork/pressure.cjs "$exe" "$mode" "${pair#*-}" > "$pair.json" || exit 1
done
```

For the policy control, use a local executable wrapper that runs the unmodified stock build with the extra flag below. Pass its absolute path as the browser to `pressure.cjs` with arguments `base 2`. The raw control file records that additional flag in `launcherFlags`. Set and export `STOCK_CHROMIUM` to the stock executable before using this wrapper.

```sh
#!/bin/sh
exec "$STOCK_CHROMIUM" --disable-features=TransientKeepAlivePolicy "$@"
```

The harnesses write one JSON document to stdout and progress to stderr. Archive comparisons group those documents by trial. The report scripts consume the tracked groups and check the primary harness digests. Keep new trials outside the checkout until their inputs and collection conditions have been verified.
