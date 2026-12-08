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

Open the printed `127.0.0.1` URL and select a journey. With the local map and geocoder configured, type a street address or place name and choose a suggestion. The map centers on the selected destination. Use **Pick on map** or expand **Enter coordinates manually** for a direct point. Select **Search this destination**, then choose a candidate for route estimates or open its evidence details. **Evidence inspector** opens the separate diagnostic file picker. Stop with Ctrl+C to remove the disposable PostGIS container and volume.

The launcher uses the existing Compose database image with a fresh project, a separate login, and temporary indexed geometry. The Go HTTP handler listens on an owner-only Unix socket. Its browser routes are confined to the loopback launcher, require the private request header, and check the origin for search submissions. The deployed API has no reference to that handler. A changed corpus requires restarting the launcher with its exact new SHA-256.

Going Home starts at 100 m and stops by 600 m. Going Out starts at 200 m and stops by 1,000 m. Both double the radius until reaching 20 candidates or the radius ceiling and return at most 50. Override defaults after the corpus and digest arguments with `-home-initial`, `-home-max`, `-out-initial`, `-out-max`, `-factor`, `-target` and `-cap`. Counts refer to unique searchable source Zones at each radius. Each step is measured against the same snapshot. The final candidates are sorted by spheroidal point-to-line distance with Zone ID ties. Distances describe geography. The stay does not supply legal, cost, fit, occupancy or arrival-availability evidence.

The map opens with a bounded overview of up to 200 eligible lines. Search covers the full authorized derived corpus, up to 25,000 Zones and 32 MiB on disk for the expanded scope. Potential Discovery contains structurally accepted Zones. Incomplete, geometrically usable records are distinctly marked. Quarantined records remain in the source QA and are excluded from both the search results and overview. The preview keeps the original evidence dispositions beside their conditional CRS84 interpretations.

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

Pick or enter a destination and optional origin. **Leave now** uses the backend time for each new search. Optional **Scheduled time (Los Angeles)** uses the Los Angeles clock, offers both occurrences during a fall-back hour, and requires a valid time during the spring clock change. The response pins the UTC instant through route selection and ranking. **Any duration** leaves the requested stay and end unspecified. With an origin, estimated parking starts at departure plus the modeled drive. Without an origin, the requested time is the intended curb arrival. A specific stay sets the estimated end where arrival is known.

Table estimates are bounded to 16 candidates per request, 35 m snapping and a per-profile deadline. Driving runs from origin to candidate. Walking runs from candidate to the final destination. Select a candidate to fetch full route lines. The UI keeps geographic distance, the source point or along-line midpoint, each snapped position and its displacement separate. A failed leg remains `UNKNOWN`. Successful legs are static graph estimates. Physical curb access and legal eligibility remain unverified.

## Downtown basemap and address search

