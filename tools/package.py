"""Build an unsigned, unpacked Chrome extension ZIP from a checkout."""
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
extension = root / "extension"
manifest = json.loads((extension / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
if not re.fullmatch(r"[0-9]+(?:\.[0-9]+){1,3}", version):
    raise ValueError("Unexpected version")
if f"Version {version}" not in (extension / "settings.html").read_text(encoding="utf-8"):
    raise ValueError("Check the Settings version before packaging")

files = """auto-gate.js common.js control.js filter.js gate.js image-gate.js
images.js immediate.js manifest.json motion.js page.js popup.html popup.js
profile.js settings.html settings.js style.css video-gate.js video.js worker.js
icons/16.png icons/32.png icons/48.png icons/128.png icons/mark.svg""".split()
sources = {name: extension / name for name in files}
sources["LICENSE"] = root / "LICENSE"
if any(p.is_symlink() or not p.is_file() or p.resolve() != p for p in sources.values()):
    raise ValueError("Package inputs must be regular files in the checkout")
actual = {p.relative_to(extension).as_posix() for p in extension.rglob("*") if p.is_file()}
if actual - {".DS_Store", "icons/.DS_Store"} != set(files):
    raise ValueError("Review changes to the extension file list")

out = root / "release"
out.mkdir(exist_ok=True)
bundle = out / f"Feather-extension-{version}.zip"
# Fixed ZIP metadata and uncompressed entries give identical output across zlib versions.
with ZipFile(bundle, "w") as archive:
    for name, source in sorted(sources.items()):
        entry = ZipInfo(name)
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, source.read_bytes())
with ZipFile(bundle) as archive:
    if archive.namelist() != sorted(sources) or archive.testzip() is not None:
        raise ValueError("Invalid ZIP")
    for name, source in sources.items():
        if archive.read(name) != source.read_bytes():
            raise ValueError(name)
checksum = f"{sha256(bundle.read_bytes()).hexdigest()}  {bundle.name}\n"
(out / f"SHA256SUMS-{version}").write_bytes(checksum.encode("ascii"))
print(checksum, end="")
