"""Local CPU profiles, chunked trace isolation and input bounds."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import subprocess

source = Path(__file__).resolve().parents[1] / "native" / "Profile.swift"

with TemporaryDirectory() as work:
    binary = Path(work) / "profile"
    subprocess.run(["swiftc", "-parse-as-library", "-D", "FEATHER_PROFILE_TEST",
                    source, "-o", binary], check=True)
    file = Path(work) / "sample.json"

    def check(value, ok=True):
        file.write_text(json.dumps(value))
        run = subprocess.run([binary, file], capture_output=True, text=True, timeout=8)
        assert run.returncode == (0 if ok else 2), run.stderr
        assert "sensitive" not in run.stdout
        return run.stdout

    ext = "ab" * 16
    nodes = [{"id": 1, "callFrame": {"url": "chrome-extension://" + ext + "/sensitive"}},
             {"id": 2, "callFrame": {"url": "https://sensitive.example"}},
             {"id": 3, "callFrame": {"url": "chrome-extension://sensitive/path"}}]
    assert "50.0% of samples (2 of 4)" in check({"nodes": nodes, "samples": [1, 2, 1, 3]})
    assert ext not in check({"nodes": nodes, "samples": [2, 3]})

    def chunk(pid, key, **profile):
        return {"name": "ProfileChunk", "id": key, "pid": pid,
                "args": {"data": {"cpuProfile": profile}}}

    trace = [chunk(2, "aa", nodes=nodes), chunk(2, "aa", samples=[1]),
             chunk(3, "aa", samples=[1]), chunk(2, "bb", samples=[1])]
    assert "(1 of 3)" in check(trace)
    assert "(1 of 3)" in check({"traceEvents": trace})
    check({"nodes": [], "samples": []}, False)
    check("sensitive", False)
    with file.open("wb") as out:
        out.truncate(32 * 1024 * 1024 + 1)
    assert subprocess.run([binary, file], timeout=8).returncode == 2
    print("PASS offline extension CPU analysis, multi-process traces, privacy and file bounds")
