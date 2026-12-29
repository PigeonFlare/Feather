# Does asking sites to reduce motion save CPU?

**Yes on some sites. The screen cleared the five-site threshold.** The tested preference belongs to Chrome. Feather was absent throughout these tests. This result supports researching an opt-in mode. It does not establish that Feather can deliver the same behavior with its current permissions.

| Setup | Complete pages | CPU passes | Passes with similar text and scroll | Median CPU change | Median mean RAM change |
|---|---:|---:|---:|---:|---:|
| Plain Chrome | 20/20 | 9 | 7 | −6.51% | −0.73% |
| uBlock Origin Lite + Maximum Memory Saver | 19/20 | 7 | 5 | −6.09% | −0.44% |

Each percentage gives one vote per complete page. Control-to-control gaps were 2.07% and 2.41% for CPU respectively, and 3.52% and 2.28% for RAM. **No convincing general RAM saving emerged.** These 20 signed-out pages include several animation-heavy marketing sites. They cannot predict savings across someone's tabs.

## How we judged a win

The [three-round data](../bench/runs/calm-0.9.0.json) contains 360 attempted visits and 359 successful ones. Each site was visited in two independent control browsers and one reduced-motion browser, under each of the two setups, three times. We rotated roles, sampled CPU across browser processes and measured time-weighted macOS footprint. Only one site per browser was open for each trial. A navigation failed for one Slack control in round one with uBlock Origin Lite and Memory Saver enabled. Both complete rounds missed the threshold. Even a win in the missing round would have left Slack short of two wins.

