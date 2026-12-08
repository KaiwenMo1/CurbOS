#!/usr/bin/env python3
"""Pin the public CC0 LADOT district polygons for private discovery hints."""

from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen


DATA = "https://data.lacity.org/resource/s3st-6nwi.geojson?$limit=1000&$order=ppdnum"
METADATA = "https://data.lacity.org/api/views/s3st-6nwi"
LIMIT = 4 * 1024 * 1024


def read(url, retained):
    if retained is not None:
        with retained.open("rb") as source:
            content = source.read(LIMIT + 1)
    else:
        request = Request(url, headers={"Accept": "application/json", "User-Agent": "CurbOS local setup"})
        with urlopen(request, timeout=15) as response:
            if response.geturl() != url:
                raise ValueError("unexpected source redirect")
            content = response.read(LIMIT + 1)
    if len(content) > LIMIT:
        raise ValueError("unexpected source size")
    return content


def valid_ring(points):
    return len(points) >= 4 and points[0] == points[-1] and all(
        isinstance(point, list) and len(point) == 2 and all(type(x) in (int, float) for x in point)
        and -119 < point[0] < -117 and 33 < point[1] < 35 for point in points
    )


def prepare(raw, metadata):
    meta = json.loads(metadata)
    source = json.loads(raw)
    if meta["id"] != "s3st-6nwi" or meta["licenseId"] != "CC0_10" or meta["attribution"] != "LADOT":
        raise ValueError("publisher metadata differs from the CC0 LADOT catalog")
    as_of = datetime.fromtimestamp(meta["rowsUpdatedAt"], timezone.utc).isoformat().replace("+00:00", "Z")
    if source["type"] != "FeatureCollection" or source["crs"]["properties"]["name"] != "urn:ogc:def:crs:OGC:1.3:CRS84":
        raise ValueError("unexpected coordinate reference system")
    if not 1 <= len(source["features"]) < 1000:
        raise ValueError("district snapshot is empty or may be truncated")
    records = []
    for feature in source["features"]:
        district = feature["properties"]["ppdnum"]
        name = feature["properties"]["ppdname"]
        area = feature["geometry"]
        if not re.fullmatch(r"[1-9][0-9]{0,3}", district) or name != f"PPD {district}":
            raise ValueError("unexpected district identifier")
        if area["type"] != "MultiPolygon" or not area["coordinates"] or not all(
            polygon and all(valid_ring(ring) for ring in polygon) for polygon in area["coordinates"]
        ):
            raise ValueError("unexpected district geometry")
        # Keep separate source parts for districts such as PPD 38.
        records.append({"id": district, "geometry": area})
    records.sort(key=lambda record: (int(record["id"]), encode(record["geometry"])))
    return {"version": 1, "sourceSHA256": sha256(raw).hexdigest(), "sourceAsOf": as_of, "records": records}


def encode(value):
    return json.dumps(value, separators=(",", ":"), sort_keys=True, allow_nan=False).encode()


def retain(stage, folder, name, content):
    digest = sha256(content).hexdigest()
    candidate = stage / name
    candidate.write_bytes(content)
    path = folder / f"{digest}.{name}"
    try:
        os.link(candidate, path)
    except FileExistsError:
        if path.is_symlink() or not path.is_file() or path.read_bytes() != content:
            raise ValueError("retained artifact conflict")
    return path, digest


def main(config, repeats):
    os.umask(0o077)
    if config.is_symlink() or not config.is_file() or config.stat().st_uid != os.geteuid() or config.stat().st_mode & 0o077:
        raise ValueError("select an owner-only launcher configuration")
    if subprocess.run(["git", "-C", str(config.parent), "rev-parse", "--is-inside-work-tree"],
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        raise ValueError("keep source snapshots outside Git")
    folder = Path(f"{config}.ppd-data")
    folder.mkdir(mode=0o700, exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid != os.geteuid() or folder.stat().st_mode & 0o077:
        raise ValueError("select an owner-only artifact directory")
    raw = read(DATA, repeats[0] if repeats else None)
    meta = read(METADATA, repeats[1] if repeats else None)
    overlay = prepare(raw, meta)
    with TemporaryDirectory(prefix=".build.", dir=folder) as staging:
        stage = Path(staging)
        _, source_sha = retain(stage, folder, "raw.geojson", raw)
        _, metadata_sha = retain(stage, folder, "metadata.json", meta)
        path, digest = retain(stage, folder, "districts.json", encode(overlay))
        receipt = {"source": DATA, "metadata": METADATA, "license": "CC0-1.0", "publisher": "LADOT",
                   "sourceSHA256": source_sha, "metadataSHA256": metadata_sha, "bytes": len(raw),
                   "receivedAt": datetime.now(timezone.utc).isoformat(), "sourceAsOf": overlay["sourceAsOf"],
                   "basis": "retained bytes replay" if repeats else "publisher download", "overlaySHA256": digest}
        retain(stage, folder, "receipt.json", encode(receipt))
        env = stage / "env"
        env.write_text(f"CURBOS_PRIVATE_PPD={shlex.quote(str(path))}\nCURBOS_PRIVATE_PPD_SHA256={digest}\n", encoding="utf-8")
        env.replace(f"{config}.ppd")
    districts = len({row["id"] for row in overlay["records"]})
    print(f"LADOT district hints prepared for {districts} districts, source rows dated {overlay['sourceAsOf']}.")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 4):
        sys.exit("Usage: prepare-private-ppd.py CONFIG [retained GEOJSON retained METADATA]")
    try:
        main(Path(sys.argv[1]).absolute(), list(map(Path, sys.argv[2:])))
    except (KeyError, OSError, TypeError, ValueError) as error:
        sys.exit(f"LADOT district preparation failed: {error}")
