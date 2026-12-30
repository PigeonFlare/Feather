# Renderer reclamation and the cost of returning to a tab

**No tested approach preserved both the RAM saving and normal return speed.** In the installed Google Chrome, dropping 20 signed-out public pages saved a median **2.05 GiB** while they stayed unloaded. Reopening cost an extra **192 ms per tab** at the median of matched differences, plus about **21–22 CPU seconds** for the set. Three sites repeatedly lost the reader's position. We left Feather unchanged and stopped the fork work.

The experimental fork recovers memory from a policy enabled in our Chromium test build. We saw no evidence of that policy in fresh profiles of the installed Chrome. The [Chromium issue draft](chromium-discard-report.md) describes why a reservation can outlive normal shutdown retries. It has not been submitted.

[Installed Chrome](#installed-chrome) · [Fork comparison](#the-chromium-fork) · [Policy control](#the-missing-control) · [Local prototype](#why-the-local-prototype-looked-better) · [Reproduction](../bench/fork/README.md#pressure-and-restoration)

## Installed Chrome

We used the installed Google Chrome 159.0.8154.113 on a 24 GB Apple silicon Mac, with temporary signed-out profiles in headless mode. The 20 public reading pages include articles, documentation, a discussion and a course page. This is a convenience sample. It does not represent signed-in apps, personal browsing frequency, a foreground window or an operating system running out of memory.

We made three rounds of three serial launches. Two controls kept every page loaded. A third used Chrome's own **Urgent Discard** action on each test page in chrome://discards. We rotated launch order and reversed tab order in the middle round. Every site had a unique origin. Each tab was selected, loaded, scrolled and given two temporary test markers. The measurement sessions detached before switching away. All arms waited 30 seconds and opened the same diagnostic UI. We closed it before taking the hold samples. We verified all 60 discards through the UI and again through the document flag after reload. No transient reservation events appeared in any of the nine launches.

### Memory while tabs stayed discarded

All numbers are summed process physical footprint in MiB. The hold value is the median at 25, 35 and 45 seconds. Extra saved subtracts the mean of the two control drops from the discard arm's drop, using each browser's own pre-intervention footprint. This accounts for some unrelated settling. In two controls, footprint fell by over 400 MiB on its own.

| Round | Kept A | Kept B | Discarded | Extra saved | After reopening all 20 in discard arm |
|---|---:|---:|---:|---:|---:|
| 1 | 2,546 | 2,504 | 377 | 2,207 | 3,591 |
| 2 | 2,491 | 2,452 | 357 | 2,103 | 3,282 |
| 3 | 2,449 | 2,495 | 356 | 1,959 | 3,553 |

At 45 seconds each untreated launch had 36 renderer processes. Each discard launch had three. Once all tabs reopened, the discard arm was above both controls in every round. That snapshot was taken immediately after the return sequence. It does not show a persistent leak.

### What a return cost

We selected each tab in reverse opening order. The clock ran until we observed a visible document with contentful paint, text, links, scrollable height and a two-frame signal. This includes measurement attachment and polling. It measures a usable reading surface, with no guarantee that an app has finished initializing. One second later we checked scroll position before testing a small scroll. Per-return CPU covers the entire browser tree during that interval, including unrelated tabs. Brief processes may be missed.

| Metric | Kept A | Kept B | Discarded |
|---|---:|---:|---:|
| Median return, ms | 41 | 41 | 251.5 |
| P95 return, ms | 60 | 105 | 1,076 |
| Median CPU per return window, ms | 144.5 | 144 | 1,291 |
| Whole return sequence, CPU seconds by round | 5.5 / 6.0 / 5.9 | 5.7 / 5.9 / 6.5 | 26.8 / 27.5 / 27.8 |
| Session storage intact | 60/60 | 60/60 | 60/60 |
| In-memory test marker intact | 60/60 | 60/60 | 0/60 |
| Scroll position changed by over 100 px | 6/60 | 5/60 | 14/60 |

For each site and round we subtracted the average of the two controls. All 60 reloads took longer. The median penalty was 192 ms and the P95 penalty was 1,035 ms. The median extra CPU was 881 ms, positive in 58 of 60. Subtracting two separately computed medians yields a different number.

**State matters.** Every discarded GitHub, React and web.dev visit returned about 750–778 pixels above its recorded position. Neither control showed those shifts on those sites. Wikipedia and HowStuffWorks also drifted in controls. The JavaScript marker demonstrates loss of volatile page state. No real draft, login, purchase or form submission was tested. The harness did not enter personal information.

### Results by site

Each time column is a median across the three rounds. Added CPU is the median paired difference in whole-browser CPU. The scroll count covers the discard arm. The negative NASA measurement includes activity elsewhere in the browser. Each site represents a single URL. Patagonia returned a very short page in this environment, so treat that row cautiously.

| Site | Matches | Kept ms | Reload ms | Added CPU ms | Scroll shifts over 100 px |
|---|---:|---:|---:|---:|---:|
| Wikipedia | 3 | 49 | 257 | 793.5 | 3 |
| HowStuffWorks | 3 | 50 | 182 | 1541 | 2 |
| Patagonia | 3 | 39 | 307 | 180.5 | 0 |
| Our World in Data | 3 | 41 | 398 | 741.5 | 0 |
| Harvard | 3 | 40.5 | 754 | 1040.5 | 0 |
| MIT | 3 | 41 | 151 | 1262 | 0 |
| freeCodeCamp | 3 | 34 | 219 | 1473.5 | 0 |
| JavaScript.info | 3 | 41 | 176 | 2739 | 0 |
| React | 3 | 41 | 193 | 2625.5 | 3 |
| W3Schools | 3 | 41 | 210 | 1608 | 0 |
| Hacker News | 3 | 34 | 108 | 151.5 | 0 |
| Python discussion | 3 | 41 | 1068 | 1568 | 0 |
| GitHub discussion | 3 | 88 | 2223 | 1054 | 3 |
| NASA Mars | 3 | 66.5 | 250 | -102 | 0 |
| National Park Service | 3 | 37 | 377 | 911.5 | 0 |
| web.dev | 3 | 41.5 | 732 | 823.5 | 3 |
| Go | 3 | 32.5 | 152 | 341.5 | 0 |
| Kubernetes | 3 | 41.5 | 253 | 386 | 0 |
| Apple Support | 3 | 41.5 | 341 | 534 | 0 |
| Python docs | 3 | 33 | 157 | 159 | 0 |

A manual unload command would be useful only when users knowingly trade state and return speed for temporary headroom. Chrome already performed the reclamation here. The data supplies no reason to add automatic discards or request more extension permissions. A normal foreground, signed-in session under genuine OS pressure could behave differently.

[Raw installed-Chrome trials](../bench/runs/pressure-installed-mac.json) · [Analysis](../bench/fork/chrome-report.cjs)

## The Chromium fork

We used ARM64 Chromium 159.0.8154.113 on a 24 GB M4 Pro. We compiled the original source and the [research patch](../bench/fork/pressure.patch) separately with the same build settings. The experiments used new headless processes, a private debugging pipe, disposable profiles, normal process isolation and the sandbox. No personal profile, account, Feather installation, ad blocker or signed-in workload was involved. The patched executable is a local development build. No browser binary is distributed.

### Public pressure test

We opened 16 reading tabs one at a time and selected each one. The test switched to a controller and opened Steam, BBC, Cloudflare, Stripe, Notion and Harvard as a second burst. It allowed at least 610 seconds since the reading set was last visible, respecting Chromium's ten-minute recent-use protection. The new pages and other processes on the Mac provided a real working set. A disposable extension checked the specified origins and returned measurements. Only its control page was attached to DevTools.

**Pressure was controlled.** We sent a moderate notification followed by 12 critical notifications about five seconds apart to the browser process. Chromium chose which pages to discard. No page was manually discarded in this part. The Mac reported normal pressure throughout the nine main runs, and we observed zero swap-out growth from the moderate sample to the final hold sample. This tests the browser's response to pressure with real pages. It cannot establish a reduction in swapping, system stalls, battery use or performance on an 8 GB machine. We deliberately avoided exhausting a shared computer.

The three arms ran serially in rotating order. Separate tests used parts of the initial ten-minute waiting periods. All timed discard and return comparisons ran without other benchmark jobs. The first and third rounds reversed the loading order relative to the second, which changed the 12 tabs selected. Within each round all three arms discarded the **same 12 URLs**. All 198 initial visits and 108 returns passed the field checks. The order of the return visits was fixed within each round.

We sampled summed macOS physical footprint across the browser process tree. Memory reclaimed is the drop from just after the moderate signal to the median of the snapshots 25, 35 and 45 seconds after the critical sequence. Extra reclaimed is the difference between two such drops in the same round. This corrects for different starting footprints, though page activity and unrelated exits still affect the result. The hint was sent **after** the memory samples. Differences between those two release arms during the hold cannot be attributed to warming.

| Round | Unmodified MiB freed | Five-second release | Release plus later hint | Extra with release | Extra with later hint | Policy releases, plain / hinted |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 529.5 | 766.3 | 793.5 | 236.8 | 264.0 | 3 / 4 |
| 2 | 213.5 | 920.8 | 930.6 | 707.2 | 717.1 | 7 / 7 |
| 3 | 520.9 | 822.8 | 789.3 | 302.0 | 268.4 | 4 / 4 |

The switches change what happens to an already discarded page. They do not make a loaded tab consume less memory. The grace arm relinquishes only the policy's own prospective reuse reservation on a qualifying page. The hint arm can also start the selected tab's original renderer process without starting a navigation. The driver supplies the exact target 100 ms before selection, an optimistic prediction with no misfires in the public trial. Controls have the same wait. The wait is excluded from click-to-response latency. We used no hover predictor, debugger extension or page callback override.

Return timing starts at tab selection and ends after first contentful paint, a minimum amount of scrollable text and links, an observed scroll and two animation frames. The probe checks origin, the active tab, discarded state and obvious challenge pages. It retries a failed scroll up to four times. These checks do not verify every control or prove visual equivalence. The timing is a usability proxy. It is sensitive to server delays and late rendering. Histograms identify 15 visits in which a hint actually started a renderer. The table uses **paired differences by URL and round**, with positive values meaning slower.

| Subset | Grace vs unmodified, median / P95 ms | Hint vs unmodified, median / P95 ms | Hint vs grace, median ms |
|---|---:|---:|---:|
| All 36 matches | +8.5 / +239 | +6.5 / +293 | −4.5 |
| 15 with confirmed startup | +104 / +274 | +71 / +302 | −41 |
| 21 without startup | −15 / +99 | −18 / +101 | +1 |

The 15 visits were selected by the **hint arm's** counter. The grace arm released one fewer renderer in round one. On these 15 the hint beat the unmodified browser on only three visits. Median first paint was 10 ms earlier even though the scroll check finished later. GitHub's apparent 1,273 ms improvement coincided with a 1,222 ms faster first byte. With small samples and varying content the P95 for 15 observations is the maximum. Identical median differences need not add across comparisons. The results reject a reliable no-slowdown claim. They do not measure every possible predictor.

### The missing control

The fourth arm used the same unpatched executable with only `--disable-features=TransientKeepAlivePolicy` added, against the second round's exact sequence. Its single run freed **1,477.7 MiB**, exceeding both fork runs. Chromium recorded zero pending-reuse shutdown delays, against 770 in the unmodified default run. Returning was slower than unmodified on ten of 12 pages by a median 172.5 ms across all 12. This control ran later and has no repeat. The result identifies a tradeoff under this configuration. It provides no evidence that the fork improves on the installed browser.

| Reopened site | Unmodified ms | Grace ms | Hint ms | Policy off ms |
|---|---:|---:|---:|---:|
| W3Schools | 309 | 284 | 310 | 502 |
| Our World in Data | 775 | 967 | 907 | 1,009 |
| Stack Overflow | 1,636 | 1,225 | 1,547 | 1,395 |
| HowStuffWorks | 416 | 336 | 403 | 446 |
| Python docs | 203 | 349 | 241 | 355 |
| NASA Mars | 461 | 492 | 486 | 722 |
| React | 421 | 318 | 324 | 370 |
| MDN | 289 | 376 | 335 | 612 |
| Apple Support | 614 | 888 | 916 | 1,037 |
| Hacker News | 269 | 269 | 225 | 308 |
| GitHub discussion | 5,036 | 3,716 | 3,763 | 5,397 |
| Wikipedia | 3,709 | 3,937 | 3,843 | 3,820 |

The final two returns in the third grace run and the policy-off run overlapped an additional background discard, Apple Support and JavaScript.info respectively. The original 12 returns were all measured. We exclude the post-return snapshots from the memory-savings calculation. See [nine trials](../bench/runs/pressure-field-mac.json) and [disabled control](../bench/runs/pressure-disabled-mac.json).

## Why the local prototype looked better

We tried moving the restore to a ready spare renderer. All 20 local restores lost the history marker. We dropped that prototype. The next experiment kept the original process host and used its normal initialization path. A false prediction attempts to release the unused process after two seconds, subject to ordinary shutdown checks. A request counter verified that no predicted page was fetched before selection. We measured an incorrect prediction before the 20 actual returns in each launch. It added a median 17.6 MiB at 350 ms. All four expired without a page load.

Four rotating rounds each included two controls, grace and grace with a hint. Each launch restored 20 previously selected loopback pages across separate origins. Each lead had 16 observations per arm. The measured interval starts at selection. It ends after load, two animation frames, a local fetch and receipt by the server. The local fixture is different from the public scrolling test. All 320 returns preserved tested session storage, history state and window name, had the expected link count, identified as discarded and loaded exactly twice including initial navigation.

| Advance signal | Control A ms | Control B ms | Grace ms | Grace with hint ms |
|---|---:|---:|---:|---:|
| None | 67 | 66.5 | 127 | 127 |
| 30 ms | 68.5 | 68.5 | 128 | 83.5 |
| 75 ms | 69 | 69 | 129.5 | 74 |
| 150 ms | 74 | 74 | 131 | 81.5 |
| 300 ms | 70 | 71 | 132 | 88.5 |

At ten seconds the two controls used 908 and 888 MiB. Grace and the hint arm used 378 and 381 MiB. The entire subsequent period including the false prediction, waits and returns cost 4.26 and 4.21 CPU seconds in the controls versus 6.06 and 5.81 in the two fork arms. Early process startup shifted some work before selection. It left substantial CPU cost.

The first eligibility guard released a cross-origin iframe case it was meant to exclude. The revised guard checks the live document tree as well as the performance graph, and declines a loading document. The final probe covered a simple page, a second discard with a stale timer, a slow reload hidden before commit, closing during reload, process sharing, pinning, a worker and a cross-origin child. The old timer caused no release before the new deadline. In eight extra child trials the direct tree check observed the child every time, with zero reservation releases. Capture, edited forms, devices and every possible race remain unverified. The earlier pilots, including the history and iframe failures, are archived separately from the main results. An early public pilot sampled before first paint and missed three scroll checks. One YouTube page failed qualification. The final script waits for paint and uses the same fixed six additional sites in all arms.

The [timing check](chromium-discard-report.md) compared untreated, five-second and 60-second release through 90 seconds, one launch each. Both treatments recorded all 20 reservation releases. Only the five-second delay shut down those 20 renderers. The source has a finite retry window. We did not test whether the processes would eventually be reclaimed after ten minutes of remaining discarded.

[Local measurements](../bench/runs/pressure-restore-mac.json) · [Guard checks and excluded pilots](../bench/runs/pressure-probes-mac.json)

## Is the policy active in Google Chrome?

Chromium declares the [feature disabled by default](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/components/performance_manager/features.cc#347). The local development build includes an [enabling test variation](https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/testing/variations/fieldtrial_testing_config.json#19219).

We opened and closed 14 local pages in each of four fresh profiles of the installed Google Chrome 159.0.8154.113. In the two default runs and the explicitly disabled run, no transient policy events were recorded. A positive control explicitly enabled both the policy and empty-renderer tracking. It recorded 21 events, 11 evictions and ten expirations. At 1.5 seconds after closing, the positive control held 17 renderers and 396 MiB. The defaults held seven renderers and 244–246 MiB. After another 24 seconds all four held six renderers and 215–218 MiB. Absent events alone would be inconclusive. Combined with the positive control and footprint, the fresh defaults behaved much like the disabled run. A personal profile may have other experiments. We did not access it.

The earlier [local study](../bench/runs/fork-release-mac.json) did show lower opening CPU in the policy-off arm in all four rounds, about 9.2 seconds against 11.0 in both controls. The cost includes a fixed wait. In the installed browser we opened Wikipedia, Go, React, MDN, Python docs and JavaScript.info in four configurations over three rounds. Every load passed. We navigated to the address of an existing same-site link and went back on five sites. The expected Go link was missing. The test used browser navigation to the link destination, so it does not cover custom click handlers.

| Configuration | Opening CPU by round, seconds | Returns retaining original time origin |
|---|---|---:|
| Default A | 6.51, 7.07, 7.87 | 13 / 15 |
| Default B | 7.02, 8.42, 7.50 | 13 / 15 |
| Policy disabled | 7.52, 8.43, 7.15 | 14 / 15 |
| Policy and tracking enabled | 6.98, 8.46, 7.88 | 14 / 15 |

The disabled arm never saved 10% against both controls. These short open-and-back visits did not produce policy events even in the enabled arm. They cannot isolate a policy effect. The back test used attached measurement sessions without Feather or uBlock Origin Lite. An unchanged time origin suggests that the same document returned. It does not demonstrate extension compatibility with the back-forward cache.

[Installed browser probes](../bench/runs/pressure-chrome-mac.json) · [Reproduction instructions](../bench/fork/README.md#pressure-and-restoration)
