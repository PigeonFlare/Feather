# Active document engine

Feather gives Chrome two independent hints on a page the user has enabled. The default at the engine boundary is no changes. The extension controls when a page is eligible and which options to pass.

## How a document qualifies

For images, motion and rendering, Chrome matches persistent registrations for enabled scheme/host pairs at document end. A section-only enrollment directly registers the chosen path, its query variants and subpages in Chrome for every selected module. It blocks overlapping ad filters. Section exclusions become Chrome exclude patterns for the exact path, query variants and descendants. An excluded path should create no Feather script context. Page-side configuration also checks exclusions to handle already open documents. Changes to a URL within one running app can behave differently from a new document.

`gate.js` declines unsupported documents, application, grid and treegrid roles, editors and open dialogs. Other pages must have signs of a gallery, possible decoration or article/section with multiple sibling paragraphs. A quiet or unsupported page on an enabled host still incurs the isolated-world cost. An early exit means no Feather observers, storage read or DOM changes. A late-initializing app may miss an optimization. The popup and Settings reconcile Chrome registrations with stored choices under an origin-scoped Web Lock. Reinstalling an unpacked extension can clear registrations. Opening a view repairs them without a permanent service worker.

Motion-only registrations omit the engine and policy files. The current tab can load those files when the user enables another feature. Reload other existing tabs to pick up additional modules. The animation path checks each effect independently even when names match. It separates reads of animation and CSS state from pause and resume calls.

Image-only sites use `image-gate.js`. A page without empty sized slots or a possible late gallery can exit without checking for text or decorations. Only image hints are preselected on first enable. The legacy `render` bit alone cannot trigger rendering. A view migrates old sites without losing exceptions, and the content script checks for renewed opt-in even before a view opens.

## Optional prerender limit

Only an explicit per-site selection registers `immediate.js` at document start. Chrome uses the same include and exclude patterns. A site with only that option has no document-end registration. At parser time there is no asynchronous storage check. The registration is the authorization. Settings changes are serialized and a failed save attempts to restore previous registrations.

The observer inspects only plain inline `script[type=speculationrules]` elements directly under the head with no extra attributes and at most 32,768 code units. It removes a whole element only for a single prerender array of immediate URL lists (including omitted list eagerness). It ignores mixed sets, prefetch, document rules, pointer triggers, HTTP headers and body scripts. It stops at the first body observation or DOMContentLoaded. No URLs are persisted. This option changes the DOM, may miss requests or cost navigation time and cannot restore the original speculation on a live page. Disable and reload. Other protections and page pause concern the document-end features.

## Default activation policy

`page.js` uses this host’s options from the local configuration before calling `policy.js`. The two main switches enable *eligibility*. The policy keeps the more expensive engine idle on ordinary text pages. A single ResizeObserver watches the main column (falling back to the body) and the first article or section. In Balanced mode, after three visible width changes of at least two CSS pixels within 350 ms, it disconnects and asks the engine to evaluate rendering. Boost reacts after one such change instead. This focuses on a column changing width inside a fixed window. Resizing the whole window disarms the policy. No scroll handler or timer is needed for the width check. The observer stops after 64 callbacks even on noisy pages.

Media gets first consideration at document readiness or at user activation. A precheck looks for pending slots among the first 512 images. If the subsequent engine scan adds loading hints, it keeps those hints for the page instead of switching to layout optimization and restarting the downloads. Otherwise the layout observer may arm. Status `observing` means the page has not been restyled. The local Settings experiment exercises the raw rendering engine on purpose. See [paired measurements](../PERFORMANCE.md) for the adaptive policy.

When media is enabled and an ordinary main element is empty or contains only a heading, a one-shot observer waits at most 2.5 seconds for a gallery to mount. It checks only the first batch for explicitly sized slots without source or loading hints and then disconnects. It never follows an infinite list. Chrome can still begin downloads before the hints apply.

The third, experimental switch in `motion.js` is independent. It scans at most 512 currently active animations for infinite CSS paint loops on empty, noninteractive aria-hidden elements, excluding transforms and controls. IntersectionObserver pauses qualifying distant animations and restores phase as they approach within 800 CSS pixels. Page timing can still change. Do not enable on timing-sensitive or stateful pages. Reload after abrupt extension removal.

## What to expect

Rendering is experimental. The engine declines to render on detected CSS counter declarations or functions, unreadable sheets, imports or a scan beyond 1,500 rules or 12 levels of nesting. The guard runs only at activation. Later style changes and complex generated content can still defeat it. Skipped blocks may have an empty `innerText` even when their nodes remain in the DOM. Feather does not intercept getters or change site scripts to hide this effect.

Rendering is most useful on a long text page that repeatedly changes its layout while the reader stays near the top. Chrome can skip work in distant article bodies by using `content-visibility: auto`. Scrolling through a static article may take more CPU because Feather checks the page up front and Chrome has to render skipped sections as they approach. JavaScript, timers, media and the DOM remain in place. This feature does not promise to release heap memory.

Lazy loading asks Chrome to defer distant, explicitly sized media using `loading="lazy"`. It can help if a page reserves slots and then assigns image sources. Requests started by the parser, preload scanner or site scripts can already be in flight. Media hints never cancel or intercept requests. Native thresholds vary. Removing the hint can start a request, and native deferral can change the timing of load events. The option is independent so you can leave it off on sites that depend on those events.

