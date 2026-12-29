# Standalone Chrome extension

## Authorization and settings

Chrome grants access to a scheme and host across ports, only after a user action. Feather registers top-frame scripts for the exact host or a chosen top-level section. Section names are restricted to simple letters, underscores and hyphens. Matching is case sensitive. The exact path, query variants and descendants are matched separately. The same scheme applies to exclusions. Single-page navigation can disarm changes. Reload at the desired path for a fresh decision.

The event worker handles installation, permission removal and commands from Feather's popup or Settings. A Web Lock serializes edits. A view can close after sending an edit. The worker writes local intent first, then updates Chrome registrations and clears affected rules. A failed registration update retries once. If Chrome continues rejecting changes, the saved state remains authoritative and opening another view retries repair. A stale document-start registration could still run until Chrome accepts the update. Revoke access or disable Feather if a site must remain untouched during an error.

Old image settings without fresh consent are reset. Text-rendering choices are retired. The one-time migration preserves a prior global pause, removes obsolete preferences, drops empty sites and requests release of unused access. Permission removal events retire affected site settings even if a grant has already returned. There are no navigation listeners in the worker. Opening an extension view repairs missing registrations.

## Document-end features

Only enabled modules are registered. A gate checks document type, editing, application roles and likely candidates. The page controller checks persisted options, exceptions and sensitive activity. Editing, playback or fullscreen activity puts the document on hold. The page and site controls can also stop changes. There is no automatic tab discard, text containment, source rewriting, network proxy or forced collection.

### Galleries

Image hints require an explicit choice. Among the first 512 images, at most 128 empty, sized slots qualify. The minimum is four distant candidates with declared and measured dimensions of at least 160 × 90 pixels. Each must start at least two viewport heights or 1,200 pixels below the viewport, whichever is farther. Feather avoids linked images, inline handlers, explicit priorities, picture elements, frames and interactive containers. It verifies immediate geometry after changes. An empty main element or a lone heading can wait up to 2.5 seconds for a first insertion.

The release timer removes owned hints after two seconds even without scrolling. Chrome scheduling and network time can extend the actual wait. A page can attach loading listeners invisible to the extension, so the option remains off by default. Changing a hint, sensitive activity, printing, visibility changes, resizing or navigation can release the group sooner. Chrome controls actual requests and decoding.

### Video

Only same-origin HTTP(S) videos explicitly requesting automatic preload, far below the viewport, can qualify. Avoid autoplay, loop, sources without an explicit URL, played or active media, known encrypted playback and inline readiness handlers. The script reduces the preload hint to metadata. It restores the original attribute on approach, focus, seeking, playback, a source change, a geometry conflict or pause. A 2.5-second check releases videos still below the highest ready state. Never call load or play, never cancel a request, and honor a page's subsequent attribute edits. A site may still depend on buffering beyond that state.

### Motion

The motion module considers up to 512 active animations. It pauses eligible infinite CSS paint loops on empty, noninteractive aria-hidden decorations. It excludes transforms and controls and resumes near the viewport. Timing and animation events may change.

## Optional prerender limit

Only an explicit per-site selection registers `immediate.js` at document start. Chrome uses the same include and exclude patterns. A site with only that option has no document-end registration. At parser time there is no asynchronous storage check. The registration is the authorization. A failed settings write leaves registrations unchanged.

The observer inspects only plain inline `script[type=speculationrules]` elements directly under the head with no extra attributes and at most 32,768 code units. It removes a whole element only for a single prerender array of immediate URL lists (including omitted list eagerness). It ignores mixed sets, prefetch, document rules, pointer triggers, HTTP headers and body scripts. It stops at the first body observation or DOMContentLoaded. No URLs are persisted. This option changes the DOM, may miss requests or cost navigation time and cannot restore the original speculation on a live page. Disable and reload. Other protections and page pause concern the document-end features.

## Optional filter

The popup requests `declarativeNetRequestWithHostAccess` and two explicit HTTPS host grants on demand. [Chrome session rules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) combine a tab ID, top-level domain, initiator domain, third-party constraint, script type, GET method and case-sensitive anchored URL. Query parameters are allowed. Both domain fields include subdomains and do not select a scheme or port. The topDomains capability is required. The rule match does not require the document controller. The next toolbar or Settings repair or new activation prunes rules for closed tabs. The extension never listens for requests. Blocking can affect page behavior. Stop and reload to restore. A page activity hold applies to DOM changes only.
