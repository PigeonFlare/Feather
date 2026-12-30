# Feather privacy and permissions

Feather runs locally in Chrome. It has no account, analytics, remote configuration or data collection service. It does not sell, transmit or share your site choices, page content or performance recordings.

## What happens on your device

- Opening the toolbar lets Feather identify the current site and offer controls. You decide which sites to enable. The extension checks page elements and media on authorized pages to apply those choices.
- Feather stores site addresses, selected or excluded paths and option settings in local extension storage. Paths may contain private information. Feather does not build a browsing history.
- The optional performance analyzer reads only a file you select. It processes that file locally and keeps no copy. Chrome traces can contain sensitive information. Keep them private.
- The optional filter uses temporary Chrome rules to block two ad loader scripts in the chosen tab and domain. It keeps no request log. Normal site requests remain subject to the site's privacy policy.

## Why Chrome asks for access

| Permission | Purpose |
|---|---|
| Active tab | Read the current site when you open the toolbar. |
| Scripting | Apply and undo the options you choose and register scripts on permitted sites. |
| Storage | Remember local settings. |
| Optional website access | Run on a chosen host. A section restriction limits where Feather acts, while Chrome grants access at host level. Global Auto separately asks for all HTTPS sites. |
| Optional network rules and access to two ad hosts | Block the two supported scripts only when requested. This feature requires Chrome 145 or newer. |

## Removing access and data

Turn off a site in the toolbar or Settings. Turn off global Auto separately to release broad access. Use **Clear filters and release extra access** to remove the filter rules and optional access that is no longer needed. Remove Feather at `chrome://extensions` to delete its local extension storage. Reload open pages after removing it. A performance file you selected remains on your device.

For questions, [open an issue](https://github.com/PigeonFlare/Feather/issues/new). Issues are public. Do not include private URLs, browsing data or trace files.
