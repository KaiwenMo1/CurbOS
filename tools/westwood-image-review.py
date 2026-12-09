#!/usr/bin/env python3
"""Compare dated, local Westwood curb evidence with independently supplied labels."""

import argparse
from collections import Counter
import csv
from datetime import datetime
from hashlib import sha256
from io import BytesIO, StringIO
import json
from math import dist
import os
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageOps

CAPTURE_FIELDS = (
    "capture_id", "curb_objectid", "source", "source_ref", "attribution", "captured_at",
    "collector", "image", "street_side", "paint_box", "driveway_span", "sign_text",
)
REVIEW_FIELDS = (
    "capture_id", "image_sha256", "reviewer", "street_side", "geometry_match",
    "paint", "driveway", "driveway_span", "sign",
)
SIDES = {"N", "E", "S", "W", "UNKNOWN"}
LABELS = {
    "paint": {"RED", "WHITE", "OTHER", "UNKNOWN"},
    "driveway": {"VISIBLE", "NOT_VISIBLE", "UNKNOWN"},
    "sign": {"PARKING_SIGN", "NO_PARKING", "NO_STOPPING", "LOADING", "OTHER", "UNKNOWN"},
}
SIGN_PATTERNS = {
    "NO_PARKING": r"\bNO PARKING\b",
    "NO_STOPPING": r"\bNO STOPPING\b",
    "LOADING": r"\bLOADING\b",
    "PARKING_SIGN": r"\bPARKING\b",
}
MAX_CAPTURES = 48


def read_bounded(path, limit):
    with path.open("rb") as file:
        contents = file.read(limit + 1)
    if len(contents) > limit:
        raise ValueError("file exceeds the pilot size limit")
    return contents


def read_rows(path, fields, limit):
    rows = csv.DictReader(StringIO(read_bounded(path, 128 * 1024).decode(), newline=""))
    if tuple(rows.fieldnames or ()) != fields:
        raise ValueError(f"unexpected CSV columns in {path.name}")
    result = {}
    for row in rows:
        key = row["capture_id"]
        if None in row or None in row.values() or not key or key in result or len(result) == limit:
            raise ValueError(f"invalid, duplicate or excess row in {path.name}")
        result[key] = row
    return result


def source_pairs(raw):
    document = json.loads(raw)
    if document["type"] != "FeatureCollection" or not 1 <= len(document["features"]) <= 8:
        raise ValueError("expected the retained eight-target geometry subset")
    pairs = {}
    for feature in document["features"]:
        props = feature["properties"]
        curb = str(props["curb_objectid"])
        if (curb in pairs or props["class"] != "DRIVEWAY_ADJACENT_SOURCE_CURB_BOUNDARY"
                or feature["geometry"]["type"] not in {"LineString", "MultiLineString"}):
            raise ValueError("invalid curb and driveway source pairing")
        pairs[curb] = props["driveway_objectid"]
    return pairs


def pixel_coords(value, size):
    x1, y1, x2, y2 = map(int, value.split(","))
    width, height = size
    if not (0 <= x1 < width and 0 <= x2 < width and 0 <= y1 < height and 0 <= y2 < height):
        raise ValueError("pixel coordinates are outside the oriented image")
    return x1, y1, x2, y2


def paint_candidate(image, box):
    x1, y1, x2, y2 = pixel_coords(box, image.size)
    if x2 - x1 < 8 or y2 - y1 < 8:
        raise ValueError("paint needs an ordered crop of at least 8 × 8 pixels")
    crop = image.crop((x1, y1, x2, y2)).convert("HSV")
    crop.thumbnail((128, 128))
    pixels = list(crop.get_flattened_data())
    red = sum((h <= 13 or h >= 244) and s >= 95 and v >= 65 for h, s, v in pixels) / len(pixels)
    white = sum(s <= 30 and v >= 215 for _, s, v in pixels) / len(pixels)
    label = "UNKNOWN"
    if red >= 0.65:
        label = "RED"
    elif white >= 0.80:
        label = "WHITE"
    return label, {"red": round(red, 4), "white": round(white, 4)}


def sign_candidate(value):
    # Classify the supplied transcription or provider label. Hours and arrows stay in the evidence.
    text = " ".join(re.findall(r"[A-Z]+", value.upper()))
    names = [name for name, pattern in SIGN_PATTERNS.items() if re.search(pattern, text)]
    if "NO_PARKING" in names:
        names.remove("PARKING_SIGN")
    return names[0] if len(names) == 1 else "UNKNOWN"


def capture_result(row, pair, image_root):
    if (row["source"] not in {"OWNER_PHOTO", "MAPILLARY"} or row["street_side"] not in SIDES
            or not all(row[name].strip() for name in ("source_ref", "attribution", "collector"))):
        raise ValueError("capture needs an allowed source, attribution, collector and side")
    captured = datetime.fromisoformat(row["captured_at"])
    if captured.utcoffset() is None:
        raise ValueError("capture time needs an explicit offset")
    path = (image_root / row["image"]).resolve(strict=True)
    if not path.is_relative_to(image_root) or not path.is_file():
        raise ValueError("image must be a local file inside the image directory")
    raw = read_bounded(path, 16 * 1024 * 1024)
    with Image.open(BytesIO(raw), formats=["JPEG", "PNG"]) as source:
        if source.width * source.height > 24_000_000:
            raise ValueError("image exceeds the pixel limit")
        image = ImageOps.exif_transpose(source)
        paint, scores = paint_candidate(image, row["paint_box"]) if row["paint_box"] else ("UNKNOWN", {})
        span = pixel_coords(row["driveway_span"], image.size) if row["driveway_span"] else None
    if span and span[:2] == span[2:]:
        raise ValueError("driveway span needs two distinct visible endpoints")
    return {
        "capture_id": row["capture_id"], "curb_objectid": row["curb_objectid"], "driveway_objectid": pair,
        "source": row["source"], "source_ref": row["source_ref"], "attribution": row["attribution"],
        "captured_at": captured.isoformat(), "image_sha256": sha256(raw).hexdigest(),
        "side_candidate": row["street_side"], "paint_box": row["paint_box"], "paint_fractions": scores,
        "image_size_px": image.size, "driveway_span_px": span, "sign_text": row["sign_text"],
        "candidates": {"paint": paint, "driveway": "VISIBLE" if span else "UNKNOWN",
                       "sign": sign_candidate(row["sign_text"])},
    }


