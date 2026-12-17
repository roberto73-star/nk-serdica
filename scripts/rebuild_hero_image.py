from pathlib import Path
import base64
import hashlib

ROOT = Path(__file__).resolve().parents[1]
PARTS = ROOT / "hero-upload"
OUTPUT = ROOT / "assets" / "nk-serdica-hero.webp"
EXPECTED_SHA256 = "7aac6e175affffc42b7b7bc4cfa91cfc3fed355afb9f6b6d72bc6b356fe9d42f"
EXPECTED_SIZE = 117278

files = sorted(PARTS.glob("part-*.b64"))
if len(files) != 16:
    raise SystemExit(f"Expected 16 image parts, found {len(files)}")

encoded = "".join(path.read_text(encoding="ascii").strip() for path in files)
data = base64.b64decode(encoded, validate=True)
actual_hash = hashlib.sha256(data).hexdigest()

if len(data) != EXPECTED_SIZE:
    raise SystemExit(f"Wrong image size: {len(data)} bytes")
if actual_hash != EXPECTED_SHA256:
    raise SystemExit(f"Image checksum mismatch: {actual_hash}")
if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
    raise SystemExit("Decoded file is not a WebP image")

OUTPUT.write_bytes(data)
for path in PARTS.iterdir():
    if path.is_file():
        path.unlink()
PARTS.rmdir()
print(f"Verified homepage image: {len(data)} bytes, SHA-256 {actual_hash}")
