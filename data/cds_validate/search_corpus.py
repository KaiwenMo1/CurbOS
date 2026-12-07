"""Derive one private destination-search corpus from a verified CDS package."""

import argparse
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
from data.cds_validate.integrity import _ndjson
from data.cds_validate.quality import Evidence

_MAX_ROWS = 25_000
_MAX_BYTES = 32 * 1024 * 1024


def component(parent, entry):
    size, sha = entry["byte_size"], entry["sha256"]
    if not 0 < size <= 128 * 1024 * 1024:
        raise CaptureError("CORPUS_SOURCE_SIZE")
    raw = files.read_input(parent, entry["relative_path"], limit=size)
    if len(raw) != size or digest(raw) != sha:
        raise CaptureError("CORPUS_SOURCE_DIGEST")
    value = parse_json(raw, "CORPUS_SOURCE_JSON")
    role = entry["role"]
    if (
        not isinstance(value, dict)
        or not isinstance(value.get("data"), list)
        or len(value["data"]) != 1
        or not isinstance(value["data"][0], dict)
        or not isinstance(value["data"][0].get(role), list)
    ):
        raise CaptureError("CORPUS_SOURCE_SHAPE")
    return value["data"][0][role]


def derive(
    input_dir,
    validation_dir,
    report_sha,
    area_id,
    expected_count,
    selected,
    attribution,
):
    with files.root(files.absolute(input_dir), private=True) as parent:
        manifest = load_manifest(files.read_input(parent, "manifest.json", limit=65536))
        capture_sha, batch = identity(manifest)
        entries = {item["role"]: item for item in manifest["components"]}
        if (
            set(entries) != {"areas", "zones", "policies"}
            or entries["zones"]["source_crs"] is not None
        ):
            raise CaptureError("CORPUS_EXPECTED_UNDECLARED_CRS")
        data = {role: component(parent, item) for role, item in entries.items()}
    if area_id is None:
        members = {stage._uuid(zone.get("curb_zone_id")) for zone in data["zones"]}
        if (
            None in members
            or len(members) != len(data["zones"])
            or len(members) != expected_count
            or not 0 < len(members) <= _MAX_ROWS
        ):
            raise CaptureError("CORPUS_SOURCE_ZONE_IDENTITY")
        title = "Downtown Los Angeles source snapshot"
    else:
        area_matches = [
            a for a in data["areas"] if stage._uuid(a.get("curb_area_id")) == area_id
        ]
        if len(area_matches) != 1:
            raise CaptureError("CORPUS_AREA_IDENTITY")
        area = area_matches[0]
        title = area["name"]
        members = {stage._uuid(value) for value in area["curb_zone_ids"]}
        reciprocal = {
            stage._uuid(zone.get("curb_zone_id"))
            for zone in data["zones"]
            if area_id in map(stage._uuid, zone.get("curb_area_ids") or [])
        }
        if (
            None in members
            or len(members) != len(area["curb_zone_ids"])
            or len(members) != expected_count
            or members != reciprocal
            or not 0 < len(members) <= _MAX_ROWS
        ):
            raise CaptureError("CORPUS_AREA_MEMBERSHIP")
    wanted = set(selected) if selected else members
    if len(selected) != len(set(selected)) or not wanted <= members:
        raise CaptureError("CORPUS_SAMPLE_MEMBERSHIP")

    with files.root(files.absolute(validation_dir), private=True) as parent:
        report_bytes = files.read_input(parent, "report.json", limit=1024 * 1024)
        if digest(report_bytes) != report_sha:
            raise CaptureError("CORPUS_REPORT_DIGEST")
        report = parse_json(report_bytes, "CORPUS_REPORT_JSON")
        lineage = report["lineage"]
        if (
            report["public_eligible"] is not False
            or lineage["capture_manifest_sha256"] != capture_sha
            or lineage["batch_id"] != str(batch)
            or any(
                lineage["artifacts"][role]["sha256"] != item["sha256"]
                or lineage["artifacts"][role]["byte_size"] != item["byte_size"]
                for role, item in entries.items()
            )
        ):
            raise CaptureError("CORPUS_REPORT_LINEAGE")
        zones = {}
        for evidence in _ndjson(
            parent, "evidence.ndjson", report["output_files"]["evidence.ndjson"]
        ):
            row = evidence["stage_record"]
            key = evidence["source_id"]
            if row["role"] != "zones" or key not in wanted:
                continue
            index = row["source_index"]
            payload = row["payload"]
            if (
                key in zones
                or not 0 <= index < len(data["zones"])
                or payload != data["zones"][index]
                or row["source_artifact_sha256"] != entries["zones"]["sha256"]
                or evidence["artifact_id"]
                != lineage["artifacts"]["zones"]["artifact_id"]
            ):
                raise CaptureError("CORPUS_ZONE_LINEAGE")
            original = Evidence(row, key, set(evidence["reason_codes"]))
            if (
                original.disposition != evidence["disposition"]
                or "SOURCE_CRS_UNDECLARED" not in original.reasons
            ):
                raise CaptureError("CORPUS_QA_LINEAGE")
            # Original QA already ran PostGIS topology checks on these exact
            # source coordinates. The display hypothesis removes only the CRS gap.
            conditional = Evidence(
                row, key, original.reasons - {"SOURCE_CRS_UNDECLARED"}
            )
            if (
                original.disposition == "EXCLUDED"
                and conditional.disposition != "EXCLUDED"
            ):
                raise CaptureError("CORPUS_EXCLUSION_CHANGED")
            road = (payload.get("location_references") or {}).get("ref_id")
            geometry = payload.get("geometry")
            policies = payload.get("curb_policy_ids")
            zones[key] = {
                "id": key,
                "geometry": (
                    {"type": geometry["type"], "coordinates": geometry["coordinates"]}
                    if conditional.disposition != "EXCLUDED"
                    else None
                ),
                "street": payload.get("street_name") or "Unreported street",
                "side": payload.get("street_side") or "UNKNOWN",
                "roadReference": str(road) if road is not None else None,
                "sourceIndex": index,
                "policyIds": [
                    policy for value in policies if (policy := stage._uuid(value))
                ]
                if isinstance(policies, list)
                else [],
                "policyStatus": row["policy_ref_status"],
                "policyParseStatus": row["policy_parse_status"],
                "qa": conditional.disposition,
                "originalQA": original.disposition,
                "reasons": sorted(conditional.reasons),
                "originalReasons": sorted(original.reasons),
            }
    if set(zones) != wanted:
        raise CaptureError("CORPUS_MISSING_ZONE_EVIDENCE")
    return {
        "version": 1,
        "kind": "REAL_SOURCE",
        **({"areaId": area_id} if area_id else {"datasetWide": True}),
        "title": title,
        "publisher": manifest["publisher_key"],
        "attribution": attribution,
        "batchId": str(batch),
        "reportSHA256": report_sha,
        "artifacts": [
            {
                "role": role,
                "id": lineage["artifacts"][role]["artifact_id"],
                "sha256": entry["sha256"],
                "sourceAsOf": entry["source_as_of"],
                "reference": entry["original_source_uri"],
            }
            for role, entry in entries.items()
        ],
        "zones": [zones[key] for key in sorted(zones)],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True)
    parser.add_argument("--validation", required=True)
    parser.add_argument("--report-sha256", required=True)
    coverage = parser.add_mutually_exclusive_group(required=True)
    coverage.add_argument("--area-id")
    coverage.add_argument("--full-source", action="store_true")
    parser.add_argument("--expected-zone-count", type=int, required=True)
    parser.add_argument("--zone", action="append", default=[])
    parser.add_argument("--attribution", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        corpus = derive(
            args.input,
            args.validation,
            args.report_sha256,
            args.area_id,
            args.expected_zone_count,
            args.zone,
            args.attribution,
        )
        encoded = canonical(corpus)
        if len(encoded) > _MAX_BYTES:
            raise CaptureError("CORPUS_OUTPUT_SIZE")
        output = files.absolute(args.output)
        with files.root(output.parent, private=True) as parent:
            with files.lock(parent, f".{output.name}.lock"):
                files.retain(
                    parent, output.name, encoded, (digest(encoded), len(encoded))
                )
    except CaptureError as error:
        parser.exit(1, f"Private corpus refused ({error.code}).\n")
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.exit(1, f"Private corpus refused ({type(error).__name__}).\n")
    print(f"Prepared {len(corpus['zones'])} private Zones · SHA-256 {digest(encoded)}")


if __name__ == "__main__":
    main()
