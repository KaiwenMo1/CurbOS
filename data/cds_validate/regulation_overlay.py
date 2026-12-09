"""Project pinned CDS source statements into a loopback-only regulation layer."""

import argparse
from collections import Counter
from pathlib import Path

from data.cds_capture import files, stage
from data.cds_capture.manifest import (
    CaptureError,
    canonical,
    digest,
    identity,
    load_manifest,
    parse_json,
)
from data.cds_validate.search_corpus import component

WINDOWS = {
    "Downtown": (-118.276, 34.014, -118.224, 34.064),
    "Westwood": (-118.46, 34.045, -118.432, 34.077),
}
ACTIVITIES = {
    "no parking": "NO_PARKING",
    "no stopping": "NO_STOPPING",
    "no standing": "NO_STANDING",
    "loading": "LOADING",
    "zero emission commercial loading": "LOADING",
}
LOADING_CLASSES = {"loading", "passenger loading", "zero emission commercial loading"}
OUTPUT = "regulation-review.geojson"


def activity_category(rule):
    activity = rule.get("activity")
    classes = rule.get("user_classes")
    if activity == "standing" and isinstance(classes, list):
        if any(
            isinstance(value, str) and value in LOADING_CLASSES for value in classes
        ):
            return "LOADING"
    return ACTIVITIES.get(activity)


def read_pinned(path, expected, limit):
    with files.root(files.absolute(path.parent), private=True) as parent:
        raw = files.read_input(parent, path.name, limit=limit)
    if len(raw) > limit or digest(raw) != expected:
        raise CaptureError("REGULATION_INPUT_DIGEST")
    return parse_json(raw, "REGULATION_INPUT_JSON")


def geometry_bounds(geometry):
    positions = geometry["coordinates"]
    if geometry["type"] == "MultiLineString":
        positions = [point for line in positions for point in line]
    x, y = zip(*positions, strict=True)
    return min(x), min(y), max(x), max(y)


def window_counts(windows, geometry):
    west, south, east, north = geometry_bounds(geometry)
    return [
        region
        for region, (x1, y1, x2, y2) in windows.items()
        if west <= x2 and x1 <= east and south <= y2 and y1 <= north
    ]


