#!/usr/bin/env python3
"""Build the OSM-only Lite review input from a pinned regional map and overlay."""

import argparse
import datetime
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from hashlib import file_digest


REF_TYPES = {"node", "way", "relation"}
ACCESS = {"yes", "public", "permissive"}
VEHICLE_KEYS = ("access", "vehicle", "motor_vehicle", "motorcar")
BLOCKED = {"no", "no_parking", "no_standing", "no_stopping", "private", "fire_lane"}
PLACE_FILTERS = (
    "n/place=city,town,suburb,neighbourhood",
    "nwr/amenity=university,college,library,townhall,marketplace,arts_centre,community_centre,hospital",
    "nwr/tourism=attraction,museum",
    "nwr/aeroway=aerodrome,terminal",
    "nwr/leisure=park",
    "nwr/railway=station",
)


def sha(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def recipe(path):
    return dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)


def first_point(coordinates):
    while isinstance(coordinates[0], list):
        coordinates = coordinates[0]
    return coordinates


def index_rows(features, bounds, tagged):
    places, leads = {}, []
    west, south, east, north = bounds
    for feature in features:
        tags, geometry = feature["properties"], feature["geometry"]
        kind = tags.get("@type")
        ident = tags.get("@id")
        name = " ".join((tags.get("name") or "").split())[:160]
        if not name or kind not in REF_TYPES or not isinstance(ident, int):
            continue
        is_road = geometry["type"] == "LineString" and "highway" in tags
        coordinates = geometry["coordinates"]
        anchor = coordinates[len(coordinates) // 2] if is_road else first_point(coordinates)
        x, y = anchor
        if not (west <= x <= east and south <= y <= north):
            continue
        key = f"{kind}/{ident}"
        category = "Street" if is_road else "Place"
        # Long roads can have several searchable reference points in the region.
        cell = (round(x / .02), round(y / .02)) if is_road else (round(x / .004), round(y / .004))
        places.setdefault((name.casefold(), category, *cell), [key, name, anchor, category])
        if (is_road and tags.get("highway") == "residential" and key not in tagged
                and not tags.get("barrier")
                and all(tags.get(k, "yes") in ACCESS and k + ":conditional" not in tags for k in VEHICLE_KEYS)
                and not any(k.startswith("parking") and (v in BLOCKED or "conditional" in k)
                            for k, v in tags.items())):
            leads.append([key, name, anchor])
    return sorted(places.values()), sorted(leads)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("graph", "map", "overlay", "overlay_sha", "output"):
        parser.add_argument(name, type=Path if name != "overlay_sha" else str)
    args = parser.parse_args()
    parent = args.output.parent.resolve(strict=True)
    if args.output.exists() or args.output.is_symlink() or subprocess.run(
        ["git", "-C", str(parent), "rev-parse", "--is-inside-work-tree"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False
    ).returncode == 0:
        raise SystemExit("Choose a new output directory outside Git.")
    os.umask(0o077)
    graph = recipe(args.graph / "recipe.txt")
    tiles = args.map / "basemap.pmtiles"
    source = args.graph / "area.osm.pbf"
    crop = sha(source)
    tiles_sha = sha(tiles)
    overlay = json.loads(args.overlay.read_bytes())
    bounds = [float(x) for x in graph["bounds"].split(",")]
    west, south, east, north = bounds
    if not (-180 <= west < east <= 180 and -85 <= south < north <= 85):
        raise SystemExit("Invalid regional bounds.")
    graph_id = (args.graph / "graph.id").read_text().strip()
    if (crop != graph["crop_sha256"] or crop != overlay["sourceSHA256"]
            or sha(args.overlay) != args.overlay_sha or overlay["version"] != 1
            or tiles_sha != (args.map / "BASEMAP_SHA256SUMS").read_text().split()[0]
            or sha(args.graph / "recipe.txt") != graph_id
            or recipe(args.map / "recipe.txt")["source_graph"] != graph_id):
        raise SystemExit("The regional OSM assets do not match the recorded pins.")
    restrictions = overlay.get("restrictions", [])
    datetime.datetime.fromisoformat(overlay["sourceAsOf"])
    osmium = os.environ.get("CURBOS_OSMIUM", "osmium")
    with tempfile.TemporaryDirectory(dir=parent) as scratch:
        scratch = Path(scratch)
        filtered = scratch / "filtered.pbf"
        exported = scratch / "places.geojsonseq"
        subprocess.run([osmium, "tags-filter", str(source), "w/highway=residential,living_street,tertiary,secondary,primary",
                        *PLACE_FILTERS, "-o", str(filtered)], check=True)
        subprocess.run([osmium, "export", str(filtered), "--attributes=type,id", "-f", "geojsonseq",
                        "-o", str(exported)], check=True)
        with exported.open() as stream:
            places, leads = index_rows((json.loads(line.lstrip("\x1e")) for line in stream), bounds,
                                       {row["ref"] for row in [*overlay["records"], *restrictions] if row.get("side")})
        if not (1 <= len(places) <= 80_000 and len(leads) <= 60_000 and len(overlay["records"]) <= 15_000
                and len(restrictions) <= 15_000):
            raise SystemExit("The region exceeds the Lite index budget.")
        pack = scratch / "pack"
        pack.mkdir()
        shutil.copyfile(tiles, pack / "basemap.pmtiles")
        (pack / "parking.json").write_text(json.dumps({
            "version": 1, "region": {"label": "Greater Los Angeles", "bounds": bounds, "timeZone": "America/Los_Angeles"},
            "sourceSHA256": crop, "sourceAsOf": overlay["sourceAsOf"], "records": overlay["records"],
            "places": places, "leads": leads, "restrictions": restrictions,
        }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        if sha(source) != crop or sha(pack / "basemap.pmtiles") != tiles_sha:
            raise SystemExit("The retained source changed during preparation.")
        (pack / "SHA256SUMS").write_text("".join(f"{sha(pack / name)}  {name}\n"
                                               for name in ("basemap.pmtiles", "parking.json")))
        pack.rename(args.output)
        print(f"{len(overlay['records'])} mapped records, {len(places)} place references, {len(leads)} residential leads")


if __name__ == "__main__":
    main()
