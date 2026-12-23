import struct
import sys
from pathlib import Path

# Standard Apple ICNS PNG chunk types
CHUNKS = [
    ("icp4", "icon_16x16.png"),
    ("icp5", "icon_32x32.png"),
    ("icp6", "icon_32x32@2x.png"),
    ("ic07", "icon_128x128.png"),
    ("ic08", "icon_256x256.png"),
    ("ic09", "icon_512x512.png"),
    ("ic10", "icon_512x512@2x.png"),
]

iconset_dir = Path(sys.argv[1])
out_icns = Path(sys.argv[2])

body = bytearray()
for chunk_type, fname in CHUNKS:
    p = iconset_dir / fname
    if not p.exists():
        continue
    data = p.read_bytes()
    body.extend(chunk_type.encode("ascii"))
    body.extend(struct.pack(">I", len(data) + 8))
    body.extend(data)

header = b"icns" + struct.pack(">I", len(body) + 8)
out_icns.write_bytes(header + body)
print(f"Packed {out_icns} ({len(header) + len(body)} bytes)")
