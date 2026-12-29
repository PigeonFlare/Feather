# Check a Chrome setup

Use these checks if even a blank or ordinary page feels slow. They need no extension, companion app or changes to Chrome flags.

1. Open `chrome://version`. On an Apple silicon Mac, look for **arm64** in the Chrome version line. On other platforms compare the architecture with the machine you actually use.
2. Open `chrome://gpu`. Check **Graphics Feature Status** for compositing, rasterization and video decoding. An enabled feature does not tell you whether a particular codec or site uses it. If something is unexpected, check **Problems Detected** and the browser's system settings before drawing conclusions.
3. Compare the same task on the same power source and screen, with other tabs held constant. Repeat the original setup first to see how much variation is normal. Include time to first usable content, dropped frames or stalls, and memory after the task as well as during it.

Keep these pages local. Version and GPU diagnostics may contain local paths, device details and command-line arguments. Feather does not collect them or change your browser settings.
