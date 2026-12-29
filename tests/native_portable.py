"""Platform-independent fixtures. No real Chrome directories or registry access."""
from io import BytesIO
import json
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "native"))
import portable
import setup


def frame(data):
    return struct.pack("=I", len(data)) + data


def protocol():
    message = frame(b'{"version":1,"type":"snapshot"}')
    expected = portable.snapshot("linux", 1048576, 65536, None)
    assert expected["pressure"] == "warning" and expected["memoryMiB"] == 1024
    assert portable.snapshot("linux", 10000, 400, None)["pressure"] == "critical"
    assert portable.snapshot("linux", 10000, None, None)["pressure"] == "unknown"
    for platform in ("linux", "win32"):
        target = BytesIO()
        with patch.object(sys, "platform", platform), patch.object(portable, "linux", return_value=(1048576, 65536, None)), \
             patch.object(portable, "windows", return_value=(2**30, 2**29, True)):
            assert portable.serve([portable.ORIGIN], BytesIO(message + message), target) == 0
        data = target.getvalue()[4:]
        assert frame(data) == target.getvalue()
        sample = json.loads(data)
        if platform == "linux":
            assert sample == expected
        else:
            assert sample["memoryMiB"] == 1024 and sample["lowPower"] and sample["pressure"] == "normal"
    assert portable.serve(["other"], BytesIO(message), BytesIO()) == 2
    assert portable.serve([portable.ORIGIN], BytesIO(message[:-1]), BytesIO()) == 3
    assert portable.serve([portable.ORIGIN], BytesIO(frame(b"x" * 1025)), BytesIO()) == 3
    output = BytesIO()
    portable.serve([portable.ORIGIN], BytesIO(frame(b'{"version":true,"type":"snapshot"}')), output)
    assert json.loads(output.getvalue()[4:])["ok"] is False
    return message


def installation(folder, windows, message):
    root = folder / "Test user" / setup.NAME
    manifest = (root if windows else folder / "Chrome") / (setup.NAME + ".json")
    with patch.object(setup, "register") as registry:
        setup.change("install", root, manifest, windows)
        registered = json.loads(manifest.read_bytes())
        assert registered["allowed_origins"] == [portable.ORIGIN]
        assert (root / "extension/manifest.json").is_file()
        host = Path(registered["path"])
        if windows:
            registry.assert_called_with("install", manifest)
            assert "%~dp0portable.py" in host.read_text()
        elif sys.platform != "win32":
            output = subprocess.check_output([host, portable.ORIGIN], input=message, timeout=5)
            assert frame(output[4:]) == output
            assert json.loads(output[4:])["ok"] == (sys.platform == "linux")
        host.unlink()
        setup.change("install", root, manifest, windows)
        assert host.is_file()
        setup.change("remove", root, manifest, windows)
        if windows:
            registry.assert_called_with("remove", manifest)
        assert not root.exists() and not manifest.exists()
        root.mkdir()
        try:
            setup.change("remove", root, manifest, windows)
        except ValueError:
            pass
        else:
            raise AssertionError("Unowned folder accepted")


with TemporaryDirectory() as temp:
    base = Path(temp)
    fixture = base / "meminfo"
    fixture.write_text("MemTotal: 1048576 kB\nMemAvailable: 65536 kB\nMemFree: 10 kB\n")
    assert portable.linux(fixture) == (1048576, 65536, None)
    request = protocol()
    installation(base / "linux", False, request)
    installation(base / "windows", True, request)
print("PASS portable protocol, OS fixtures, temp install/repair/removal (Windows registry mocked)")
