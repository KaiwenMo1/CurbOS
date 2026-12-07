"""Capture a bounded LADOT inventory into a new private directory outside Git."""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

ORIGIN = "https://data.lacity.org"
DATASET = "s49e-q6j2"
PAGE_SIZE = 5000
MAX_ROWS = 40000


class RejectRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("unexpected redirect from inventory provider")


def read(path, **parameters):
    url = ORIGIN + path
    if parameters:
        url += "?" + urllib.parse.urlencode(parameters)
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}), RejectRedirects()
    )
    with opener.open(request, timeout=15) as response:
        limit = 2 << 20
        raw = response.read(limit + 1)
        if (
            response.status != 200
            or len(raw) > limit
            or response.headers.get_content_type() != "application/json"
        ):
            raise ValueError("unexpected inventory response")
    return json.loads(raw), raw


def capture(directory):
    parent = directory.parent.resolve(strict=True)
    if (
        not parent.is_dir()
        or parent.stat().st_uid != os.getuid()
        or parent.stat().st_mode & 0o777 != 0o700
    ):
        raise ValueError("select an owner-only private parent directory")
    in_git = subprocess.run(
        ["git", "-C", parent, "rev-parse", "--is-inside-work-tree"],
        capture_output=True,
        check=False,
    )
    if in_git.returncode == 0:
        raise ValueError("retain inventory outside Git")
    target = parent / directory.name
    if not target.name or target.exists() or target.is_symlink():
        raise ValueError("the inventory directory must be new")
    meta_path = "/api/views/" + DATASET
    data_path = "/resource/" + DATASET + ".json"
    meta, _ = read(meta_path)
    if meta.get("id") != DATASET or meta.get("licenseId") != "PUBLIC_DOMAIN":
        raise ValueError("inventory source or license differs from the approved source")
    source_as_of = datetime.fromtimestamp(meta["rowsUpdatedAt"], UTC)
    if source_as_of > datetime.now(UTC):
        raise ValueError("inventory source time is in the future")
    count = int(read(data_path, **{"$select": "count(*) as count"})[0][0]["count"])
    if not 0 < count <= MAX_ROWS:
        raise ValueError("inventory count outside the approved capture bound")
    with tempfile.TemporaryDirectory(prefix=".ladot-", dir=parent) as scratch:
        stage = Path(scratch) / "capture"
        stage.mkdir(mode=0o700)
        pages = []
        for offset in range(0, count, PAGE_SIZE):
            rows, raw = read(
                data_path,
                **{
                    "$select": "spaceid,blockface,metertype,ratetype,raterange,timelimit,latlng",
                    "$order": "spaceid,:id",
                    "$limit": PAGE_SIZE,
                    "$offset": offset,
                },
            )
            if not isinstance(rows, list) or len(rows) != min(
                PAGE_SIZE, count - offset
            ):
                raise ValueError("unexpected inventory page size")
            (stage / f"inventory-page-{offset}.json").write_bytes(raw)
            pages.append(
                {
                    "offset": offset,
                    "count": len(rows),
                    "sha256": hashlib.sha256(raw).hexdigest(),
                }
            )
        current, _ = read(meta_path)
        if (
            current["rowsUpdatedAt"] != meta["rowsUpdatedAt"]
            or current.get("licenseId") != meta["licenseId"]
        ):
            raise ValueError("inventory changed during pagination")
        manifest = {
            "version": 1,
            "kind": "LADOT",
            "retrievedAt": datetime.now(UTC).isoformat(),
            "sourceAsOf": source_as_of.isoformat(),
            "pages": pages,
        }
        raw = (json.dumps(manifest, indent=2) + "\n").encode()
        (stage / "inventory.json").write_bytes(raw)
        # A distinct operator run needs a new directory and receipt.
        stage.rename(target)
    return hashlib.sha256(raw).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory",
        type=Path,
        help="new directory under a private 0700 parent outside Git",
    )
    args = parser.parse_args()
    os.umask(0o077)
    try:
        checksum = capture(args.directory)
    except (OSError, KeyError, TypeError, ValueError) as exc:
        sys.exit(f"Inventory capture failed: {exc}")
    print(checksum)


if __name__ == "__main__":
    main()
