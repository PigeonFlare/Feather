# Feather companion

The Mac app can sample official Google Chrome across profiles for 15 seconds without the extension. It calculates average CPU for processes present in consecutive samples and average summed physical footprint. Process churn can undercount CPU. One saturated core is 100%. Keep the comparison workload, visible tabs and power source the same. The previous measurement is kept only in the dashboard while open.

The optional link applies a policy to pages the user has already approved. The host watches its directory for mode changes and subscribes to system power, memory pressure and thermal events. It sends only the effective mode. Automatic selects Boost on warning or critical pressure, Low Power Mode or serious thermal load, and Balanced otherwise. Boost reacts at the first reading-width change. Balanced waits for three. Pause stops Feather changes. A mode switch does not throw away active media hints except when pausing, which restores the page and can start deferred requests. The controller cannot rewrite Chrome's engine, force recovery of live memory or enable new sites.

The extension works independently of this link. The optional companion also reports a local snapshot of system resources. The native messaging host never receives tab addresses or page contents, changes Chrome flags, modifies browser preferences, installs a background service or alters OS settings.

## Investigate an expensive extension

Open Chrome DevTools on a page you are comfortable profiling. In Performance, record a short repeatable interaction with JavaScript sampling enabled. Stop recording and save the trace as uncompressed JSON. If the export is compressed, decompress it locally first. A CPU profile with nodes and samples also works. Recordings may include addresses, page content and other sensitive data. Keep the file local.

In Feather choose **Analyze profile…**. The app reads a regular file of at most 32 MiB and lists the top four extension IDs by direct sample count. It accepts standalone CPU profiles and ProfileChunk events grouped by process and profile ID. It does not upload, persist or display the recording. Match an ID in Chrome’s extensions page with Developer mode on. Compare the same task again with just that optional extension off. Restore it afterward. Leave required, security and managed tools alone.

The denominator includes all supplied samples, including idle samples when present. An extension can perform work in other processes, call browser APIs, inject code without its ID or have its work attributed elsewhere. The report is a diagnostic clue. A large share alone does not demonstrate a slowdown, and an empty result cannot rule one out.

**Measure for 15s** works without a recording. Suggestions prioritize thermal or power constraints, a Chrome footprint above one quarter of installed memory, then average CPU above 80% of one core. These are prompts to investigate. Neither high memory usage nor high CPU on its own proves inefficiency.

## Set up on a Mac

The universal app targets macOS 12 or later on Intel and Apple silicon. This preview has an ad hoc signature. There is no Developer ID signature or Apple notarization. macOS may block downloaded copies. If that happens, use the extension alone or build from source you have reviewed.

1. Open **Feather.app** and click **Setup → Install Feather**. Keep the app for updates and removal.
2. Click **Copy address**, paste `chrome://extensions` in Google Chrome, press Return, enable **Developer mode** and choose **Load unpacked**.
3. Click **Show folder** in the app’s setup screen. Drag the selected `extension` folder from Finder into the Chrome chooser and select that folder. Check that the Feather card appears.

4. Open Feather’s Chrome settings and enable **Link the Feather Mac app** to receive live modes. Approve sites individually from the extension popup. Leave the link off for lowest memory overhead. Profile selection persists locally next to the helper. If the helper is missing or disconnects, the extension returns to its independent behavior. Use the extension’s own global pause to keep changes off regardless of link state.

The files live under `~/Library/Application Support/app.feather.companion/`. Chrome reads the registration at `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/app.feather.companion.json`. Both locations belong to the current account. No administrator access is required.

**Repair or update.** Open the desired version of Feather, choose **Setup → Repair**, then reload the Feather card in Chrome. Repair replaces the installed folder. Keep personal files and source edits elsewhere. If Chrome lists an older copy of Feather from a different path, remove that card first. Removing the extension clears its settings.

