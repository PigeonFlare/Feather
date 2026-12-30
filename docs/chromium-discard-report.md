# Draft for Chromium — A transient reuse reservation can outlive every shutdown attempt after in-place discard

**Status** — Reproduced on an ARM64 macOS development build of Chromium 159.0.8154.113 at [d5259508](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2). This report has not been submitted. The behavior depends on the feature configuration. The reservation signal was absent in two fresh Google Chrome profiles of this version. Please verify applicability to current development builds and field trials.

## Reproduction

1. Build unmodified Chromium in release mode with the [lab arguments](../bench/fork/args.gn). Keep the sandbox and site isolation enabled. Confirm that in-place discard and the transient reservation policy are active. The [test variations](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/testing/variations/fieldtrial_testing_config.json#19219) include the latter on Mac.
2. Run [restore.cjs](../bench/fork/restore.cjs) with the unmodified executable, `long 1`, and inspect the first, unflagged arm. Later experimental switches have no implementation in stock. The fixture opens and visits 20 top-level tabs on distinct local sites. It returns to a disposable controller, discards the 20, checks their discarded state and samples renderer IDs and physical footprint.
3. Compare with an identical executable launched through a wrapper that adds `--disable-features=TransientKeepAlivePolicy`. Compare discarded count, renderer IDs, and the delta in `BrowserRenderProcessHost.FastShutdownIfPossible.DelayReason` through at least 90 seconds. Check bucket 7 for pending reuse and bucket 0 for successful shutdown. Also check that no tab has been reactivated.
4. For the measured unmodified comparison on public sites, follow [the pressure recipe](../bench/fork/README.md#pressure-and-restoration) with the same second-round roster and order. Only the controller has a debugging session. It stimulates memory pressure in the browser process. Chromium selects the discarded pages.

## Observed behavior

On public pages the same 12 tabs were discarded in both unpatched runs. With the test defaults there were 770 pending-reuse delays and two successful shutdowns. With the policy disabled there were zero pending-reuse delays and 14 successes. Total footprint dropped by 214 and 1,478 MiB respectively. These are browser-wide events and include other renderer exits. They cannot be mapped one-to-one to particular tabs.

A separate instrumented local comparison used the [lab patch](../bench/fork/pressure.patch) with release disabled, then enabled with a delay of five or 60 seconds. At 90 seconds all three runs still reported 20 discarded tabs. The table shows a single run per condition.

| Release | Policy releases recorded | Pending-reuse delays | Successful shutdowns | Renderer count | Browser MiB |
|---|---:|---:|---:|---:|---:|
| Unchanged | 0 | 1,300 | 0 | 25 | 835 |
| Five seconds | 20 | 260 | 20 | 5 | 314 |
| 60 seconds | 20 | 1,300 | 0 | 25 | 843 |

The release counter measures removal from the policy's tracking set and scheduling of its own reference decrement. It does not directly inspect the total reference count. These results bound the duration of the effect. They do not establish a permanent leak. All 60 test tabs reloaded with the expected history and session markers.

## Suspected interaction

The [transient policy](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/chrome/browser/performance_manager/policies/transient_keep_alive_policy.cc) starts its expiration timer after the last main frame is removed. In-place discard can retain a main frame. The [shutdown loop](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/content/browser/renderer_host/render_frame_host_impl.cc#1371) retries every 500 ms up to a [30-second timeout](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/content/browser/renderer_host/render_process_host_impl.h#222). Even its final attempt honors pending reuse. That explains why a late reservation release may be ineffective.

**Expected behavior to discuss** — A renderer hosting only discarded pages should remain eligible for ordinary shutdown once the last legitimate blocker expires. Is the intended reservation lifetime different when the main frame remains attached to an empty document? Could an in-place discard start the existing expiration timer, with a cancellation path on reuse and a normal shutdown eligibility check after expiry?

Please preserve independent keep-alives, process locks, shared renderers, active navigations, workers, devices and captures. A blind forced shutdown would be unsafe. The [public comparison](../bench/runs/pressure-field-mac.json), [policy control](../bench/runs/pressure-disabled-mac.json), [local runs](../bench/runs/pressure-restore-mac.json) and [guard results](../bench/runs/pressure-probes-mac.json) include the latency cost and negative cases. No production change is proposed here.
