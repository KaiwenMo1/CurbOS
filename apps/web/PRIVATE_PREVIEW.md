# Private curb evidence preview

From the repository root, with the pinned Node and npm versions and dependencies installed:

```sh
npm --prefix apps/web ci
npm --prefix apps/web run private-preview
```

Open the exact `http://127.0.0.1:<port>` printed in the terminal. Choose **Open a private bundle** and select the authorized GeoJSON file from the private pilot folder. Select a line on the map or use the **Source segment** dropdown. **Clear** and page reload discard the loaded bundle. Stop the launcher with Ctrl+C.

The launcher builds the separate React entry in memory and serves only its generated assets on IPv4 loopback. It needs no database, basemap, API configuration, external network requests or credentials. The default web entry and production build do not load the preview. The page keeps user-selected files in memory and has no upload or storage endpoint. The source map uses MapLibre on an offline background. The source attribution and provenance remain visible in the page.

## Bundle contract

A version 1 GeoJSON `FeatureCollection` contains `metadata` and `features`. It is limited to 256 KiB, 1–64 unique Zones, and a 0.25° bounding envelope. Each Zone is a two-dimensional LineString with 2–512 finite points and at least two distinct points. The metadata identifies the source, published citation, conditional CRS evidence, original QA report SHA-256 and the artifact provenance for Zones, Policies and optional Areas. See the [validator](src/private-preview/bundle.ts) for field names.

For the seven-Zone pilot, the scoped offline export checks the retained raw component hashes, validation evidence digest and original Zone rows before packaging. The browser validates shape and bounds and presents the carried provenance. It has no access to the raw snapshots or authority to verify custody on its own. Keep the bundle and screenshots in the private pilot folder. Use synthetic fixtures in the repository and CI.

Map colors and the selector represent structural QA under the conditional CRS assumption. The detail shows the original disposition and reasons separately. Reference integrity, field-verified curb placement and legal eligibility have separate evidence requirements. Legality, occupancy and availability display `UNKNOWN`.

## Private destination search

Use the pinned toolchains and Docker Desktop with WSL integration. From the repo root, run against the owner-approved derived corpus and its recorded SHA-256:

```sh
npm --prefix apps/web ci
bash tools/private-search.sh "$CURBOS_PRIVATE_CORPUS" "$CURBOS_PRIVATE_CORPUS_SHA256"
```

Open the printed `127.0.0.1` URL, select a journey, choose **Pick on map** and click the map, or enter longitude and latitude. The optional stay in minutes is carried as context. Select **Search this destination**, then pick a returned line or result for evidence and provenance. **Open evidence file** opens the diagnostic file picker. Stop with Ctrl+C to remove the disposable PostGIS container and volume.

The launcher uses the existing Compose database image with a fresh project, a separate login, and temporary indexed geometry. The Go HTTP handler listens on an owner-only Unix socket. Its browser routes are confined to the loopback launcher, require the private request header, and check the origin for search submissions. The deployed API has no reference to that handler. A changed corpus requires restarting the launcher with its exact new SHA-256.

Going Home starts at 100 m and stops by 600 m. Going Out starts at 200 m and stops by 1,000 m. Both double the radius until reaching 20 candidates or the radius ceiling and return at most 50. Override defaults after the corpus and digest arguments with `-home-initial`, `-home-max`, `-out-initial`, `-out-max`, `-factor`, `-target` and `-cap`. Counts refer to unique searchable source Zones at each radius. Each step is measured against the same snapshot. The final candidates are sorted by spheroidal point-to-line distance with Zone ID ties. Distances describe geography. The stay does not supply legal, cost, fit, occupancy or arrival-availability evidence.

The map opens with a bounded overview of up to 200 eligible lines. Search covers the full authorized derived corpus, up to 4,096 Zones and 16 MiB on disk. Potential Discovery contains structurally accepted Zones. Incomplete, geometrically usable records are distinctly marked. Quarantined records remain in the source QA and are excluded from both the search results and overview. The preview keeps the original evidence dispositions beside their conditional CRS84 interpretations.

### Rebuild an authorized corpus

Use the existing private capture virtual environment and its retained input and validation folders. Supply the exact validation report SHA-256, source Area UUID and expected reciprocal membership count from the private approval record. Repeat `--zone` to prepare a regression subset. Keep the read-only derived file in a mode-0700 directory outside Git. The exporter verifies the three component hashes and the retained evidence before writing.

```sh
"$CURBOS_PRIVATE_PYTHON" -m data.cds_validate.search_corpus \
  --input "$CURBOS_PRIVATE_INPUT" --validation "$CURBOS_PRIVATE_VALIDATION" \
  --report-sha256 "$CURBOS_PRIVATE_REPORT_SHA256" \
  --area-id "$CURBOS_PRIVATE_AREA_ID" --expected-zone-count "$CURBOS_PRIVATE_AREA_COUNT" \
  --attribution "$CURBOS_PRIVATE_ATTRIBUTION" --output "$CURBOS_PRIVATE_CORPUS"
```

The printed digest is the search snapshot pin. Keep launch arguments, real corpus, screenshots and measurements out of commits. `make e2e-test` exercises the same launcher using a separate disposable synthetic database and corpus.
