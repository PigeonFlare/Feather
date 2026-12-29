"""Print a research patch for an isolated Chromium 161 checkout. Never edit an installation."""
from pathlib import Path
from hashlib import sha256
from difflib import unified_diff
import argparse
import sys

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("v8", type=Path, help="Source checkout at f24caf2b208024b2e2c6b5beb47d7bdb18803832")
parser.add_argument("size", type=int, choices=[2, 4, 8], help="Experimental semi-space cap in MiB")
args = parser.parse_args()
rel = "src/flags/flag-definitions.h"
source = (args.v8 / rel).read_bytes()
if sha256(source).hexdigest() != "08882c9def6e0445c00f5732802116bcb4e46458e38ef362cdea54f21783bece":
    sys.exit("Unrecognized V8 source. No patch generated.")
before = source.decode()
field = "DEFINE_SIZE_T(max_semi_space_size, 0,"
if before.count(field) != 1:
    sys.exit("Expected one V8 flag declaration.")
after = before.replace(field, f"DEFINE_SIZE_T(max_semi_space_size, {args.size},")
sys.stdout.writelines(unified_diff(before.splitlines(True), after.splitlines(True), "a/"+rel, "b/"+rel, n=1))
