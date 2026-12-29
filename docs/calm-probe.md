# Can Feather deliver Calm mode with its existing permissions?

**A substantial part of the CPU gain is accessible on four tested pages. None of the three approaches was safe enough to ship across arbitrary sites.** Changing what JavaScript sees was the strongest single approach. It also made a required button disappear on a controlled test page. I would leave Feather's shipped behavior and permissions unchanged.

## What we ran

The [original screen](calm.md) identified seven promising pages with uBlock Origin Lite and Maximum Memory Saver. We retested all seven in [126 new visits](../bench/runs/calm-probe-0.9.0.json). Every six-way comparison completed in each of three rounds on Chrome for Testing 161.0.8219.4 for Apple silicon. We ran two control copies of Feather without active features, a browser-level reduced-motion reference and three lab strategies. The same six uBlock rulesets and Maximum Memory Saver were present throughout.

Only the reference requested reduced motion from Chrome. The prototypes used a staged copy of Feather with no debugger permission. The harness pre-granted only the seven HTTPS origins in the temporary manifest. Registrations were limited to the current origin, top frame and browser session. Test automation collected the measurements. It did not grant the prototypes access to a debugging session. No changes were made to the installable extension or personal profiles.

- **JS** runs at document start in the page's JavaScript environment. It intercepts only simple motion queries through `matchMedia`. It returns a real constant media-query object and preserves the query's reported name. Scripts checking the preference directly can choose their own lower-motion behavior. Compound queries, CSS, subframes and previously saved references can still see the real preference.
- **CSS** makes a bounded pass at document end. It edits supported motion conditions on readable rules, retaining supported viewport tests. This cannot affect decisions that scripts have already made. Cross-origin sheets may be unreadable. Late styles, imports and other unsupported syntax can escape the pass.
- **Both** runs both strategies. It inherits their limits, and it writes to page-owned stylesheet rules. It does not implement a native preference.