def derive(input_dir, corpus, westwood):
    with files.root(files.absolute(input_dir), private=True) as parent:
        manifest = load_manifest(files.read_input(parent, "manifest.json", limit=65536))
        _, batch = identity(manifest)
        entries = {part["role"]: part for part in manifest["components"]}
        artifacts = {
            artifact["role"]: artifact["sha256"] for artifact in corpus["artifacts"]
        }
        if (
            corpus["kind"] != "REAL_SOURCE"
            or corpus["datasetWide"] is not True
            or corpus["batchId"] != str(batch)
            or artifacts != {role: entry["sha256"] for role, entry in entries.items()}
        ):
            raise CaptureError("REGULATION_CORPUS_LINEAGE")
        raw_zones = component(parent, entries["zones"])
        raw_policies = component(parent, entries["policies"])
    zones = corpus["zones"]
    if not 0 < len(zones) == len(raw_zones) <= 25_000:
        raise CaptureError("REGULATION_CORPUS_SCOPE")
    policies = {policy["curb_policy_id"]: policy for policy in raw_policies}
    if len(policies) != len(raw_policies):
        raise CaptureError("REGULATION_POLICY_IDENTITY")
    categories = {
        pid: sorted(
            {
                category
                for rule in policy["rules"]
                if (category := activity_category(rule))
            }
        )
        for pid, policy in policies.items()
    }
    counts = {region: Counter() for region in WINDOWS}
    features, seen, used = [], set(), set()
    for zone in zones:
        index, sid = zone["sourceIndex"], zone["id"]
        raw = (
            raw_zones[index]
            if type(index) is int and 0 <= index < len(raw_zones)
            else {}
        )
        if sid in seen or raw.get("curb_zone_id") != sid:
            raise CaptureError("REGULATION_ZONE_IDENTITY")
        seen.add(sid)
        geometry = raw["geometry"]
        if zone["geometry"] is not None and zone["geometry"] != geometry:
            raise CaptureError("REGULATION_ZONE_GEOMETRY_LINEAGE")
        geometry_issues = set(stage._zone_geometry(geometry)) | set(
            zone["originalReasons"]
        )
        geometry_issues.discard("ZONE_GEOMETRY_REPEATED_VERTEX")
        if any(
            code.startswith("ZONE_GEOMETRY_") or code == "ZONE_CRS_UNSUPPORTED"
            for code in geometry_issues
        ):
            continue
        regions = window_counts(WINDOWS, geometry)
        for region in regions:
            counts[region]["sourceGeometryZones"] += 1
        if not isinstance(raw["curb_policy_ids"], list):
            continue
        ids = sorted(
            {
                pid
                for pid in raw["curb_policy_ids"]
                if isinstance(pid, str) and categories.get(pid)
            }
        )
        present = {category for pid in ids for category in categories[pid]}
        labels = [
            category
            for category in dict.fromkeys(ACTIVITIES.values())
            if category in present
        ]
        if not labels or not regions:
            continue
        # Review can show literal source words from a policy-excluded Zone. Its
        # existing QA and search exclusion still apply and remain visible here.
        excluded = zone["qa"] == "EXCLUDED"
        for region in regions:
            counts[region].update(["mappedZones", *labels])
            if excluded:
                counts[region]["excludedZones"] += 1
        used.update(ids)
        features.append(
            {
                "type": "Feature",
                "id": sid,
                "geometry": geometry,
                "properties": {
                    "group": "UNRESOLVED" if excluded else "SOURCE_ONLY",
                    "class": labels[0],
                    "categories": labels,
                    "street": zone["street"],
                    "side": zone["side"],
                    "policyIds": ids,
                    "qa": zone["qa"],
                    "qaReasons": zone["originalReasons"],
                },
            }
        )
    if westwood is not None:
        if (
            westwood["type"] != "FeatureCollection"
            or not 1 <= len(westwood["features"]) <= 8
        ):
            raise CaptureError("REGULATION_WESTWOOD_SCOPE")
        westwood_ids = set()
        for row in westwood["features"]:
            props = row["properties"]
            sid = f"field-{props['curb_objectid']}-{props['driveway_objectid']}"
            geometry = row["geometry"]
            if (
                sid in westwood_ids
                or props["class"] != "DRIVEWAY_ADJACENT_SOURCE_CURB_BOUNDARY"
                or geometry["type"] not in {"LineString", "MultiLineString"}
                or window_counts(WINDOWS, geometry) != ["Westwood"]
            ):
                raise CaptureError("REGULATION_WESTWOOD_GEOMETRY")
            westwood_ids.add(sid)
            features.append(
                {
                    "type": "Feature",
                    "id": sid,
                    "geometry": geometry,
                    "properties": {
                        "group": "FIELD_UNKNOWN",
                        "class": "FIELD_UNKNOWN",
                        "observedAt": None,
                        "imageryYear": props["imagery_year"],
                    },
                }
            )
        counts["Westwood"]["fieldLeads"] = len(westwood_ids)
    return {
        "type": "FeatureCollection",
        "visibility": "PRIVATE_REVIEW",
        "features": features,
        "coverage": {
            name: {
                "bounds": bounds,
                **dict.fromkeys(
                    (
                        "sourceGeometryZones",
                        "mappedZones",
                        "excludedZones",
                        *sorted(set(ACTIVITIES.values())),
                        "fieldLeads",
                    ),
                    0,
                ),
                **counts[name],
            }
            for name, bounds in WINDOWS.items()
        },
        "sourceAsOf": entries["zones"]["source_as_of"],
        "artifacts": artifacts,
        "attribution": corpus["attribution"],
        "policies": {pid: policies[pid] for pid in sorted(used)},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "input", type=Path, help="private, original DS11/DS13 manifest directory"
    )
    parser.add_argument("corpus", type=Path)
    parser.add_argument("corpus_sha256")
    parser.add_argument(
        "output", type=Path, help="owner-only output directory outside Git"
    )
    parser.add_argument(
        "--westwood",
        type=Path,
        help="existing private, driveway-adjacent City boundary clips",
    )
    parser.add_argument("--westwood-sha256")
    args = parser.parse_args()
    if bool(args.westwood) != bool(args.westwood_sha256):
        parser.error("the optional Westwood geometry requires its exact SHA-256")
    westwood = (
        read_pinned(args.westwood, args.westwood_sha256, 131072)
        if args.westwood
        else None
    )
    corpus = read_pinned(args.corpus, args.corpus_sha256, 32 << 20)
    report = derive(args.input, corpus, westwood)
    raw = canonical(report)
    if len(raw) > 12 << 20:
        raise CaptureError("REGULATION_OUTPUT_SIZE")
    pin = digest(raw)
    with files.root(files.absolute(args.output), private=True) as parent:
        with files.lock(parent, ".regulation-review.lock"):
            files.retain(parent, OUTPUT, raw, (pin, len(raw)))
    print(f"{pin}  {OUTPUT}")
    print(canonical(report["coverage"]).decode())


if __name__ == "__main__":
    main()
