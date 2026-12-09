#!/usr/bin/env python3
"""Build the private parking overlay from an operator-pinned OSM PBF."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile


PARKING = {"lane", "street_side", "on_kerb", "half_on_kerb", "shoulder", "yes",
           "parallel", "diagonal", "perpendicular", "marked"}
ACCESS = {None, "yes", "public", "permissive"}
RESTRICTIONS = {
    "no_parking": "NO_PARKING", "no_stopping": "NO_STOPPING", "no_standing": "NO_STANDING",
    "fire_lane": "FIRE_LANE", "private": "PRIVATE", "loading_only": "LOADING", "loading": "LOADING",
}
CONDITIONAL_VALUES = re.compile(r"(?:^|;)\s*([a-z_]+)\s*@")
LEGACY_SLOT = re.compile(r"(?::[1-9][0-9]*)?(?::conditional)?$")
HIGHWAYS = {"residential", "living_street", "unclassified", "tertiary", "secondary", "primary", "service"}


def side_value(tags, side, field):
    return tags.get(f"parking:{side}:{field}", tags.get(f"parking:both:{field}"))


def lane(tags, side):
    for prefix, suffix in (("parking", side), ("parking:lane", side),
                           ("parking", "both"), ("parking:lane", "both")):
        value = tags.get(f"{prefix}:{suffix}")
        if value is not None:
            return value
    return None


def side_entries(tags, base, side):
    """Keep original keys, with the more specific side winning for each field."""
    entries = {}
    scopes = ("both", side) if side else (None,)
    for scope in scopes:
        prefix = f"{base}:{scope}" if scope else base
        for key, value in tags.items():
            if key == prefix or key.startswith(prefix + ":"):
                entries[key[len(prefix):]] = (key, value)
    return entries


def restriction_tags(tags, side):
    categories = set()
    retained = {}
    limited = False
    modern = side_entries(tags, "parking", side)
    legacy = side_entries(tags, "parking:condition", side)
    for suffix, (key, value) in modern.items():
        if suffix == ":restriction" or suffix.startswith(":restriction:"):
            retained[key] = value
            if suffix.endswith(":reason"):
                if value == "fire_lane":
                    categories.add("FIRE_LANE")
                continue
            names = CONDITIONAL_VALUES.findall(value) if suffix.endswith(":conditional") else [value]
            categories.update(RESTRICTIONS[name] for name in names if name in RESTRICTIONS)
            limited |= suffix != ":restriction"
        elif suffix in {":access", ":access:conditional"}:
            retained[key] = value
            # Delivery-only access is source evidence of restricted loading access.
            names = CONDITIONAL_VALUES.findall(value) if suffix.endswith(":conditional") else [value]
            if any(name in {"delivery", "loading"} for name in names):
                categories.add("LOADING")
            if "private" in names:
                categories.add("PRIVATE")
            limited |= suffix.endswith(":conditional")
    for suffix, (key, value) in legacy.items():
        if LEGACY_SLOT.fullmatch(suffix):
            retained[key] = value
            names = CONDITIONAL_VALUES.findall(value) if suffix.endswith(":conditional") else [value]
            categories.update(RESTRICTIONS[name] for name in names if name in RESTRICTIONS)
            limited |= suffix.endswith(":conditional")
        elif re.fullmatch(r"(?::[1-9][0-9]*)?:(?:time_interval|reason)", suffix):
            retained[key] = value
            limited |= suffix.endswith(":time_interval")
            if suffix.endswith(":reason") and value == "fire_lane":
                categories.add("FIRE_LANE")
    form = lane(tags, side) if side else tags.get("parking:lane")
    if form in RESTRICTIONS:
        categories.add(RESTRICTIONS[form])
        keys = (f"parking:{side}", f"parking:lane:{side}", "parking:both", "parking:lane:both") if side else ("parking:lane",)
        key = next(key for key in keys if key in tags)
        retained[key] = form
    return sorted(categories), limited, retained


def restriction_rows(feature):
    tags, geometry = feature["properties"], feature["geometry"]
    if (tags.get("@type") != "way" or not isinstance(tags.get("@id"), int) or not tags.get("highway")
            or geometry["type"] != "LineString"):
        return
    coordinates = geometry["coordinates"]
    if not 2 <= len(coordinates) <= 512 or all(point == coordinates[0] for point in coordinates):
        return
    for side in ("left", "right", None):
        categories, conditional, evidence = restriction_tags(tags, side)
        if categories:
            yield {
                "ref": f"way/{tags['@id']}", "street": (tags.get("name") or "Unnamed street").strip()[:160],
                "side": side.upper() if side else "UNSPECIFIED", "geometry": geometry,
                "categories": categories, "conditional": conditional, "tags": evidence,
            }


def candidate_rows(feature):
    tags = feature["properties"]
    geometry = feature["geometry"]
    source_type = tags.get("@type")
    source_id = tags.get("@id")
    if source_type not in {"way", "node", "relation"} or not isinstance(source_id, int):
        return
    ref = f"{source_type}/{source_id}"
    street = (tags.get("name") or "Unnamed street").strip()[:160]
    if tags.get("amenity") == "parking":
        if tags.get("access") not in ACCESS or tags.get("parking") in {"street_side", "lane", "layby"}:
            return
        coordinates = geometry["coordinates"]
        if geometry["type"] == "Point":
            anchor = coordinates
        elif geometry["type"] == "MultiPolygon":
            # The first source exterior vertex is a geographic reference.
            # It carries no entrance or driving-access assumption.
            anchor = coordinates[0][0][0]
        else:
            return
        fallback = {"multi-storey": "Mapped parking garage", "underground": "Mapped underground parking",
                    "surface": "Mapped parking lot"}.get(tags.get("parking"), "Mapped parking facility")
        yield {
            "ref": ref, "street": (tags.get("name") or tags.get("official_name") or fallback).strip()[:160] or fallback,
            "point": anchor, "tags": {k: v[:300] for k, v in tags.items() if k in
                                      {"parking", "fee", "access", "charge", "maxstay", "opening_hours", "fee:conditional", "access:conditional",
                                       "operator", "addr:housenumber", "addr:street", "maxstay:conditional",
                                       "vehicle", "motor_vehicle", "motorcar", "vehicle:conditional",
                                       "motor_vehicle:conditional", "motorcar:conditional"}},
        }
        return
    if source_type != "way" or tags.get("highway") not in HIGHWAYS or geometry["type"] != "LineString":
        return
    coordinates = geometry["coordinates"]
    if not 2 <= len(coordinates) <= 512 or all(p == coordinates[0] for p in coordinates):
        return
    restricted = {row["side"] for row in restriction_rows(feature)}
    for side in ("left", "right"):
        if side.upper() in restricted or "UNSPECIFIED" in restricted:
            continue
        form = lane(tags, side)
        if form not in PARKING:
            continue
        existing = {
            key: value[:300] for key, value in tags.items()
            if key.startswith((f"parking:{side}", "parking:both", f"parking:lane:{side}", "parking:lane:both",
                               f"parking:condition:{side}", "parking:condition:both"))
        }
        existing["highway"] = tags["highway"]
        old = tags.get("parking:condition:" + side, tags.get("parking:condition:both"))
        access = side_value(tags, side, "access")
        fee = side_value(tags, side, "fee")
        if fee is None:
            fee = {"free": "no", "ticket": "yes"}.get(old)
        if any("conditional" in key or "time_interval" in key for key in existing):
            fee = None
        yield {
            "ref": ref, "street": street or "Unnamed street", "side": side.upper(), "geometry": geometry,
            "tags": existing, "fee": fee if fee in {"yes", "no"} else "",
            "access": access or ("permit" if old == "residents" else ""),
            "maxStay": (side_value(tags, side, "maxstay") or "")[:120],
            "orientation": (side_value(tags, side, "orientation") or (form if form in {"parallel", "diagonal", "perpendicular"} else ""))[:80],
        }


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("pbf", "digest", "source_date", "output"):
        parser.add_argument(name)
    parser.add_argument("--include-restrictions", action="store_true", help="include display-only lines in the Lite input")
    args = parser.parse_args()
    pbf, digest, source_date, output = args.pbf, args.digest, args.source_date, args.output
    source, target = Path(pbf), Path(output)
    parsed_date = datetime.datetime.fromisoformat(source_date)
    if not parsed_date.tzinfo or sha(source) != digest:
        raise SystemExit("Use the recorded OSM source time and SHA-256.")
    if source.is_symlink() or target.is_symlink() or target.exists():
        raise SystemExit("Use a retained PBF and a new destination outside Git.")
    inside_repo = subprocess.run(["git", "-C", str(target.parent), "rev-parse", "--is-inside-work-tree"],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if inside_repo.returncode == 0:
        raise SystemExit("Keep the versioned overlay outside the repository.")
    osmium = os.environ.get("CURBOS_OSMIUM", "osmium")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=target.parent) as scratch:
        filtered = str(Path(scratch)/"parking.osm.pbf")
        exported = str(Path(scratch)/"parking.geojsonseq")
        subprocess.run([osmium, "tags-filter", pbf,
                        *[f"w/parking:{side}*" for side in ("left", "right", "both", "condition", "lane", "restriction", "access")],
                        "nwr/amenity=parking", "-o", filtered], check=True)
        subprocess.run([osmium, "export", filtered, "--attributes=type,id", "-f", "geojsonseq", "-o", exported], check=True)
        rows, restrictions = {}, {}
        with open(exported, encoding="utf-8") as features:
            for line in features:
                feature = json.loads(line.lstrip("\x1e"))
                for candidate in candidate_rows(feature):
                    rows[candidate["ref"], candidate.get("side", "")] = candidate
                if args.include_restrictions:
                    for row in restriction_rows(feature):
                        restrictions[row["ref"], row["side"]] = row
        if sha(source) != digest:
            raise SystemExit("The retained source changed during extraction.")
        private = Path(scratch)/"overlay.json"
        private.write_text(json.dumps({
            "version": 1, "sourceSHA256": digest, "sourceAsOf": source_date,
            "records": [rows[key] for key in sorted(rows)],
            **({"restrictions": [restrictions[key] for key in sorted(restrictions)]} if args.include_restrictions else {}),
        }, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        os.link(private, target)
        print(f"{len(rows)} source candidates, {len(restrictions)} restriction lines exported, overlay SHA-256 {sha(target)}")


if __name__ == "__main__":
    main()
