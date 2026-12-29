"""Exercise the signed bundle's host and compile the setup core in a disposable test app."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import plistlib
import shutil
import struct
import subprocess
import sys

NATIVE = Path(__file__).resolve().parents[1] / "native"
BUNDLE = Path(sys.argv[1]).resolve(strict=True)
RESOURCES = BUNDLE / "Contents/Resources"
ORIGIN = "chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/"
NAME = "app.feather.companion"


def frame(data):
    return struct.pack("=I", len(data)) + data


def exercise(host):
    def request(data, origin=ORIGIN, status=0):
        result = subprocess.run([host, origin], input=data, capture_output=True, timeout=5)
        assert result.returncode == status, (result.returncode, result.stderr)
        if status:
            assert result.stdout == b""
            return
        assert frame(result.stdout[4:]) == result.stdout
        return json.loads(result.stdout[4:])

    valid = frame(b'{"type":"snapshot","version":1}')
    sample = request(valid + valid)  # exactly one response, then exit
    assert set(sample) == {"ok", "version", "platform", "pressure", "lowPower", "memoryMiB", "chromeRssMiB"}
    assert sample["ok"] is True and sample["version"] == 1 and sample["platform"] == "macos"
    assert sample["pressure"] in ("normal", "warning", "critical", "unknown")
    assert type(sample["lowPower"]) is bool
    assert sample["memoryMiB"] == int(subprocess.check_output(["sysctl", "-n", "hw.memsize"])) // 1048576
    assert sample["chromeRssMiB"] is None or sample["chromeRssMiB"] > 0
    request(valid, origin="chrome-extension://other/", status=2)
    for malformed in (b"", b"abc", frame(b""), frame(b"xx")[:-1], struct.pack("=I", 1025)):
        request(malformed, status=3)
    for invalid in (b"[", b"[]", b"{}", b'{"version":true,"type":"snapshot"}',
                    b'{"version":2,"type":"snapshot"}', b'{"version":1,"type":"other"}',
                    b'{"version":1,"type":"snapshot","extra":1}'):
        assert request(frame(invalid)) == {"version": 1, "ok": False, "error": "invalid_request"}


def test(temp):
    subprocess.run(["codesign", "--verify", "--deep", "--strict", BUNDLE], check=True)
    for executable in (BUNDLE / "Contents/MacOS/FeatherSetup", RESOURCES / "feather-host"):
        assert set(subprocess.check_output(["lipo", "-archs", executable], text=True).split()) == {"arm64", "x86_64"}
    exe = temp / "Test.app/Contents/MacOS/FeatherSetup"
    exe.parent.mkdir(parents=True)
    info = plistlib.loads((BUNDLE / "Contents/Info.plist").read_bytes())
    info["CFBundleIdentifier"] = "app.feather.setup.test"
    (exe.parents[1] / "Info.plist").write_bytes(plistlib.dumps(info))
    subprocess.run(["swiftc", "-D", "FEATHER_TEST", NATIVE / "Install.swift",
                    NATIVE / "main.swift", "-o", exe], check=True)
    support = temp / 'Test "user" ñ/Library/Application Support'
    root = support / NAME
    manifest = support / "Google/Chrome/NativeMessagingHosts" / (NAME + ".json")
    host = root / "feather-host"
    ext = root / "extension/manifest.json"

    def run(action, fail=False, resources=RESOURCES):
        result = subprocess.run([exe, action, resources, support], capture_output=True, timeout=10)
        assert result.returncode == int(fail), (action, result.returncode, result.stderr)

    run("install")
    registration = json.loads(manifest.read_bytes())
    assert registration["name"] == NAME and registration["allowed_origins"] == [ORIGIN]
    assert host.samefile(registration["path"]) and registration["type"] == "stdio"
    assert ext.read_bytes() == (RESOURCES / "extension/manifest.json").read_bytes()
    exercise(host)
    (root / "mode").write_text("paused")
    host.unlink()
    manifest.unlink()
    ext.unlink()
    run("install")
    assert host.is_file() and ext.is_file() and manifest.is_file()
    assert (root / "mode").read_text() == "paused"
    run("install", fail=True, resources=temp / "missing")
    assert host.is_file() and ext.is_file() and manifest.is_file()
    assert (root / "mode").read_text() == "paused"
    original = manifest.read_bytes()
    manifest.write_text("{}")
    run("remove", fail=True)
    run("install", fail=True)
    assert manifest.read_text() == "{}" and host.is_file()
    manifest.write_bytes(original)
    run("remove")
    run("remove")
    assert not root.exists() and not manifest.exists()
    root.mkdir()
    (root / "unrelated").touch()
    run("install", fail=True)
    run("remove", fail=True)
    assert (root / "unrelated").exists()
    shutil.rmtree(root)
    root.symlink_to(temp)
    run("install", fail=True)
    run("remove", fail=True)
    assert root.is_symlink()


with TemporaryDirectory(prefix="feather-test-", dir=BUNDLE.parent) as sandbox:
    test(Path(sandbox))
print("PASS universal bundle, signature, native protocol, isolated install/repair/removal and conflict checks")
