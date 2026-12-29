"""Per-user install/remove for standard Chrome on Linux or Windows."""
import json
import os
from pathlib import Path
import shlex
import shutil
import sys
import tempfile

sys.dont_write_bytecode = True
from portable import ORIGIN

NAME = "app.feather.companion"
KEY = r"Software\Google\Chrome\NativeMessagingHosts" + "\\" + NAME
SOURCE = Path(__file__).resolve().parent


def register(action, manifest):
    import winreg

    hive = winreg.HKEY_CURRENT_USER
    try:
        key = winreg.OpenKey(hive, KEY)
    except FileNotFoundError:
        if action == "install":
            with winreg.CreateKey(hive, KEY) as key:
                winreg.SetValueEx(key, "", 0, winreg.REG_SZ, str(manifest))
        return
    with key:
        if winreg.QueryInfoKey(key)[:2] != (0, 1) or winreg.QueryValueEx(key, "") != (str(manifest), winreg.REG_SZ):
            raise ValueError("An unrelated Chrome registration exists.")
    if action == "remove":
        winreg.DeleteKey(hive, KEY)


def launcher(windows):
    python = sys.executable
    if windows:
        if not python.isascii() or any(ch in python for ch in '"%!\r\n'):
            raise ValueError("Use Python installed in a simple ASCII path.")
        return f'@echo off\r\n"{python}" -ISB "%~dp0portable.py" "%~1"\r\n'
    return '#!/bin/sh\nexec ' + shlex.quote(python) + ' -ISB "$(dirname "$0")/portable.py" "$1"\n'


def change(action, root, manifest, windows=False):
    marker = root / ".feather-install"
    program = root / ("feather-host.cmd" if windows else "feather-host")
    registration = json.dumps({"name": NAME, "description": "Feather memory snapshot",
                               "type": "stdio", "path": str(program), "allowed_origins": [ORIGIN]},
                              indent=2).encode()
    if root.is_symlink() or (root.exists() and (marker.is_symlink() or not marker.is_file()
                                               or marker.read_text() != NAME)):
        raise ValueError(f"Unrecognized install folder: {root}")
    if manifest.is_symlink() or (manifest.exists() and manifest.read_bytes() != registration):
        raise ValueError(f"Conflicting manifest: {manifest}")
    if windows:
        register("check", manifest)
    if action == "remove":
        if windows:
            register("remove", manifest)
        manifest.unlink(missing_ok=True)
        if root.exists():
            shutil.rmtree(root)
        return
    if action != "install":
        raise ValueError("Expected install or remove")
    root.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root.parent) as scratch:
        stage, backup = Path(scratch) / "new", Path(scratch) / "old"
        stage.mkdir()
        shutil.copytree(SOURCE.parent / "extension", stage / "extension")
        shutil.copyfile(SOURCE / "portable.py", stage / "portable.py")
        (stage / marker.name).write_text(NAME)
        (stage / program.name).write_bytes(launcher(windows).encode())
        (stage / program.name).chmod(0o700)
        if windows:
            (stage / manifest.name).write_bytes(registration)
        else:
            manifest.parent.mkdir(parents=True, exist_ok=True)
        if root.exists():
            root.rename(backup)
        try:
            stage.rename(root)
            if windows:
                register("install", manifest)
            else:
                with tempfile.NamedTemporaryFile(dir=manifest.parent, delete=False) as output:
                    output.write(registration)
                try:
                    os.replace(output.name, manifest)
                finally:
                    Path(output.name).unlink(missing_ok=True)
        except Exception:
            if root.exists():
                root.rename(stage)
            if backup.exists():
                backup.rename(root)
            raise


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("install", "remove"):
        sys.exit("Usage: python3 native/setup.py install|remove")
    if sys.platform == "linux":
        root = Path.home() / ".local/share" / NAME
        config = Path(os.getenv("XDG_CONFIG_HOME") or Path.home() / ".config")
        manifest = config / "google-chrome/NativeMessagingHosts" / (NAME + ".json")
    elif sys.platform == "win32":
        root = Path(os.environ["LOCALAPPDATA"]) / NAME
        manifest = root / (NAME + ".json")
    else:
        sys.exit("Use Feather Setup on macOS.")
    change(sys.argv[1], root, manifest, sys.platform == "win32")
    if sys.argv[1] == "install":
        print("In chrome://extensions enable Developer mode and choose Load unpacked.")
        print("Select this folder, or click Reload if already installed:", root / "extension")
    else:
        print("Files removed. Remove Feather from chrome://extensions if still listed.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))
