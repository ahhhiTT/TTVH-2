"""Zip extension/ into public/downloads/ttvh2-cong-viec.zip (linked from /tasks/extension).

Run after any change in extension/:  npm run ext:pack
The zip holds one folder "ttvh2-cong-viec" so people unpack it into a stable place.
Files are written in a fixed order with a fixed date so the zip only changes when the files do.
"""
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "extension")
OUT = os.path.join(ROOT, "public", "downloads", "ttvh2-cong-viec.zip")

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for base, dirs, files in sorted(os.walk(SRC)):
        dirs.sort()
        for f in sorted(files):
            path = os.path.join(base, f)
            rel = os.path.relpath(path, SRC)
            info = zipfile.ZipInfo(os.path.join("ttvh2-cong-viec", rel), date_time=(2026, 12, 30, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(path, "rb") as fh:
                z.writestr(info, fh.read())
print(OUT)