The initial unscored setup attempts caught a naming collision and an asynchronous tab-close race. The complete run started from fresh profiles after both fixes. On Chrome for Testing 161.0.8219.4 for Apple silicon, the suggested command-line flag left the page reporting no reduction. The scored trials used [Chrome's CSS media emulation](https://developer.chrome.com/docs/devtools/rendering/emulate-css/) before navigation and verified both media queries before and after scrolling. No operating-system setting was changed.

A site needed at least 10% lower median CPU against each control, a median saving larger than the absolute control gap, and a reduction of at least 10% against both controls together in two or more rounds. We applied that rule separately to each setup. This is a screening criterion, not a statistical significance test. See [commands, exclusions and measurement details](bench.md#reduced-motion-and-reading-pages).

## What changed on the pages

- **Apple and Mozilla** lost their in-view animations at the first check. Both retained similar text counts and scroll positions. Apple had the largest CPU saving among the five comparable pages with uBlock Origin Lite and Memory Saver.
- **Cloudflare** had one playing video in view under both controls and zero under reduced motion. The in-view animation counts alone would have missed this change.
- **Stripe** went from about 3.5% of the sampled pixels changing after scrolling to zero with reduced motion. Its median initial animation count stayed at three in the stacked comparison.
- **GitHub and Notion** exposed more text under reduced motion. For example, GitHub's first stacked comparison went from 3,658 characters to 5,215, and the in-view canvas count fell from one to zero. Page height and scroll position were unchanged in that trial. Different text lengths can reflect content appearing earlier. These counts cannot prove equivalent behavior, so both pages are excluded from the stricter count.
- **Steam** saved CPU with matching initial in-view video and animation counts. Total running animations fell from two to one. Its first contentful paint in plain Chrome went from a median control time of 242 ms to 424 ms. The direction reversed in the stacked comparison (250 → 240 ms). Two warm plain runs were slower to paint. Different server response times can contribute to these paint differences. Investigate this before treating the CPU improvement as a user-experience win.
- **NASA** showed 10.84% lower median CPU versus the control average in the stacked run. It missed the cutoff against the second control (9.00%) and cleared both controls together in just one round.

## Interpreting the per-site tables

Arrows run from the average of the two controls to reduced motion, taking the median across rounds for each side. Percentage changes are medians of paired changes, so they can differ from dividing displayed values. The control gap is the median absolute CPU difference divided by the control mean. RAM includes the whole test browser and caches left by previous visits.

Moving pixels gives the percentage of a viewport crop changing between two frames about 450 ms apart **after** the scroll. The animations column counts running animations whose target intersects the viewport **before** scrolling. These are distinct checkpoints. A zero can miss motion elsewhere or at another time. Differences may also reflect dynamic content, loading or scroll timing. No screenshots were retained. The raw observations include visible video and canvas counts, paint timing, scroll distance, text length and the difference between control frames.

† At least one round differed in text length by a factor greater than 1.25 or scroll position by more than 300 px. The page still contributes to the main result.

## uBlock Origin Lite and Maximum Memory Saver

| Page | CPU ms | CPU change | Control gap | Mean MiB | RAM change | Moving pixels % | Animations | Pass |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| wikipedia | 1565 → 1273 | -5.6% | 9.6% | 1162 → 1176 | +1.7% | 0 → 0 | 1 → 0 | No |
| bbc | 2710 → 2721 | +0.4% | 1.6% | 1180 → 1192 | +1.1% | 0 → 0 | 1 → 1 | No |
| hackernews | 426 → 429 | +0.6% | 1.6% | 1255 → 1352 | +3.5% | 2.65 → 5.3 | 0 → 0 | No |
| verge | 2892 → 2746 | -6.1% | 1.8% | 1102 → 1063 | -3.4% | 0 → 0.18 | 0 → 0 | No |
| github | 3180 → 1490 | -53.9% | 5.8% | 950 → 916 | -7.5% | 0.13 → 0 | 8 → 0 | Yes † |
| mdn | 1659 → 1670 | +0.6% | 1.9% | 1157 → 1101 | -0.8% | 0.08 → 0.16 | 0 → 0 | No |
| w3schools | 1259 → 1164 | -7.7% | 1.9% | 950 → 1002 | +7.5% | 0 → 0.35 | 0 → 0 | No |
| bootstrap | 528 → 537 | +1.7% | 2.4% | 892 → 885 | -1.3% | 0 → 3.53 | 0 → 0 | No |
| steam | 2767 → 2381 | -17.5% | 6.3% | 1209 → 1219 | +0.9% | 0 → 0 | 1 → 1 | Yes |
| twitch | 5348 → 5513 | +3.1% | 3.1% | 1242 → 1226 | -4.7% | 0.02 → 0 | 2 → 2 | No |
| giphy | 2890 → 2944 | +1.9% | 1.8% | 1403 → 1334 | -3.2% | 14.6 → 14.12 | 1 → 1 | No † |
| apple | 2110 → 1104 | -47.7% | 1.5% | 1023 → 1018 | -0.4% | 0.6 → 0 | 9.5 → 0 | Yes |
| mozilla | 902 → 696 | -22.8% | 3.3% | 955 → 973 | -2.2% | 0 → 0 | 12 → 0 | Yes |
| nasa | 1519 → 1324 | -10.8% | 3.5% | 1008 → 1007 | -0.2% | 0 → 0 | 0 → 0 | No |
| weather | 537 → 520 | +1.2% | 3.4% | 888 → 877 | -1.2% | 0 → 0 | 0 → 0 | No |
| microsoft | 3196 → 3167 | -1.7% | 1.6% | 1135 → 1137 | +0.2% | 0 → 0 | 0 → 0 | No |
| cloudflare | 4039 → 3244 | -21.7% | 2.3% | 1619 → 1537 | -4.8% | 0.11 → 0 | 2 → 2 | Yes |
| slack | 5506 → 5007 | -9.1% | 16.3% | 1333 → 1369 | +2.7% | 0 → 0 | 0 → 0 | 2/3 rounds |
| notion | 2643 → 2003 | -24.2% | 3.0% | 1206 → 1221 | +1.3% | 1.13 → 0 | 0 → 0 | Yes † |
| stripe | 4190 → 2935 | -31.4% | 2.5% | 1378 → 1382 | +0.3% | 3.5 → 0 | 3 → 3 | Yes |

## Plain Chrome

| Page | CPU ms | CPU change | Control gap | Mean MiB | RAM change | Moving pixels % | Animations | Pass |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| wikipedia | 1606 → 1272 | -19.7% | 0.6% | 1138 → 1121 | +0.7% | 0 → 0.28 | 1 → 0 | Yes |
| bbc | 2274 → 2258 | +0.3% | 2.0% | 1381 → 1363 | -1.6% | 0 → 0 | 1 → 1 | No |
| hackernews | 412 → 413 | +0.2% | 1.2% | 887 → 950 | +0.6% | 0 → 0 | 0 → 0 | No |
| verge | 7306 → 6723 | -4.5% | 3.0% | 1407 → 1469 | +4.3% | 0 → 0 | 0 → 0 | No |
| github | 3130 → 1509 | -51.8% | 0.7% | 1073 → 1030 | -4.0% | 0.13 → 0 | 8 → 0 | Yes † |
| mdn | 1558 → 1529 | +1.3% | 1.3% | 1197 → 1173 | -2.0% | 0.11 → 0.07 | 0 → 0 | No |
| w3schools | 3575 → 3525 | -1.2% | 4.2% | 1463 → 1470 | -2.8% | 0 → 0.4 | 0 → 0 | No |
| bootstrap | 747 → 709 | +6.7% | 2.9% | 880 → 896 | -0.8% | 1.64 → 3.41 | 0 → 0 | No |
| steam | 2637 → 2196 | -15.5% | 2.8% | 1066 → 1016 | -2.9% | 0 → 0 | 1 → 1 | Yes |
| twitch | 4947 → 4920 | -3.4% | 0.5% | 1337 → 1334 | +0.5% | 0.03 → 0.02 | 2 → 2 | No |
| giphy | 3002 → 3098 | +0.1% | 0.3% | 1190 → 1262 | +3.4% | 14.37 → 15 | 1 → 1 | No |
| apple | 2005 → 1051 | -47.6% | 0.8% | 1295 → 1261 | -2.5% | 0.29 → 0 | 9 → 0 | Yes |
| mozilla | 1054 → 792 | -21.8% | 1.9% | 1079 → 1103 | -3.7% | 0 → 0 | 12 → 0 | Yes |
| nasa | 1653 → 1503 | -12.2% | 2.9% | 989 → 992 | +0.4% | 0 → 0 | 0 → 0 | Yes |
| weather | 661 → 677 | +0.1% | 6.8% | 1043 → 969 | +0.4% | 0 → 0 | 0 → 0 | No |
| microsoft | 3916 → 3850 | +0.4% | 2.2% | 1096 → 1080 | -3.5% | 0 → 0 | 0 → 0 | No |
| cloudflare | 4346 → 3546 | -18.9% | 2.1% | 1439 → 1318 | -8.4% | 0.11 → 0 | 2 → 2 | Yes |
| slack | 7063 → 6219 | -8.5% | 4.0% | 1401 → 1470 | +3.5% | 0 → 0 | 0 → 0 | No |
| notion | 2539 → 1887 | -25.2% | 2.3% | 1121 → 1115 | -0.3% | 1.36 → 0 | 0 → 0 | Yes † |
| stripe | 4633 → 3266 | -29.5% | 1.2% | 1519 → 1542 | -0.7% | 3.45 → 0 | 3 → 1 | Yes |


## Confirmation in a visible window

[18 additional visits](../bench/runs/calm-window-0.9.0.json) ran one at a time in a visible, disposable Chrome for Testing window with uBlock Origin Lite and Maximum Memory Saver. GitHub and Apple were chosen for their strong first-round results. The order changed each round. All 18 visits reported focus and visibility at both checks, and all reached a 1,620 px scroll position.

| Page | Headless CPU change | Visible CPU change | Visible CPU control gap | Visible mean RAM change | RAM control gap |
|---|---:|---:|---:|---:|---:|
| GitHub | −53.91% | −54.20% | 1.70% | −4.47% | 12.63% |
| Apple iPhone | −47.72% | −48.24% | 3.96% | +6.00% | 25.75% |

In all three rounds on each page the reduced-motion visit used at least 10% less CPU than both controls. This reduces the likelihood that competition between simultaneous browsers explains those two results. The RAM differences were smaller than control variation. This confirmation covers two selected cases. It cannot establish the magnitude of the effect elsewhere or prove a battery-life improvement.

## Are article and course embeds common enough?

The [initial reading check](../bench/runs/reading-0.9.0.json) used another 20 public pages with uBlock Origin Lite and Maximum Memory Saver. Thirteen loaded successfully. HowStuffWorks and MIT OpenCourseWare each exposed one large YouTube iframe. Five other links returned HTTP 403 and two returned 404. Those seven failed visits contribute no evidence about embeds. No access limits were bypassed.

The [ordered reserve list](../bench/runs/reading-reserve-0.9.0.json) added seven usable pages in nine attempts. One more player appeared on the NASA Mars page. Counting both samples, **3 of 20 usable pages** contained a qualifying embed. That falls short of five. The replacement list was chosen after seeing the initial results, and the combined sample is weighted toward educational and technical pages. It does not represent a user's private browsing. A player can be expensive when present, as shown in the [separate player test](field.md#a-single-player-can-matter). That finding does not imply a frequent saving across this set.

## What this means for Feather

The [follow-up implementation study](calm-probe.md) tested three strategies in an unpacked copy of Feather and reproduced a compatibility failure with a required page control.

I would keep the existing extension unchanged and treat this as a reason to investigate a separate opt-in feature. A system-wide reduction is the simpler option for people who already want less motion everywhere. This test did not change any personal system or browser settings.

The most direct way for a Chrome extension to send the same emulation command would involve a debugger attachment. Chrome requires a debugger permission and shows a profile-wide warning while attached. [Chrome debugger API](https://developer.chrome.com/docs/extensions/reference/api/debugger). That is a poor fit for a lightweight extension. I found no reduced-motion control in [Chrome's content settings API](https://developer.chrome.com/docs/extensions/reference/api/contentSettings) or in a local check of the API keys on this build. A secure loopback page also reported no `navigator.preferences` interface. These checks do not rule out every future implementation.

Changing only CSS could miss graphics and videos controlled by JavaScript. Overriding page APIs risks compatibility. Before adding a mode, demonstrate a reversible, permission-compatible implementation and verify keyboard access, essential content, video controls, text, scroll restoration and first paint. Retest the installed implementation against both repeated baselines. Do not credit the projection to Feather until then.