## Document-end eligibility and limits

- Only the top frame of a standards-mode HTML document is considered. The host extension checks site access. Editors, application roles, open dialogs and design mode cause a document-wide pass-through.
- Scanning happens once, at DOMContentLoaded or at activation if later. There is no polling, scroll listener or continuous discovery of new stories. At most 12,000 body elements are walked and 512 candidate boxes examined. Text blocks must begin at least one viewport height or 800 CSS pixels below the viewport, whichever is farther. Images retain the larger margin of two viewport heights or 1,200 pixels. Already visible or previously scrolled-past elements are untouched.
- Up to 160 normal-flow `article`, `section` or `role="article"` blocks qualify. They must measure at least 220 × 180 CSS pixels with 3–240 simple text, link or sized image descendants. Each block passes structural checks before Feather reads descendant styles. The engine validates computed styles even for scoped CSS, checks sensitive attributes on both document roots, and caches only individually checked ancestors during that scan. A block with images needs eight descendants and at least two paragraphs per image. Blocks with controls, editors, embedded players, nested sections, sticky positioning, active focus, fragment targets or competing containment are skipped. Ordinary links can remain. Feather uses the measured content height as a fallback intrinsic block size and lets Chrome remember its own measurements thereafter.
- Up to 128 resources with both declared and measured dimensions of at least 160 × 90 CSS pixels qualify. Existing loading or fetch priority choices, inline load handlers, picture elements, image maps, linked images and completed images with sources are skipped. Frame loading is left to Chrome.
- One layout comparison follows the writes. A change exceeding one CSS pixel in a managed rectangle or document height, a document width change or an ineffective rendering hint rolls back the batch. This only verifies the immediate geometry. Fonts, CSS changes or scripts can still alter layout later.

## Recovery and privacy

The engine keeps originals in the isolated world until release. If the site edits a managed style, undo removes only values that still match Feather's own declarations. Edited loading attributes take precedence. A site writing exactly the same value can be indistinguishable from an unchanged attribute.

A mutation observer watches managed subtrees, selected media attributes and the direct children and selected attributes of ancestors. Edited or removed blocks retire. A batch above 128 mutation records, more than 512 records during a session or more than 32 simultaneous retirements ends the session. Focus and beforematch release affected blocks. Printing, resizing, page exit and supported same-document navigation events restore the page. The controller must explicitly start a fresh session after a rollback. Abrupt extension removal or a crash can interrupt cleanup. Reloading reconstructs the original page.

The document-end engine sends no requests and stores no page data on disk. Its checks use layout, element types, style and selected attributes. It does not collect text, read field values, patch site APIs, remove DOM content, or intercept scripts. CSS selectors can still react to attribute edits, and pages can observe changes. Use the site switch to opt out if a page behaves differently.

## Integration and checks

Load `extension/engine.js` in an isolated world. Repeated injection reuses the same instance. The three synchronous methods return a snapshot.

```js
FeatherEngine.start({ render: true, lazy: false })
FeatherEngine.status()
FeatherEngine.stop()
```

The result contains `active`, `rendered`, `lazy` and `reason`. A waiting or running session can have zero matches. Counts describe current applied hints. They are not measurements of hidden elements, requests avoided, bytes freed or CPU saved. Reasons are `waiting`, `active`, `off`, `unsupported`, `interactive`, `layout`, `dynamic` and `error`.

With the same Playwright Core package and Chromium bundle as the benchmark, run `node --test tests/engine.cjs` from the project root. The test uses a temporary Chromium profile and intercepted fixture requests. It exercises the script directly. The benchmark also exercises a separate JavaScript world. Neither replaces a real extension release test.

## Page safety

A top-frame listener on approved documents backs out of rendering hints, lazy hints and held animations on focus in an input, select, textarea, editable element, textbox or combobox. The same protection applies to media play, picture-in-picture entry and fullscreen changes. Resume checks for active editing, playing media, picture-in-picture and fullscreen before starting up again. The guard uses event listeners and an explicit check on activation. It cannot see every activity inside other frames or closed shadow trees.

A manual or automatic pause belongs to that document in the isolated world. Changing the global mode will not clear it. Reloading creates a new document. Removing a site or pausing globally still disables work. Rollback can start an image request when the lazy hint is removed. It cannot undo network activity, animation events or work that already ran. The site and global controls remain available.

The independent Boost switch is local to the Chrome profile, off by default. It needs no extra permission.

## Optional filter

The popup requests `declarativeNetRequestWithHostAccess` and two explicit HTTPS host grants on demand. [Chrome session rules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) combine a tab ID, top-level domain, initiator domain, third-party constraint, script type, GET method and case-sensitive anchored URL. Query parameters are allowed. Both domain fields include subdomains and do not select a scheme or port. The topDomains capability is required. The rule match does not require the document controller. The next toolbar or Settings repair or new activation prunes rules for closed tabs. No background event listener is required. The extension never listens for requests. Blocking can affect page behavior. Stop and reload to restore. A page activity hold applies to DOM changes only.
