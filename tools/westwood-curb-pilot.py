#!/usr/bin/env python3
"""Retain and stage one local visual sample of LA BOE curb and driveway polygons."""

import argparse
from datetime import UTC, datetime
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlencode
from urllib.request import urlopen


SOURCE = (
    "https://services5.arcgis.com/7nsPwEMP38bSkCjy/arcgis/rest/services/"
    "Sidewalks_Mapped_Areas/FeatureServer"
)
BOUNDS = (-118.4515, 34.0545, -118.4445, 34.0615)
MAX_FEATURES = 1000
MAX_BYTES = 4 * 1024 * 1024


def query(layer, identity):
    return f"{SOURCE}/{layer}/query?" + urlencode({
        "f": "geojson", "where": "1=1", "outFields": f"OBJECTID,{identity}",
        "geometry": ",".join(map(str, BOUNDS)), "geometryType": "esriGeometryEnvelope",
        "inSR": 4326, "outSR": 4326, "spatialRel": "esriSpatialRelIntersects",
        "returnGeometry": "true", "orderByFields": "OBJECTID",
        "resultRecordCount": MAX_FEATURES,
    })


def sample_features(payload, kind, identity):
    if (payload.get("type") != "FeatureCollection" or payload.get("exceededTransferLimit")
            or not 0 < len(payload["features"]) < MAX_FEATURES):
        raise ValueError(f"incomplete or oversized {kind} sample")
    output = []
    seen = set()
    for feature in payload["features"]:
        geometry = feature["geometry"]
        source_id = feature["properties"]["OBJECTID"]
        if type(source_id) is not int or source_id in seen:
            raise ValueError(f"invalid or duplicate {kind} identity")
        seen.add(source_id)
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        elif geometry["type"] != "MultiPolygon":
            raise ValueError(f"unsupported {kind} geometry type")
        if not polygons or any(not polygon for polygon in polygons):
            raise ValueError(f"empty {kind} geometry")
        for polygon in polygons:
            for ring in polygon:
                if (len(ring) < 4 or ring[0] != ring[-1]
                        or any(len(p) != 2 or not all(map(math.isfinite, p))
                               or not (-119 <= p[0] <= -117 and 33 <= p[1] <= 35) for p in ring)):
                    raise ValueError(f"malformed {kind} polygon")
        output.append({"type": "Feature", "geometry": geometry, "properties": {
            "kind": kind, "sourceId": source_id, "assetId": feature["properties"].get(identity),
        }})
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new directory under a private parent outside Git")
    args = parser.parse_args()
    parent = args.output.parent.resolve(strict=True)
    output = parent / args.output.name
    if (parent.stat().st_mode & 0o777 != 0o700 or parent.stat().st_uid != os.getuid()
            or output.exists() or output.is_symlink()
            or subprocess.run(["git", "-C", parent, "rev-parse", "--is-inside-work-tree"],
                              capture_output=True, check=False).returncode == 0):
        raise SystemExit("Choose a new directory under an owner-only parent outside Git.")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=parent) as scratch:
        stage = Path(scratch) / "review"
        stage.mkdir()
        features, sources = [], []
        for layer, kind, identity in ((3, "curb", "CURB_ID"), (4, "driveway", "DRIVEWAY_ID")):
            url = query(layer, identity)
            with urlopen(url, timeout=20) as response:
                raw = response.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                raise ValueError("publisher response exceeds sample limit")
            (stage / f"raw-{kind}.geojson").write_bytes(raw)
            rows = sample_features(json.loads(raw), kind, identity)
            features.extend(rows)
            sources.append({"kind": kind, "url": url, "count": len(rows), "sha256": sha256(raw).hexdigest(),
                            "retrievedAt": datetime.now(UTC).isoformat()})
        projection = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")).encode()
        (stage / "curb-review.geojson").write_bytes(projection)
        (stage / "receipt.json").write_text(json.dumps({
            "publisher": "City of LA Bureau of Engineering", "sourceImageryYear": 2014, "inventoryYear": 2017,
            "purpose": "LOCAL_VISUAL_REVIEW", "parkingLegality": "UNKNOWN", "bounds": BOUNDS,
            "sources": sources, "projectionSHA256": sha256(projection).hexdigest(),
        }, indent=2) + "\n")
        stage.rename(output)
    print(", ".join(f"{row['count']} {row['kind']} polygons" for row in sources))


if __name__ == "__main__":
    main()
