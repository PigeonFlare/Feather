# Feather companion

The extension works without the companion. The optional companion reports a local snapshot of system resources. It never receives tab addresses or page contents, changes Chrome flags, modifies browser preferences, installs a background service or alters OS settings.

## Set up on a Mac

The universal app targets macOS 12 or later on Intel and Apple silicon. This preview has an ad hoc signature. There is no Developer ID signature or Apple notarization. macOS may block downloaded copies. If that happens, use the extension alone or build from source you have reviewed.

1. Open **Feather Setup.app** and click **Install Feather**. Keep the app for updates and removal.
2. Click **Copy address**, paste `chrome://extensions` in Google Chrome, press Return, enable **Developer mode** and choose **Load unpacked**.
3. Click **Show folder** in Feather Setup. Drag the selected `extension` folder from Finder into the Chrome chooser and select that folder. Check that the Feather card appears.

The files live under `~/Library/Application Support/app.feather.companion/`. Chrome reads the registration at `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/app.feather.companion.json`. Both locations belong to the current account. No administrator access is required.

**Repair or update.** Open the desired version of Feather Setup, choose **Repair**, then reload the Feather card in Chrome. Repair replaces the installed folder. Keep personal files and source edits elsewhere. If Chrome lists an older copy of Feather from a different path, remove that card first. Removing the extension clears its settings.

**Uninstall.** Remove Feather from each Chrome profile using it, then choose **Remove** in Feather Setup and confirm. You can now delete the setup app. The installer refuses to replace an unmarked folder or a registration it cannot recognize.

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

Chrome starts a separate process for each [native message](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). The host accepts a single request up to 1,024 bytes from `chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/`. The request is `{"version":1,"type":"snapshot"}`. Each UTF-8 JSON frame starts with a four-byte native-endian length. The process writes one reply and exits.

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
python3 tests/native_macos.py 'build/Feather Setup.app'
python3 -B tests/native_portable.py
ditto -c -k --keepParent 'build/Feather Setup.app' build/Feather-macOS.zip
```

The build derives the Chrome ID from the public manifest key and checks it before bundling. The Mac tests verify both architecture slices and code signing, exercise the packaged host and run a test build of the installer core inside a temporary directory. The portable tests use fixtures and a mocked registry. These tests do not load the extension into a real Chrome profile. Before distribution, verify the unpacked extension in a disposable browser profile on each supported system and sign and notarize the Mac release.