def compare(result, row, review):
    if review is None:
        return {"side": "UNREVIEWED", "geometry_match": "UNREVIEWED", "checks": {}}
    if (review["image_sha256"] != result["image_sha256"] or not review["reviewer"].strip()
            or review["reviewer"].strip().casefold() == row["collector"].strip().casefold()):
        raise ValueError("review must bind the exact image bytes and name a different reviewer")
    if (review["street_side"] not in SIDES or review["geometry_match"] not in {"MATCH", "MISMATCH", "UNKNOWN"}
            or any(review[key] not in allowed for key, allowed in LABELS.items())):
        raise ValueError("invalid independent review label")
    sides = row["street_side"], review["street_side"]
    side = "UNKNOWN" if "UNKNOWN" in sides else "MATCH" if sides[0] == sides[1] else "MISMATCH"
    checks = {}
    outline = review["driveway_span"]
    reviewed_span = pixel_coords(outline, result["image_size_px"]) if outline else None
    if reviewed_span and (review["driveway"] != "VISIBLE" or reviewed_span[:2] == reviewed_span[2:]):
        raise ValueError("independent driveway outline needs distinct visible endpoints")
    span_delta = None
    if side == "MATCH" and review["geometry_match"] == "MATCH":
        for category, candidate in result["candidates"].items():
            reference = review[category]
            if reference != "UNKNOWN":
                checks[category] = "ABSTAINED" if candidate == "UNKNOWN" else (
                    "MATCH" if candidate == reference else "MISMATCH"
                )
        span = result["driveway_span_px"]
        if span and reviewed_span:
            a, b = span[:2], span[2:]
            x, y = reviewed_span[:2], reviewed_span[2:]
            span_delta = round(min(max(dist(a, x), dist(b, y)), max(dist(a, y), dist(b, x))), 2)
    return {
        "side": side, "geometry_match": review["geometry_match"], "reviewer": review["reviewer"],
        "labels": {k: review[k] for k in LABELS}, "reviewed_side": review["street_side"],
        "reviewed_driveway_span_px": reviewed_span, "driveway_span_max_delta_px": span_delta, "checks": checks,
    }


def evaluate(geometry, captures, image_root, reviews):
    raw = read_bounded(geometry, 128 * 1024)
    pairs = source_pairs(raw)
    if reviews.keys() - captures.keys():
        raise ValueError("review references an unknown capture")
    results = []
    for key, row in sorted(captures.items()):
        if row["curb_objectid"] not in pairs:
            raise ValueError("capture references a curb outside the retained pilot")
        result = capture_result(row, pairs[row["curb_objectid"]], image_root)
        result["comparison"] = compare(result, row, reviews.get(key))
        results.append(result)
    compared = [row["comparison"] for row in results]
    return {
        "scope": "PRIVATE_CURB_IMAGE_EXPERIMENT", "geometry_sha256": sha256(raw).hexdigest(),
        "source_targets": len(pairs), "targets_with_images": len({row["curb_objectid"] for row in results}),
        "captures": len(results), "legal_status": "UNKNOWN",
        "side_comparisons": dict(Counter(row["side"] for row in compared)),
        "geometry_reviews": dict(Counter(row["geometry_match"] for row in compared)),
        "label_comparisons": {category: dict(Counter(
            row["checks"][category] for row in compared if category in row["checks"]
        )) for category in LABELS},
        "rows": results,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geometry", type=Path)
    parser.add_argument("captures", type=Path)
    parser.add_argument("images", type=Path)
    parser.add_argument("output", type=Path, help="new report in an owner-only directory outside Git")
    parser.add_argument("--reviews", type=Path)
    args = parser.parse_args()
    parent = args.output.parent.resolve(strict=True)
    if (parent.stat().st_mode & 0o777 != 0o700
            or subprocess.run(["git", "-C", parent, "rev-parse", "--is-inside-work-tree"],
                              capture_output=True, check=False).returncode == 0):
        parser.error("report must go in an owner-only directory outside Git")
    captures = read_rows(args.captures, CAPTURE_FIELDS, MAX_CAPTURES)
    reviews = read_rows(args.reviews, REVIEW_FIELDS, MAX_CAPTURES) if args.reviews else {}
    report = evaluate(args.geometry, captures, args.images.resolve(strict=True), reviews)
    os.umask(0o077)
    with args.output.open("x") as file:
        json.dump(report, file, indent=2)
        file.write("\n")
    print(f"{report['captures']} captures across {report['source_targets']} retained source targets")


if __name__ == "__main__":
    main()
