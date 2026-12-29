# Standalone Chrome extension

## Authorization and settings

Chrome grants access to a scheme and host across ports, only after a user action. Feather registers top-frame scripts for the exact host or a chosen top-level section. Section names are restricted to simple letters, underscores and hyphens. Matching is case sensitive. The exact path, query variants and descendants are matched separately. The same scheme applies to exclusions. Single-page navigation can disarm changes. Reload at the desired path for a fresh decision.

The event worker handles installation, permission removal and commands from Feather's popup or Settings. A Web Lock serializes edits. A view can close after sending an edit. The worker writes local intent first, then updates Chrome registrations and clears affected rules. A failed registration update retries once. If Chrome continues rejecting changes, the saved state remains authoritative and opening another view retries repair. A stale document-start registration could still run until Chrome accepts the update. Revoke access or disable Feather if a site must remain untouched during an error.

Old image settings without fresh consent are reset. Text-rendering choices are retired. The one-time migration preserves a prior global pause, removes obsolete preferences, drops empty sites and requests release of unused access. Permission removal events retire affected site settings even if a grant has already returned. There are no navigation listeners in the worker. Opening an extension view repairs missing registrations.

### Optional HTTPS scope

The Settings switch requests the existing optional HTTPS host pattern on a user gesture. Feather registers one top-frame Auto script group. Chrome excludes all manually configured HTTPS hosts, even when their rules include only a single section. Turning a site off saves the scheme and host as an exception while the broad option is active. A page with an exclusion gets no global injection. The stored configuration also overrides stale registrations. Removing broad access retires the global setting. A failed permission release is retried when a Feather view next opens.

## Automatic selection

Auto checks the top-level document at document end, or when explicitly enabled. The gate skips editable documents, application roles, open dialogs and busy pages. It checks plausible markup before inspecting animation timelines. Empty icon lists without enough running loops exit before a settings read or controller setup. No usage history, learning model, polling loop or per-navigation worker is involved.

- For motion, require at least 32 eligible distant elements. In addition to the guarded paint loops, Auto accepts dense, clipped, aria-hidden SVG groups of empty circles with opacity and small translations of up to two pixels per axis. It rejects referenced shapes, non-circle children and interactive contexts. An observer restores the group on approach. An already playing silent, looping, inline autoplay background marked aria-hidden with no controls may coexist with animation-only intervention. Its playback is untouched.
- For videos, require at least three eligible players and do not start limiting when the browser advertises data saving. The ordinary source, geometry and readiness checks still apply. A settings refresh accounts for players and animations already managed by Feather.
- Gallery waits, speculation rules and network filters involve tradeoffs that cannot be estimated reliably from these checks. They require separate choices.

## Document-end features

Only enabled modules are registered. A gate checks document type, editing, application roles and likely candidates. The page controller checks persisted options, exceptions and sensitive activity. Editing, fullscreen use, picture-in-picture or unrelated playback puts the document on hold. A managed video has narrower playback handling, described below. The page and site controls can also stop changes. There is no automatic tab discard, text containment, source rewriting, network proxy or forced collection.

### Galleries

Image hints require an explicit choice. Among the first 512 images, at most 128 empty, sized slots qualify. The minimum is four distant candidates with declared and measured dimensions of at least 160 × 90 pixels. Each must start at least two viewport heights or 1,200 pixels below the viewport, whichever is farther. Feather avoids linked images, inline handlers, explicit priorities, picture elements, frames and interactive containers. It skips loading indicators, busy regions and pages with vertical scrolling locked on the root or body. It verifies immediate geometry after changes. An empty main element or a lone heading can wait up to 2.5 seconds for a first insertion.

The release timer removes owned hints after two seconds even without scrolling. Chrome scheduling and network time can extend the actual wait. A page can attach loading listeners invisible to the extension, so the option remains off by default. Changing a hint, sensitive activity, printing, visibility changes, resizing or navigation can release the group sooner. Chrome controls actual requests and decoding.

### Video

On video-only sites a separate gate exits before reading settings on pages without automatic-preload players. A single direct URL or one fixed nested source must resolve to same-origin HTTP(S). The limit requires explicit automatic preload, a static position and a player at least two screen heights or 1,800 pixels below the viewport, whichever is farther. Skip multiple source choices, media queries on sources, explicit lazy loading, nested scrolling containers, busy ancestors, autoplay, loops, played or active media, known encrypted playback and inline readiness handlers.

The preloading feature adjusts only the preload attribute. The first check gives control back if the browser has not reached the highest readiness state after about 180 ms. A slow response can make another round trip at playback expensive. This check reduces that risk without predicting network conditions. It cannot guarantee instant playback. A hint is also released on approach, focus, seeking, source edits, a layout conflict or explicit pause. A site writing the same preload or image loading value takes ownership, even if a pause follows in the same task.

Switching tabs does not release all distant video hints. A tab opened in the background gets another eligibility check when first visible. Playback of a player checked in this session restores that player, stops image and motion changes and lets the proximity observer handle the others. Unrelated playback releases the whole group. Fullscreen, editing, a window resize, navigation and explicit pause can still release all video hints. Feather never writes a video URL or calls load or play.

### Motion

A newly started animation can still be pending when Chrome reports its position. For an offscreen candidate without a start time, Feather requests one fresh intersection after the animation is ready. Cancellation, removal and stopping the feature invalidate that retry.

The motion module considers up to 512 active animations. It pauses eligible infinite CSS paint loops on empty, noninteractive aria-hidden decorations. It excludes transforms and controls and resumes near the viewport. Timing and animation events may change.

## Optional prerender limit

Only an explicit per-site selection registers `immediate.js` at document start. Chrome uses the same include and exclude patterns. A site with only that option has no document-end registration. At parser time there is no asynchronous storage check. The registration is the authorization. A failed settings write leaves registrations unchanged.

The observer inspects only plain inline `script[type=speculationrules]` elements directly under the head with no extra attributes and at most 32,768 code units. It removes a whole element only for a single prerender array of immediate URL lists (including omitted list eagerness). It ignores mixed sets, prefetch, document rules, pointer triggers, HTTP headers and body scripts. It stops at the first body observation or DOMContentLoaded. No URLs are persisted. This option changes the DOM, may miss requests or cost navigation time and cannot restore the original speculation on a live page. Disable and reload. Other protections and page pause concern the document-end features.

## Optional filter

The popup requests `declarativeNetRequestWithHostAccess` and two explicit HTTPS host grants on demand. [Chrome session rules](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest) combine a tab ID, top-level domain, initiator domain, third-party constraint, script type, GET method and case-sensitive anchored URL. Query parameters are allowed. Both domain fields include subdomains and do not select a scheme or port. The topDomains capability is required. The rule match does not require the document controller. The next toolbar or Settings repair or new activation prunes rules for closed tabs. The extension never listens for requests. Blocking can affect page behavior. Stop and reload to restore. A page activity hold applies to DOM changes only.

## Calm for the Cloudflare homepage

Opening the popup on the exact HTTPS homepage lets Feather inspect the current top frame using activeTab. The isolated scan checks a single muted, looping decorative player, the expected poster and layout markers, playback state, controls and fullscreen status. It saves no URLs. Only a separate user click sets the rate from one to zero. A second click restores it. The script never calls play or pause. It won't overwrite a later nonzero playback rate or restart a player that the site paused.

This action has no persistent registration. It releases on navigation, page hiding via pagehide, changes to site configuration, player controls, seeking, volume changes, fullscreen and picture-in-picture. An update or uninstall can invalidate the extension context. Refreshing the tab clears any remaining document-scoped change. The [experiment](site-calm.md) describes its limits.