**Uninstall.** Remove Feather from each Chrome profile using it, then choose **Setup → Remove** in Feather and confirm. You can now delete the setup app. The installer refuses to replace an unmarked folder or a registration it cannot recognize.

## Windows and Linux preview

These source-only paths require Python 3.10 or later and standard desktop Google Chrome. We tested simulated OS readings and temporary installs on macOS. Actual Windows and Linux Chrome launches still need verification. A managed browser or an isolated Linux package may disallow local hosts or unpacked extensions.

From the extracted source directory, use the command for your system as your regular user.

| Platform | Install or repair | Remove files after removing the Chrome card |
| --- | --- | --- |
| Windows | `py -3 native/setup.py install` | `py -3 native/setup.py remove` |
| Linux | `python3 native/setup.py install` | `python3 native/setup.py remove` |

Use a permanent Python installation. The Windows launcher requires an ASCII interpreter path. Load the printed extension folder with **Load unpacked** in `chrome://extensions`. Reload the card after a repair.

- Windows uses `%LOCALAPPDATA%\app.feather.companion` and the default value of `HKCU\Software\Google\Chrome\NativeMessagingHosts\app.feather.companion`.
- Linux uses `~/.local/share/app.feather.companion` and the file `google-chrome/NativeMessagingHosts/app.feather.companion.json` under the XDG configuration directory, normally `~/.config`.

## What the numbers mean

For one-shot measurements Chrome starts a separate process for each [native message](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). The host accepts a single request up to 1,024 bytes from `chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/`. The request is `{"version":1,"type":"snapshot"}`. Each UTF-8 JSON frame starts with a four-byte native-endian length. The process writes one reply and exits. For the optional live link on macOS a separate port sends `{"version":1,"type":"watch"}`. The process sends the initial policy and changes, then exits when the link closes or the install directory is replaced. Disable and re-enable the link after repair if needed. Closing the GUI does not disconnect a linked browser.

| Reading | Interpretation |
| --- | --- |
| System memory | Physical memory reported by the OS, in MiB. This includes memory in use. |
| Mac pressure | The optional kernel statistic `kern.memorystatus_vm_pressure_level`. Unavailable or unrecognized values produce `unknown`. |
| Windows and Linux pressure | A rough estimate from [Windows available physical memory](https://learn.microsoft.com/en-us/windows/win32/api/sysinfoapi/ns-sysinfoapi-memorystatusex) or [Linux MemAvailable](https://docs.kernel.org/filesystems/proc.html). Below 5% available is critical, 5% to under 10% is warning, and 10% or more is normal. This does not detect all causes of memory pressure. |
| Low power | macOS Low Power Mode or [Windows battery saver](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-system_power_status). Unknown on Linux. |
| Chrome RSS | On macOS the host checks executable paths for the current account and sums readable Google Chrome and helper resident sizes across profiles. Shared pages may be counted more than once. Processes may disappear or be inaccessible. This cannot measure savings or isolate a tab. Missing results, Windows and Linux return `null`. |

The fixed extension ID permits a stable registration while developing. It is public and does not prove who distributed the unpacked files. Load only a trusted copy. The companion exposes no commands to launch apps, read arbitrary files, make network requests or change system state.

## Build and verify

Use a Mac with a current Xcode installation, Python 3 for testing and a completed `extension/` source tree. Run these commands at the project root.

```sh
bash native/build-macos.sh build
python3 tests/native_macos.py 'build/Feather.app'
python3 -B tests/native_portable.py
ditto -c -k --keepParent 'build/Feather.app' build/Feather-macOS.zip
```

The build derives the Chrome ID from the public manifest key and checks it before bundling. The Mac tests verify both architecture slices and code signing, exercise the packaged host and run a test build of the installer core inside a temporary directory. The portable tests use fixtures and a mocked registry. The aggregate suite also exercises the native bridge, profile change events and application of live modes in disposable Chrome for Testing profiles. Before distribution, verify the unpacked extension in a disposable browser profile on each supported system and sign and notarize the Mac release.
