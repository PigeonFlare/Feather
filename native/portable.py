"""Single-request Feather companion for Linux and Windows. Python 3.10+."""
import json
import struct
import sys

ORIGIN = "chrome-extension://alkjknbhelnfomokompjbddfhbhiljdb/"


def linux(path="/proc/meminfo"):
    with open(path, encoding="ascii") as source:
        mem = {key: int(value.split()[0]) for line in source
               for key, _, value in (line.partition(":"),)
               if key in ("MemTotal", "MemAvailable")}
    return mem["MemTotal"], mem.get("MemAvailable"), None


def windows():
    import ctypes as c

    class Memory(c.Structure):
        _fields_ = [("length", c.c_uint32), ("load", c.c_uint32),
                    ("total", c.c_uint64), ("available", c.c_uint64),
                    ("other", c.c_uint64 * 5)]

    class Power(c.Structure):
        _fields_ = [("ac", c.c_ubyte), ("battery", c.c_ubyte),
                    ("percent", c.c_ubyte), ("saver", c.c_ubyte),
                    ("seconds", c.c_uint32 * 2)]

    api = c.WinDLL("kernel32", use_last_error=True)
    mem, power = Memory(), Power()
    mem.length = c.sizeof(mem)
    if not api.GlobalMemoryStatusEx(c.byref(mem)):
        raise c.WinError(c.get_last_error())
    low = None
    if api.GetSystemPowerStatus(c.byref(power)) and power.saver in (0, 1):
        low = bool(power.saver)
    return mem.total, mem.available, low


def snapshot(platform, total, available, low):
    # Explicit heuristic, based on available physical memory only.
    pressure = "unknown"
    if available is not None and 0 <= available <= total:
        percent = 100 * available / total
        pressure = "critical" if percent < 5 else "warning" if percent < 10 else "normal"
    return {"version": 1, "ok": True, "platform": platform,
            "memoryMiB": total // (1024 if platform == "linux" else 1048576),
            "pressure": pressure, "lowPower": low, "chromeRssMiB": None}


def serve(args, source, target):
    if not args or args[0] != ORIGIN:
        return 2
    header = source.read(4)
    if len(header) != 4:
        return 3
    size, = struct.unpack("=I", header)
    if not 0 < size <= 1024:
        return 3
    raw = source.read(size)
    if len(raw) != size:
        return 3
    result = {"version": 1, "ok": False, "error": "invalid_request"}
    try:
        request = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        request = None
    if request == {"version": 1, "type": "snapshot"} and type(request["version"]) is int:
        try:
            if sys.platform == "linux":
                result = snapshot("linux", *linux())
            elif sys.platform == "win32":
                result = snapshot("windows", *windows())
            else:
                result["error"] = "unsupported"
        except (OSError, KeyError, ValueError, ZeroDivisionError):
            result["error"] = "unavailable"
    data = json.dumps(result, separators=(",", ":")).encode()
    target.write(struct.pack("=I", len(data)) + data)
    target.flush()
    return 0


if __name__ == "__main__":
    sys.exit(serve(sys.argv[1:], sys.stdin.buffer, sys.stdout.buffer))