The private map and search index reuse the checked OSM crop from the routing preparation. Tilemaker v3.2.0 builds a PMTiles archive using its OpenMapTiles profile in a network-disabled container. MapLibre draws buildings, road names and selected POIs with the existing bundled font. The preview serves byte ranges from the verified local archive. No tile server or remote font host is needed. [Tilemaker](https://github.com/systemed/tilemaker) · [PMTiles](https://docs.protomaps.com/pmtiles/)

Open-geocode v1.1.1 runs a single regional autocomplete service over a local pack built from that same crop. Photon supports a local autocomplete service but would require a separate import and embedded search index. Pelias would require a larger setup. Open-geocode is newer and was selected for this bounded pilot after testing its PBF import, address and POI results. At runtime the private adapter calls only the configured IPv4 loopback origin. Each query is posted same-origin, then adapted to a maximum of six OSM suggestions. There is no public geocoder fallback. Approximate matches remain marked. Map and search coverage end with the retained source crop, and OSM coverage varies by address. [Open-geocode release](https://github.com/open-geocode-rs/open-geocode/releases/tag/v1.1.1) · [Photon deployment](https://github.com/komoot/photon/blob/master/docs/usage.md) · [Pelias setup](https://github.com/pelias/documentation/blob/master/pelias_from_scratch.md)

From the repository root, prepare once in an existing private mode-0700 directory outside Git. These download commands are for Linux x86-64. Verify the published digest for any other release asset. Graph preparation is described above. The pack builder may fetch one public, versioned parser training asset during preparation. It verifies the asset against its pinned checksum. The only map and search data supplied for this pilot come from the verified PBF. No entered address, private corpus, search coordinate or telemetry is sent during preparation or serving.

```bash
export PRIVATE_MAP_DIR="$PRIVATE_OSRM_GRAPHS/../downtown-map"
tool_dir="$(mktemp -d "$(dirname "$PRIVATE_MAP_DIR")/geocoder-tools.XXXXXXXX")"
release=open-geocode-x86_64-unknown-linux-musl
curl --fail --location -o "$tool_dir/$release.tar.xz" \
  "https://github.com/open-geocode-rs/open-geocode/releases/download/v1.1.1/$release.tar.xz"
printf '%s  %s\n' 5e16027bba5e792b56a5337843f7769475ec942220c9b95be50cf369797e14b8 \
  "$tool_dir/$release.tar.xz" | sha256sum --check
tar -xf "$tool_dir/$release.tar.xz" -C "$tool_dir"
export PRIVATE_GEOCODER="$tool_dir/$release/open-geocode"
bash tools/private-map-prepare.sh "$PRIVATE_OSRM_GRAPHS" "$PRIVATE_GEOCODER" "$PRIVATE_MAP_DIR"
```

Run the geocoder in a terminal with runtime logging disabled. Loopback port 2322 must be free. The installed executable and prepared index can be reused for future runs.

```bash
RUST_LOG=off "$PRIVATE_GEOCODER" serve --pack "$PRIVATE_MAP_DIR/geocoder" \
  --bind 127.0.0.1:2322 --lookup-timeout-ms 700 --max-concurrent-lookups 4
```

Run the workspace in a second terminal with the same map directory. These variables are local operator configuration. Use the original approved corpus SHA-256.

```bash
CURBOS_PRIVATE_MAP_DIR="$PRIVATE_MAP_DIR" \
CURBOS_GEOCODER_ORIGIN=http://127.0.0.1:2322 \
CURBOS_OSRM_GRAPHS_DIR="$PRIVATE_OSRM_GRAPHS" \
  bash tools/private-search.sh "$CURBOS_PRIVATE_CORPUS" "$CURBOS_PRIVATE_CORPUS_SHA256"
```

The workspace reports local autocomplete failure and keeps point picking and manual coordinates available. Omit `CURBOS_GEOCODER_ORIGIN` to disable address search and `CURBOS_PRIVATE_MAP_DIR` to use the source-line fallback. Ctrl+C in each terminal stops its process. Browser geolocation was evaluated and remains disabled. Loopback is eligible for browser permission prompts, but OS positioning providers can use their own networks, and this pilot cannot verify that flow as local-only. Both users' locations can be entered by address, coordinates or map point.

## Compare nearby curb segments

Choose **Rank candidates** in the private planner. A changed sort reruns the bounded search at the pinned trip time and clears the previous selection. After choosing a result, the planner draws the pinned routes and shows the selected candidate's evidence. The cards show geographic distance to the source point or line, static route metrics, and curb arrival context and parking end when the inputs support them.

| Sort | Ordering within each evidence group |
| --- | --- |
| Balanced | Lower weighted minutes first. Going Home defaults to 30% driving and 70% walking. Going Out defaults to 50% each. Apply the weights to the driving and walking durations in minutes. |
| Shortest walk | Shorter route distance on the walking profile first. |
| Fastest drive | Shorter duration on the driving profile first. |
| Nearest geographically | Shorter PostGIS distance from destination to the original line or meter point first. This works without OSRM. |

With no origin, Balanced and Fastest drive use walking duration and indicate the change. Shortest walk and Nearest geographically keep their stated criteria. Missing metrics needed by the selected criterion leave a candidate unranked within its original evidence group. Scored ties use the source-qualified identifier. The UI promotes freshly reported vacancies within each compatible evidence group. All real results retain unknown legal eligibility. The default weights are provisional product choices.

Use the same loopback launch commands above. An operator can tune Balanced by appending `-home-drive-weight` and `-out-drive-weight` values from 1 to 99 after the corpus and SHA-256. Walking gets the remaining percentage.

```bash
CURBOS_PRIVATE_MAP_DIR="$PRIVATE_MAP_DIR" \
CURBOS_GEOCODER_ORIGIN=http://127.0.0.1:2322 \
CURBOS_OSRM_GRAPHS_DIR="$PRIVATE_OSRM_GRAPHS" \
  bash tools/private-search.sh "$CURBOS_PRIVATE_CORPUS" "$CURBOS_PRIVATE_CORPUS_SHA256" \
  -home-drive-weight 30 -out-drive-weight 50
```

With a limited graph or geocoder extent, some route or address results will be unavailable. Static routing has no live traffic. OSRM restarts that change the assigned port require a workspace relaunch. The operator selects the loopback geocoder and prepares its pack from the checksummed crop. The adapter checks the local origin and response, while the OSRM path additionally verifies the graph and profile identities on responses.

## Live LADOT meter occupancy

The private workspace shows the latest valid LADOT reports by exact `spaceid` over the local map. The default map hides spaces without a known vacant or occupied report. MapLibre groups points at wider zooms and reveals individual meters as you zoom in. Choose a meter to inspect its observation age, source-listed price and time limit, and route when available. No observation is assigned to a CDS Zone. [Measured feed and coverage audit](../../docs/milestones/M5_A_LADOT_FEED_AUDIT.md)

### One-time preparation

Use pinned Go and Node plus Docker Compose, the OSM tooling described above and a private mode-0700 parent directory outside Git. For a new owner-authorized inventory capture, the command below retains up to eight pages of the official resource, checks the publisher's update time and Public Domain metadata, and prints the manifest SHA-256. The directory must be new.

```bash
python3 tools/private-meter-inventory.py "$PRIVATE_ROOT/ladot-inventory"
sha256sum "$PRIVATE_ROOT/ladot-inventory/inventory.json"
```

Reuse the already authorized private capture, validation directory and report SHA-256 if available. The dataset-wide export checks the complete Zone set and SHA-pinned validation inputs. Preserve the publisher attribution on the derived artifact.

```bash
python3 -m data.cds_validate.search_corpus --input "$PRIVATE_CAPTURE" \
  --validation "$PRIVATE_VALIDATION" --report-sha256 "$PRIVATE_REPORT_SHA256" \
  --full-source --expected-zone-count 22794 --attribution "$CDS_ATTRIBUTION" \
  --output "$PRIVATE_ROOT/dtla-full.json"
bash tools/private-osrm-prepare.sh "$APPROVED_LA_PBF" "$APPROVED_LA_PBF_SHA256" \
  "$PRIVATE_ROOT/la-central-graphs" -118.475,34.011,-118.202,34.126
bash tools/private-map-prepare.sh "$PRIVATE_ROOT/la-central-graphs" "$PRIVATE_GEOCODER" "$PRIVATE_ROOT/la-central-map"
```

### Daily launch

From the primary checkout on current main, use:

```bash
cd /mnt/d/wsl-projects/curbos
make private-dev
```

Run `make bootstrap` once with the pinned Node/npm toolchain if frontend dependencies are absent. Open the fresh loopback URL printed by the command. The terminal and page display the checkout's full build commit, with an annotation when the working tree has edits. The sibling review worktree is for draft testing with a separate workspace.

Daily launch uses IPv4 loopback port 4174 so browser-local saved parking survives restarts. For a simultaneous review session use a distinct `CURBOS_PRIVATE_WEB_PORT` in its private config. The demo keeps its ephemeral port. The same browser profile and loopback address are needed to recover a save.

The launcher reads a trusted, owner-only shell file at `${XDG_CONFIG_HOME:-$HOME/.config}/curbos/private-dev.env`. The current owner workspace is already configured. A new operator can create the directory outside Git and save this template with permissions `0600`, replacing the paths and digests with the recorded values for approved assets. `CURBOS_PRIVATE_CONFIG` selects an alternate owner-only file for isolated tests.

```bash
CURBOS_PRIVATE_CORPUS="/path/to/approved/dtla-full.json"
CURBOS_PRIVATE_CORPUS_SHA256="<recorded corpus sha256>"
CURBOS_PRIVATE_WORKSPACE_DIR="/path/to/existing/daily-meter-workspace"
CURBOS_PRIVATE_MAP_DIR="/path/to/approved/la-central-map"
CURBOS_OSRM_GRAPHS_DIR="/path/to/approved/la-central-graphs"
CURBOS_PRIVATE_METER_INVENTORY="/path/to/approved/ladot-inventory"
CURBOS_PRIVATE_METER_SHA256="<recorded inventory sha256>"
CURBOS_PRIVATE_GEOCODER="/path/to/pinned/open-geocode"
```

The launcher verifies the local autocomplete endpoint on port 2322 and starts the pinned geocoder from the configured map pack when a compatible service is unavailable. It leaves an existing service running. Address matches are limited to the local pack and keep their address, street, POI and approximate labels. The input stays editable and provides a retry when the local service is temporarily unavailable. Coordinate and map selection remain available. The launcher checks the database, OSRM car and foot, geocoder, Go search API, frontend, and the worker's first recorded LADOT check. A ready service can have limited data coverage. OSRM downtime leaves geographic search available. Ctrl+C stops launcher-owned processes and containers and keeps the configured private database volume.

Open the exact printed IPv4 loopback URL. The server worker polls the fixed LADOT HTTPS endpoint no more often than once per minute. The pilot freshness threshold defaults to 300 seconds. Set `CURBOS_PRIVATE_METER_FRESH_SECONDS` to 60–900 or `CURBOS_PRIVATE_METER_POLL_INTERVAL` to a Go duration from `60s` to `15m` before launch. The poller backs off on failures and honors `Retry-After`. If needed, provide `CURBOS_LADOT_APP_TOKEN` with a secure local environment mechanism. Browser requests reach only the loopback application. The server sends no user destination, coordinates or private CDS records to LADOT.

Green marks last-reported vacancy and red marks last-reported occupancy. The marks fade with age. **Fresh only** uses the five-minute threshold with the default configuration. The API evaluates freshness at query time, and the browser ages its retained snapshot even if a later refresh fails. The state only describes the source report for one meter space. Actual availability and legal eligibility at arrival remain unknown.

Destination search applies the same adaptive radius to the authorized LADOT meter points and CDS curb lines. Source counts describe nearby inventory and segments separately. Their physical overlap is unknown. The default shortlist is capped at 50, shares capacity when both sources match, and gives unused capacity to the other source. Fresh vacancies are preferred for meter selection into that shortlist. Select a meter from the results or map for route geometry. The route uses the selected SpaceID, inventory digest, graph identity and search time.

**All parking locations** includes stale, unknown and occupied locations. **Recently reported vacant** runs a meter-only search for fresh vacancy evidence. The radius grows until it finds the configured target of fresh reports or reaches the journey limit. Fresh meter candidates can use the full routing cap while the nearby meter and curb counts still describe the final radius. Switching modes restarts the search using the pinned trip time. Refreshes keep map and list badges aligned, expire old evidence and update the full-radius totals. A new search can pick up vacancies outside the pinned shortlist. The viewport loads meter points independently, and the source-line overview displays at most 200 lines.

**Parking**, **Curbs**, **Sweeping**, and **Garages** control the map layers independently of destination searches. The known-report projection is clipped to the approved Central LA extent and bounded by the pinned inventory size. It does not truncate to 500. **All locations** in the search controls retains neighboring inventory spaces with no report. Search radius and routing budgets are separate from map coverage. These views refresh from private PostgreSQL. Only the existing worker polls LADOT.

The desktop planner makes the map the main surface. On mobile, open the bottom sheet for results and close it to explore. Use the trip settings beside Search for origin, scheduling, duration, sort and map-point or coordinate entry. Selecting a reported location opens a compact card. Use its route action after a trip search or Details for full evidence. The Diagnostics dialog also holds provider checks, the full attribution, hashes, release, route and ranking evidence, search-radius steps, and the optional all-ages historical layer.

Expand **Filters** on the shortlist for source-listed price, parking type, historical permit district hints and known sweeping overlaps. **Fresh only** runs the existing adaptive vacancy-only search. The map retains its own exploration layers. The permit polygon outline reflects the validated historical district snapshot. The plan can use supported source-listed maximum stays and sweeping conflicts to order options. Missing or unsupported restrictions supply no positive eligibility evidence.

After selecting a point, use **I parked here** to save it on this browser. The saved point uses the meter coordinate, route anchor or mapped reference from the selected record. Use **Walk back** and tap your walking start for the local OSRM foot route. The saved card can show the next supported sweeping window for a mapped curb. **Calendar reminder** downloads one event for that window without including the saved coordinates. Use **Clear car** to remove the browser entry.

Stop the workspace with Ctrl+C. The default disposable mode removes its private database and volume. The daily launcher reuses the configured owner-only workspace and inventory pin.

The launcher creates that directory with mode 0700 if it is absent and its parent exists. The directory holds a local Compose identity and owner-only credentials. Keep it together with the corresponding Docker volume, and run one launcher per workspace. Persistent mode keeps the private volume while stopping the containers. It preserves earlier poll receipts, observations, and exact source and import timestamps. Every launch resets the active inventory pointer and provider check. The worker validates and activates the requested pin, and a new check establishes provider status. Freshness continues to use the source event clock. Existing disposable sessions and raw files without a database receipt cannot seed the persistent workspace. To start clean, choose a new workspace directory or omit the variable for a disposable run. Raw HTTP responses are deduplicated by SHA-256, stored owner-only under the private inventory directory, and retained across sessions. At the sampled size of roughly 300 KB, a different response every minute would use up to roughly 440 MB per day. The pilot has no retention scheduler or continuous-service guarantee. Reserve space for the intended run, keep the evidence with the private receipt, and stop the worker if storage or provider conditions change. To roll back the slice locally, omit both meter configuration variables and use the ordinary private search launch. Ordinary Goose migrations and public routes are separate.

`make meter-test` uses a disposable private database and no live API. It exercises pinning, mixed and meter-only radius search, departure defaults, selected routes, deduplication, out-of-order handling, conflicting reports, freshness and privileges. `make e2e-test` keeps the ordinary production-shaped browser path and private search regression coverage.


### Source-backed curb and facility overlay

Run `make setup-live` once after provisioning the existing private config, authorized LADOT and CDS artifacts, and local graph. It uses the configured graph crop and its checksum from `SHA256SUMS`, then stores a versioned owner-only overlay and a separate config sidecar. Install Python and osmium-tool or point `CURBOS_OSMIUM` at a compatible local executable. For an extract without a replication timestamp, provide the original recorded `CURBOS_OSM_SOURCE_AS_OF`. Restart `make private-dev` to load the result.

OSM road geometry stays at its mapped centerline. Left and right are attributes of the original directed way. Mapped facilities use a source point or an exterior boundary reference. In both cases, physical access and parking rules require verification. The overlay preserves raw source tags and pins the OSM checksum with the search corpus. Counts for LADOT, CDS, OSM sides and facilities describe separate source records with possible overlap.

OSM-tagged street cleaning gets a separate orange line. The source condition remains available when common weekly daytime windows can be interpreted. The preview can show the next such window in Los Angeles time and check an explicit planned stay against it using the estimated curb arrival. Unhandled exceptions and ambiguous hours stay as source text. Treat these partial warnings as leads and follow posted signs. An absent warning supplies no legal evidence.

### LADOT permit district hints

`make setup-live` also prepares the optional LADOT PPD boundary snapshot. It retains the original GeoJSON, publisher metadata, checksum and a receipt outside Git alongside the owner-only `private-dev.env.ppd` sidecar. `make private-dev` loads the pinned data into the existing private PostGIS search. The browser makes no request to the publisher. Existing local setup remains usable if the publisher download fails. To replay copies acquired from the exact publisher endpoints, use `python3 tools/prepare-private-ppd.py "$CURBOS_PRIVATE_CONFIG" districts.geojson metadata.json`.

The export for `s3st-6nwi` is credited to LADOT under CC0 1.0. Its publisher row clock is August 13, 2015. The verified export contained 155 polygons or multipart features across 154 districts, including two features for district 38. PostGIS excluded the self-intersecting district 84 feature. The hint indicates intersection with a historical district boundary. Postings determine where and when a permit restriction applies. An absent hint does not establish unrestricted parking. [Catalog, license and export](https://catalog.data.gov/dataset/ladot_ppd) · [Publisher row metadata](https://data.lacity.org/api/views/s3st-6nwi)

### Publisher confirmation for sweeping and municipal facilities

The City GeoHub welcomes downloading and combining open data and using it in new applications. That supports examining the published sources. The exact items used by CURB and the municipal lots layer do not supply a confirmed dataset-specific reuse grant for this integration. Keep their data out of the distributed app pending confirmation. [GeoHub open-data statement](https://geohub.lacity.org/) · [Sweeping item](https://www.arcgis.com/sharing/rest/content/items/0e16fa641a0846a3ae29bffb150314dc?f=pjson) · [Centerline item](https://www.arcgis.com/sharing/rest/content/items/d3cd48afaacd4913b923fd98c6591276?f=pjson) · [City Owned Parking Lots layer](https://maps.lacity.org/lahub/rest/services/LADOT/MapServer/2)

Request to send to `mayor.opendata@lacity.org` and the relevant StreetsLA, Bureau of Engineering and LADOT publishers:

> Please confirm the applicable data terms, attribution and any restrictions for Posted Street Sweeping Routes item `0e16fa641a0846a3ae29bffb150314dc` layer 0, Streets (Centerline) item `d3cd48afaacd4913b923fd98c6591276` layer 36, and City Owned Parking Lots service `LADOT/MapServer/2`. May we download and retain immutable snapshots for private engineering research, display relevant records in a local parking map, and redistribute original or derived data and screenshots publicly? Do the same terms cover derived street-side mappings in CURB’s Los Angeles artifact at commit `f859082c78b8c55c210f2b7b80040351ad624856`, or should we rebuild from the City’s data? Please identify any required attribution, applicable current layers and fields, and published update dates.

### Availability coverage diagnostic

Use the same private pinned LADOT inventory with the standalone Go profiler. It reuses the occupancy worker's bounded HTTP adapter and parser. It needs no database and writes JSON Lines containing aggregate counts and digests. Keep the inventory and results outside Git.

```bash
cd backend
go run ./cmd/private-meter-profile \
  -inventory-dir "$PRIVATE_METER_DIR" -inventory-sha256 "$PRIVATE_METER_SHA256" \
  -count 2 -interval 1m
```

Use repeatable `-snapshot "RFC3339=PATH"` arguments in retrieval order to replay preserved live-feed responses without network requests. Add up to 64 distinct `-track-space SPACE_ID` flags to compare the same exact inventory IDs across runs. The optional `trackedSpaces` object records the original event time and state for each ID or JSON `null` if the sample has no usable unique observation. Keep tracked outputs private. Age bins are disjoint. Counts of recent events and comparable state changes describe observed activity. Candidate circles approximate geographic distance and are independent of route caps. Successful profiles include the newest usable source event time. The diagnostic aborts on failed or throttled requests. The worker reports sanitized DNS, TCP, TLS, HTTP timeouts/status, response validation or database import errors. Its direct connection uses a three-second dial and ten-second HTTP budget. Socrata publishes shared tokenless throttling and optional app tokens, with no verified fixed tokenless allowance for this pilot. [Socrata token and throttling policy](https://dev.socrata.com/docs/app-tokens.html)

**Fresh only** uses the existing threshold. **Recent reports** gives the freshest vacancies the strongest green. Diagnostics can also open the all-ages historical map. Both modes show separate search-radius and loaded-viewport counts. Radius counts are computed before candidate caps. Viewport counts are limited to loaded points. Select a meter to see the original source timestamp and age at last refresh. The last-reported layer leaves vacancy-only search governed by freshness. A missing exact observation gives no sensor coverage for that sample. The provider status is the private worker's latest HTTP and import check, which can succeed with an unchanged response. Predictions are unavailable in this preview. Meter details show the source-reported rate and time limit separately from charging hours. The public inventory provides no operating windows, so the charging schedule is unknown. [Feasibility and measurements](../../docs/milestones/M5_AVAILABILITY_FEASIBILITY.md)

## Prepare a Greater LA map

CurbOS reads the map extent from the checksum-verified graph recipe when the matching basemap is configured. The extent covers Santa Monica, Venice, Westwood, Culver City, Beverly Hills, Hollywood, Downtown, LAX and a substantial part of the San Fernando Valley. The bounding rectangle is an extraction area, and whole ways may extend past it. Meter Explorer coverage, LADOT data and reviewed rule scope each have their own definitions.

Prepare the expanded files in a separate owner-only directory outside Git. Use the pinned open-geocode executable described above. The dated Geofabrik snapshot below was checked against the publisher checksum and recorded SHA-256.

```bash
# Set PRIVATE_GEOCODER to your verified open-geocode binary first.
umask 077
region="$(mktemp -d "$HOME/curbos-greater-la.XXXXXXXX")"
pbf="$region/socal-261207.osm.pbf"
curl --proto '=https' --fail --show-error --location \
  -o "$pbf" https://download.geofabrik.de/north-america/us/california/socal/socal-261207.osm.pbf
pin=f08e9784c89d8deca71e73d866d9db233566fd05a07aad6f62a2374d9dc93b56
printf '%s  %s\n' "$pin" "$pbf" | sha256sum --check
bash tools/private-osrm-prepare.sh "$pbf" "$pin" "$region/graphs" '-118.68,33.90,-118.17,34.34'
bash tools/private-map-prepare.sh "$region/graphs" "$PRIVATE_GEOCODER" "$region/map"
```

After successful builds, add the new `CURBOS_OSRM_GRAPHS_DIR` and `CURBOS_PRIVATE_MAP_DIR` to a separate mode-0600 review configuration, set `CURBOS_PRIVATE_GEOCODER` to the same pinned executable, and add `CURBOS_OSM_SOURCE_AS_OF=2026-12-07T21:21:35Z` for the dated source. Use a separate workspace and web port during review. Set `CURBOS_GEOCODER_ORIGIN=http://127.0.0.1:2326` if the daily Central LA geocoder already uses port 2322. This lets the review launcher start the new pack without reusing the Central LA service. Run `CURBOS_PRIVATE_CONFIG=/path/to/review.env make setup-live` to build the OSM parking overlay and `CURBOS_PRIVATE_CONFIG=/path/to/review.env make private-dev` to launch. Restore the previous paired map and graph configuration and matching overlay to roll back. [Geofabrik Southern California](https://download.geofabrik.de/north-america/us/california/socal/) · [OpenStreetMap attribution and license](https://www.openstreetmap.org/copyright)

The reviewed crop measured 144,314,242 bytes. The prior extractor output contained 627 tagged curb sides and 6,299 facility references in 1,052,371 bytes, with 2.80 seconds wall time and 2.14 GiB peak RSS as reported by GNU time. Bounds and labels describe OSM coverage and tagged features. In separate illustrative bounding rectangles, Santa Monica had 3 curb sides and 151 facility references, Venice 11 and 114, and the San Fernando Valley sample 96 and 1,086. Road-side position, entrance, access, vacancy and legal applicability require independent evidence. The recovered WSL build produced both OSRM profiles and the paired map and geocoder. Preparation cost, tested neighborhoods, and separate parking coverage are recorded in the [development status](../../docs/context/DEVELOPMENT_STATUS.md#greater-la-private-coverage-review).