The ability to register a main-world content script is documented in [Chrome's scripting API](https://developer.chrome.com/docs/extensions/reference/api/scripting). Sharing the page environment makes the wrapper observable and potentially replaceable by site code. The direct browser-emulation route uses a [debugger attachment](https://developer.chrome.com/docs/extensions/reference/api/debugger), which requires a separate permission and triggers a profile-wide warning. None of the experiments justify that trade-off.

## Paired results

**Method correction.** This first probe ran two batches per comparison. JS ran with the first control, while CSS and both ran with the second. Both controls always occupied the same profile, so their gap does not capture profile differences. The table retains the original two-control average for reproducibility. Compare the [serial follow-up](site-calm.md) before drawing conclusions about strategy order.

The first four result columns after the control gap show changes in whole-browser CPU relative to the average of two controls. JS RAM is the change in time-weighted whole-browser footprint. Negative favors the experiment. The last two columns show the share of differing pixels in a scrolled crop compared with the browser reference and between controls. These are medians of paired observations. A matching crop does not prove equivalent behavior, including keyboard access, playback, interaction, other viewport sizes or earlier frames.

| Site | CPU control gap | Chrome | JS | CSS | Both | JS RAM | JS vs Chrome pixels | Control pixels |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| github | 4.7% | **-51.6%** | **-48.1%** | -0.1% | **-45.7%** | -10.8% | 0% | 0.03% |
| apple | 5.7% | **-35.5%** | **-36.0%** | +3.9% | **-27.2%** | +14.4% | 0% | 0% |
| steam | 1.6% | -3.9% | -0.3% | +0.6% | -1.4% | +0.6% | 0.09% | 0.17% |
| mozilla | 2.4% | -7.8% | -8.0% | +5.7% | -3.1% | +1.0% | 0% | 0% |
| notion | 7.2% | -8.6% | +15.2% | -2.3% | -4.7% | +3.3% | 1.51% | 1.4% |
| cloudflare | 1.9% | **-29.8%** | **-15.7%** | **-14.5%** | **-26.3%** | +1.2% | 0% | 0.18% |
| stripe | 10.1% | **-33.8%** | **-26.4%** | -0.1% | **-26.2%** | -2.1% | 2.29% | 2.65% |

Bold CPU values passed the [same threshold](bench.md#extension-implementation-probes) as before. It requires a median reduction of at least 10% against each control, a reduction greater than the control gap and wins against both controls by at least 10% in two of three rounds. The data screen promising cases. Three repeats on selected pages cannot establish broad savings.

- **GitHub and Apple** passed with JS in all three rounds. The scrolled crops matched Chrome's reference, but GitHub still had six in-view animations at the earlier check and Apple had three. Chrome's reference had zero on both. Apple also used 14.4% more mean memory under JS, compared with a 2.0% gap between controls. The Chrome reference rose 15.7% in the same experiment.
- **Stripe** passed with JS in all three rounds. Its scrolled crop differed from Chrome’s by 2.28–2.31% each round. Motion in the controls makes their 2.65% difference a poor reason to dismiss that repeatable discrepancy.
- **Cloudflare** benefited from the combined approach. CSS alone saved CPU but left the playing video in view. JS and the combination both matched Chrome's no-playing-video observation.
- **Notion** used 15.2% more CPU with JS. Adding CSS reduced that penalty but did not clear the threshold. **Steam, Mozilla and Notion** also failed the CPU screen under Chrome's own emulation in this run. These results weaken the earlier seven-site finding. The two runs differed in browser automation, installed extensions, warm caches and site content. The CPU differences cannot all be attributed to implementation quality.

## Why the rollback and compatibility checks matter

The [loopback tests](../tests/calm-lab.cjs) verify isolated host/path registration, first-script timing, native listener behavior, keyboard activation on the ordinary fixture, responsive changes and behavior after unregistration. A full reload after disabling restored the original result. A same-document history change retained the modified state even after leaving an allowed path. Unregistering scripts affects future documents. A page may already have acted on a saved query object or skipped initializing an animated component.

The failure fixture renders one of two versions of a Continue button based on a JavaScript preference check. CSS displays only the version appropriate to its own check. With JS alone or CSS alone, those checks disagree and **neither button is visible**. The combination works on the inline stylesheet fixture, then fails again with the identical rule in an unreadable cross-origin stylesheet. Native reduced motion works in both cases. Unregistering and reloading restores the button. This is a reproduced compatibility counterexample on a test page, not a report that one of the seven public sites lost a button.

A higher CPU score cannot compensate for a missing control. The prototypes remain under `bench/lab/` for reproducibility and are deliberately absent from the distributable extension.

## One genuinely reversible alternative

Mozilla's English homepage had an existing Pause animation button. In a [separate test](../bench/runs/calm-button-0.9.0.json), we alternated the site's pause and resume controls on the same already-loaded page. No media feature was overridden. The test used uBlock Origin Lite and Maximum Memory Saver, with no Feather extension. Five paired two-second windows showed the following.

| Measurement | Running | Paused |
|---|---:|---:|
| Median whole-browser CPU time | 131.66 ms | 64.46 ms |
| Running animations | 12 | 0 |
| Document height | 7,467 px | 7,467 px |
| Median time-weighted footprint | 318.80 MiB | 391.26 MiB |

The median paired CPU reduction was **53.56%**. CPU fell in all five pairs, equivalent to roughly 33 ms less CPU per second here. This is idle time on one page, not a 54% improvement in a full browsing task. The second memory reading was higher in all five pairs regardless of which state came second. The median paired change was +22.73%, with a strong order effect. There is no credible memory benefit. Resuming restored all 12 animations, the original control label, the original text length and document height without a reload.

**Recommendation.** Prefer the site's own pause control when it exists. A site-specific shortcut would have to offer something beyond that existing button. It should require an explicit user action, identify the exact page and expected control, respect a pause the user already chose, and do nothing when the expected UI changes. Never automatically click a generic button by matching its label across arbitrary sites. GitHub exposed multiple pause controls for different components in our exploratory check. A single label is insufficient to infer the user's intent.

For the other cases I would keep the probes out of the product. If a future experiment is restricted to a verified page, its decision criteria should include full-session CPU against both controls, interaction and accessibility checks, reliable restoration, and no missing content. Browser-level reduced motion remains the more coherent option for people who want that preference everywhere.
