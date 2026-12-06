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

## Add local routing

The local pilot downloaded the [BBBike Los Angeles PBF](https://download.bbbike.org/osm/bbbike/LosAngeles/LosAngeles.osm.pbf) on 2026-12-06. The PBF header records OSM replication as of 2026-12-05 00:00 UTC. The download matched the publisher checksum. The exact SHA-256 of the retained PBF is `e469db294144fa8bfd039a49cd0cff36d39e85b081b280ff806f91721af27e85`. This endpoint is refreshed. Rebuilding that snapshot requires the retained bytes. [BBBike checksum list](https://download.bbbike.org/osm/bbbike/LosAngeles/CHECKSUM.txt)

OSM data are © OpenStreetMap contributors under ODbL 1.0. Keep the graph and derived route artifacts local and carry attribution in the preview. Use the verified extract for local processing under the owner-approved routing scope. The graph has a separate source clock and provides no legal evidence. [OpenStreetMap license and attribution](https://www.openstreetmap.org/copyright)

The preparation tool uses Osmium 1.16.0 with `complete_ways` to crop the static public envelope `-118.2875,34.025,-118.2125,34.078`. This 5.2 MB clip covers the Historic Core and local approaches from nearby streets. Route coverage outside the clip is limited. The official OSRM v6.0.0 image is pinned to manifest digest `sha256:729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564`. Each stock profile is extracted, partitioned, and customized separately with MLD. The graph recipe records the cropped input hash and the car and foot Lua hashes. Each profile is tagged with the graph recipe SHA-256 and its mode. Launch verifies the generated file checksums. [Preparation command](../../tools/private-osrm-prepare.sh) · [Pinned Compose overlay](../../infra/private-osrm.compose.yaml)

From the repository root, use an existing private mode-0700 directory outside Git. Run graph preparation once per exact snapshot, then reuse the output.

```sh
bash tools/private-osrm-prepare.sh "$OSM_PBF" "$OSM_PBF_SHA256" "$PRIVATE_OSRM_GRAPHS"
CURBOS_OSRM_GRAPHS_DIR="$PRIVATE_OSRM_GRAPHS" \
  bash tools/private-search.sh "$CURBOS_PRIVATE_CORPUS" "$CURBOS_PRIVATE_CORPUS_SHA256"
```

A system `osmium` or an isolated executable provided via `CURBOS_OSMIUM` works. The Docker graph mounts are read-only. The services use random IPv4 loopback ports on a separate Compose network, with request logging disabled. Go checks the expected graph and profile on successful response and allows only loopback OSRM origins. The browser uses the same private search origin. Ctrl+C removes the containers and temporary PostGIS data and retains the reusable graphs. Omit `CURBOS_OSRM_GRAPHS_DIR` for geographic-only search.

If Docker reassigns a routing port after a container restart, the affected leg stays `UNKNOWN`. Stop and relaunch the private workspace to discover the new ports. The retained graph files can be reused.

Pick or enter a destination and optional origin. The **Departure from origin** input is explicitly UTC. Table estimates are bounded to 16 candidates per request, 35 m snapping and a per-profile deadline. Driving runs from origin to candidate. Walking runs from candidate to the final destination. Select a candidate to fetch full route lines. The UI keeps geographic point-to-line distance, the along-line midpoint anchor, each snapped position and its displacement separate. A failed leg remains `UNKNOWN`. Successful legs are static graph estimates. Estimated parking starts at departure plus driving time, and the supplied stay begins then. Walking is separate. Physical curb access and legal eligibility remain unverified.
