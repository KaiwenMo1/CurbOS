#!/usr/bin/env python3
"""Verify an operator-approved Lite package before including its data in Pages."""

import argparse
from datetime import UTC, datetime
import hashlib
import json
from pathlib import Path
import re


LIMITS = {
    "basemap.pmtiles": 128 << 20,
    "parking.json": 8 << 20,
    "meters.json": 12 << 20,
    "permit-districts.json": 4 << 20,
    "greater-la-lite-corresponding-data.tar.gz": 400 << 20,
}
OPTIONAL = "permit-districts.json"
ARCHIVE = "greater-la-lite-corresponding-data.tar.gz"
RECEIPT = "lite-release.json"


def check(path, limit, expected):
    if (path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= limit
            or not re.fullmatch(r"[0-9a-f]{64}", expected)):
        raise ValueError(f"invalid asset or checksum for {path.name}")
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise ValueError(f"asset checksum mismatch for {path.name}")


def verify(directory, receipt_sha):
    receipt_path = directory / RECEIPT
    check(receipt_path, 4096, receipt_sha)
    receipt = json.loads(receipt_path.read_bytes())
    approved_at = datetime.fromisoformat(receipt["approvedAt"])
    owner = receipt["approvedBy"]
    if (receipt["version"] != 1 or receipt["distribution"] != "PUBLIC_LITE"
            or not isinstance(owner, str) or not owner.strip() or approved_at.tzinfo is None
            or approved_at > datetime.now(UTC)):
        raise ValueError("release approval record is missing or invalid")
    assets = receipt["assets"]
    required = set(LIMITS) - {OPTIONAL}
    if not isinstance(assets, dict) or set(assets) not in (required, set(LIMITS)):
        raise ValueError("release asset set is incomplete or contains a nonpublic asset")
    if {entry.name for entry in directory.iterdir()} != set(assets) | {RECEIPT}:
        raise ValueError("download directory does not match the approved asset set")
    for name, digest in sorted(assets.items()):
        check(directory / name, LIMITS[name], digest)
    (directory / "SHA256SUMS").write_text("".join(
        f"{digest}  {name}\n" for name, digest in sorted(assets.items()) if name != ARCHIVE
    ))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("receipt_sha256")
    args = parser.parse_args()
    try:
        verify(args.directory, args.receipt_sha256)
    except (OSError, KeyError, TypeError, ValueError) as error:
        raise SystemExit(f"Lite release refused: {error}") from error
    print("Verified the exact approved Lite distribution.")


if __name__ == "__main__":
    main()
