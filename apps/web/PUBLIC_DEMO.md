# Public demo and beta review

## Static site

The real site is live at [Greater LA Lite](https://kaiwenmo1.github.io/CurbOS/). The fictional [synthetic demo](https://kaiwenmo1.github.io/CurbOS/demo/) remains available separately.

The demo uses a fictional street grid, sample destinations and frozen sample reports. The map supports autocomplete, curb and garage layers, adaptive nearby search, sample vacancy filtering, and a parked location saved on this browser. Search uses approximate map distance. Live routing and live parking data are available only through their separately authorized workflows. The manifest supports browser installation where available. Offline operation and installation on a physical device remain unverified.

```sh
npm --prefix apps/web ci
npm --prefix apps/web run build:demo
python3 -m http.server --bind 127.0.0.1 --directory apps/web/dist-demo 4173
```

Open the resulting site, type **Demo Library** and select it. Run `npm --prefix apps/web run test:demo` after installing Playwright Chromium. The smoke test serves the production files under `/CurbOS/`, exercises keyboard selection and verifies that all browser traffic remains under the project's static path.

After independent review and merge, select **GitHub Actions** under **Settings → Pages → Build and deployment → Source**. Run **Public parking demo** on `main` from the Actions tab or run:

```sh
gh workflow run public-demo.yml --ref main --repo KaiwenMo1/CurbOS -f distribution=demo
gh run list --workflow public-demo.yml --repo KaiwenMo1/CurbOS --limit 3
```

The resulting deployment job reports the public URL. Draft PRs produce a downloadable `synthetic-parking-demo` artifact for reviewers. For rollback, disable Pages to withdraw the site immediately, or revert the reviewed change and rerun the workflow on main. [GitHub Pages deployment](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Greater LA Lite

The published Lite build includes a bounded LADOT inventory and last-reported snapshot, with optional historical LADOT permit district boundaries. Only OSM, approved LADOT data and the corresponding ODbL database package are eligible for Pages. The City physical curb and driveway review follows a separate local build.

Lite is a static Greater LA application with an OSM basemap and approved LADOT data. It uses the existing React and MapLibre planner. Search uses nearby place and named-street references in the browser, and orders mapped parking by approximate straight-line distance. Residential leads are road reference points for exploration. Parking legality, occupancy, capacity and arrival availability are unverified. The place index has no comprehensive address or house-number lookup. Select a map point for an exact destination. Directions open in Apple Maps or Google Maps and the parked location stays in this browser.

### Build and verify locally

Use the pinned Node version in `.nvmrc`, Python 3.11 or later, osmium-tool and the exact Greater LA [map and matching parking overlay](PRIVATE_PREVIEW.md#prepare-a-greater-la-map). Use a new owner-controlled pack directory outside Git. Assign the graph directory containing `area.osm.pbf`, map directory, overlay path and recorded overlay SHA-256 before running the recipe. Asset preparation is needed once per source revision. Keep the prepared pack to rebuild the frontend without reprocessing OSM.

```sh
npm --prefix apps/web ci
python3 tools/prepare-lite.py "$OSM_GRAPH_DIR" "$OSM_MAP_DIR" \
  "$OSM_OVERLAY" "$OSM_OVERLAY_SHA256" "$LITE_PACK"
(cd "$LITE_PACK" && sha256sum -c SHA256SUMS)
CURBOS_LITE_DATA_DIR="$LITE_PACK" npm --prefix apps/web run build:lite
cd apps/web
./node_modules/.bin/vite preview --config vite.demo.config.ts --mode lite \
  --base /CurbOS/lite/ --host 127.0.0.1 --port 4181 --strictPort
```

Open [the loopback preview](http://127.0.0.1:4181/CurbOS/lite/) and try Westwood or Santa Monica Pier. Set the static server to handle byte ranges for `data/basemap.pmtiles` and compression for `data/parking.json`. A range request to `/CurbOS/lite/data/basemap.pmtiles` with `Range: bytes=0-126` should return HTTP 206 and 127 bytes. The regional index and basemap remain same-origin. The synthetic demo continues to use `build:demo` with a separate browser storage key. Use `make private-dev` for the full local product.

The December 7 source pack produced 627 mapped curb sides, 6,299 parking facilities, 24,308 named-place or street references and 32,111 residential road reference points. The PMTiles archive is 52.4 MB and the browser index is 4.72 MB before HTTP compression (1.17 MB with gzip). The pack was generated in 4.22 seconds with a peak of about 2.18 GiB RAM on the development machine from already prepared regional assets. These are artifacts and local measurements. Source coverage varies, and none of the counts is an estimate of usable spaces.

### Hosting and release

| Option | Fit for Lite |
| --- | --- |
| GitHub Pages | First choice for this noncommercial release. HTTPS and static hosting are included for public repositories on GitHub Free. The 57.1 MB raw regional pack fits within the 1 GB site limit. Track transfer against the soft 100 GB monthly limit and test byte ranges on the released PMTiles. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Cloudflare Pages and R2 | The PMTiles file exceeds the 25 MiB Pages file limit. R2 Standard includes 10 GB-month of storage, 1 million Class A and 10 million Class B operations monthly on its free tier. Plan production HTTPS object delivery and test CORS and ranges if using a separate hostname. The current build expects a same-origin data path. [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Full OSM Web Beta on Compose | The existing $24/month VM plan supports 2 vCPUs, 4 GiB RAM and 80 GiB disk before extras. Greater LA measured about 1.4 GiB across warm services and about 1.08 GB of runtime assets. The VM is useful when server-side address search and paired OSRM routing are required. [Full beta staging and cost](#host-after-review) |

1. Review the exact Lite checksums, ODbL attribution and corresponding database download. Include the regional crop, exact tagged overlay and browser index, pinned build recipes and the source notice. Explicit release approval is required for these exact files.
2. Use the approved release workflow below to put Lite at the root and the synthetic demo under `demo/`. The workflow installs the ODbL download and exact release receipt under `data/`. Ordinary PR checks build only synthetic assets.
3. Verify the deployed HTTPS route, PMTiles range response, ODbL download, browser autocomplete, meter snapshot label and mobile layout. To withdraw, run the synthetic rollback and remove the source release assets as appropriate. Previously downloaded copies remain outside site control.

OpenStreetMap requires visible attribution and applicable ODbL sharing for derived databases. LADOT's occupancy catalog marks the feed Public Domain and attributes it to LADOT Parking Meters Division–LA ExpressPark. A separate owner-approved static snapshot can reuse the exact SpaceID join and timestamp every report and capture. Label it as a snapshot, show age and missing reports and keep snapshot keys and UI distinct from live vacancy. A later cached feed would use one bounded worker with approved polling, retention and outage handling. The approved historical district projection can be included under CC0. The City physical curb pilot, CDS, private captures and unresolved CURB and CurbIQ data are excluded from the Pages package. [OSM copyright and license](https://www.openstreetmap.org/copyright) · [ODbL terms](https://opendatacommons.org/licenses/odbl/1-0/) · [LADOT occupancy metadata](https://data.lacity.org/api/views/e7h6-4a3e)

### Prepare a dated LADOT snapshot

The official inventory and occupancy catalogs both specify Public Domain. The historical PPD catalog specifies CC0. On Dec. 9, one request per LADOT endpoint from the Pages origin returned HTTP 200 with wildcard CORS. Direct browser polling would multiply requests with visitors and share anonymous throttling pools. A centrally cached API could refresh one bounded capture with credentials kept server-side and explicit outage metadata. Pages uses same-origin snapshots for the first release and sends zero browser calls to LADOT.

Use the retained inventory directory and the SHA-256 of its `inventory.json` receipt. The capture command reuses the private provider parser and exact unique SpaceID joins. It keeps the raw occupancy response outside Git and creates the allowlisted `meters.json` projection. Every report remains historical in Lite, including observations captured a few seconds earlier. Its event time stays separate from the snapshot retrieval time. A missing exact report renders as no coverage. The optional district file is the prepared CC0 projection from the [LADOT district runbook](PRIVATE_PREVIEW.md#daily-launch). OSM sweeping tags can appear as source hints. Lite does not calculate sweeping conflicts from those tags. [City portal terms](https://data.lacity.org/terms-of-use) · [Socrata app tokens and throttling](https://dev.socrata.com/docs/app-tokens) · [Inventory](https://data.lacity.org/api/views/s49e-q6j2) · [Occupancy](https://data.lacity.org/api/views/e7h6-4a3e) · [Historical districts](https://data.lacity.org/api/views/s3st-6nwi)

```sh
(cd backend && go run ./cmd/lite-meters --inventory "$LADOT_INVENTORY" \
  --inventory-sha256 "$LADOT_INVENTORY_SHA256" --bounds=-118.68,33.90,-118.17,34.34 \
  --output "$LADOT_REVIEW")
install -m 600 "$LADOT_REVIEW/meters.json" "$LITE_PACK/meters.json"
# Optional. Use only the pin-reviewed CC0 projection.
install -m 600 "$LADOT_PPD" "$LITE_PACK/permit-districts.json"
(cd "$LITE_PACK" && sha256sum basemap.pmtiles parking.json meters.json permit-districts.json >SHA256SUMS)
```

When omitting PPD, leave the last filename out of the checksum command. Copy the ODbL corresponding-data archive from the reviewed pack, keeping it separate from the LADOT source projection. Review dates and checksums for each selected file.

### Automatic occupancy refresh

Pages can use one optional read-only Go cache. The map, approved inventory and dated fallback stay on Pages. The cache sends only SpaceIDs, original event times, states and the latest check and source timestamps. It joins against one checksum-pinned `meters.json` and retains each exact ID’s latest known observation. Missing IDs and timestamp regressions keep their previous report with confirmation cleared. The latest response checksum identifies the last accepted upstream body. Historic rows keep their event times. Superseded raw bodies are removed from the process-owned spool after a successful projection. After a cache restart the browser starts from the dated Pages fallback until a usable sample arrives. The API does not accept destination, viewport or user location data.

Use a single upstream poller. It checks every two minutes and honors a longer publisher `Retry-After`. Browsers check the shared response every 30 seconds and HTTP clients can cache it for 15 seconds. The interface treats a report as fresh only if the most recent successful poll confirms that exact report, the provider check is recent, and the original event is under five minutes old. The search looks for these reports across its full radius and can surface up to three beyond the original shortlist. An outage or age limit downgrades the last report without changing its event time. CORS from DataLA was verified for bounded individual calls. Shared anonymous throttles and the traffic cost of a provider request per visitor favor the central cache. [Socrata throttling](https://dev.socrata.com/docs/app-tokens) · [DataLA terms](https://data.lacity.org/terms-of-use)

Run the cache from the existing repository with the exact approved snapshot and an explicit site origin:

```sh
(cd backend && go build -trimpath -o /tmp/curbos-lite-occupancy ./cmd/lite-occupancy)
/tmp/curbos-lite-occupancy --meters "$LITE_PACK/meters.json" \
  --sha256 "$LITE_METERS_SHA256" --origin http://127.0.0.1:4195 --listen 127.0.0.1:4196
```

In another terminal, build the loopback preview with `CURBOS_LITE_DATA_DIR="$LITE_PACK"` and `CURBOS_LITE_FEED_URL=http://127.0.0.1:4196/v1/occupancy`. Run the usual Lite preview on port 4195. The default release has the feed URL unset, so Pages works with just the five approved files.

For an eligible Oracle VM, reuse the [OCI Compose setup](#oracle-always-free-arm-candidate). Run the optional cache on IPv4 loopback with `--origin https://kaiwenmo1.github.io`. If publishing the cache, use the owner's HTTPS hostname and the existing Caddy installation to reverse proxy only `/v1/occupancy` to port 4188. Set an optional `CURBOS_LADOT_APP_TOKEN` server-side through the service manager. Keep PostGIS and OSRM on loopback. On Render Free, use one Go web service with build command `cd backend && go build -trimpath -o ../lite-occupancy ./cmd/lite-occupancy`. Fetch the approved static `meters.json` into the service's temporary filesystem during start and run the same command with its recorded SHA-256 and `--listen "0.0.0.0:$PORT"`. Use `/v1/occupancy` for the HTTP check. Render supplies HTTPS. Idle sleep and an ephemeral filesystem make the retained Pages snapshot essential during wake-up and restart. [Render Free](https://render.com/docs/free)

After the chosen endpoint is approved and verified, set the repository Actions variable `CURBOS_LITE_FEED_URL` to its HTTPS `/v1/occupancy` URL. Dispatch the approved Lite package once to enable that exact origin in the site's CSP. Reports refresh independently afterward. To turn off future refresh requests, clear the variable and dispatch the approved package again. If the cache goes offline before that, the application retains its last reports and dated fallback.

Local HTTPS verification used the exact released inventory and the production site origin. The Go process peaked at 22,568 KiB RSS and averaged 0.016% of one CPU core over a 125-second interval that crossed an upstream poll. A 3,240-report body was 264,662 bytes uncompressed and 27,721 bytes on the wire through Caddy gzip. At one refresh every 30 seconds, that body is about 3.33 MB per continuously open tab-hour with gzip, before headers. Restart acquired a new valid poll. The proxy returned HTTP 403 for an unrelated origin. These are loopback measurements. Hosted service performance and public cache availability remain unverified.

### Publish approved files to GitHub Pages

After independent scope review and an owner approval that names the exact files, create `lite-release.json` outside Git. Use version `1`, distribution `PUBLIC_LITE`, the responsible owner as `approvedBy` and an RFC3339 `approvedAt`. Set `assets` to the exact filename-to-SHA-256 mapping for `basemap.pmtiles`, `parking.json`, `meters.json`, `greater-la-lite-corresponding-data.tar.gz` and, if approved, `permit-districts.json`. This is an operator record checked against exact bytes. It relies on the operator and review for the identity and scope of permission.

1. Select **GitHub Actions** in repository **Settings → Pages**. Restrict the `github-pages` environment to main and configure an owner reviewer if available for the repository plan.
2. After approval, publish a same-repository release with a tag such as `curbos-lite-20261209`. Attach only the listed files and the receipt. Do not attach the City pilot, raw meter pages or private workspaces.
3. On main, run **Public parking demo** with `distribution=lite`, the release tag and the output of `sha256sum lite-release.json` without the filename. The workflow verifies every exact pin before upload. Equivalent commands from the repository are below.

```sh
gh workflow run public-demo.yml --ref main -f distribution=lite \
  -f release_tag=curbos-lite-20261209 -f receipt_sha256="$LITE_RECEIPT_SHA256"
gh run list --workflow public-demo.yml --limit 2
```

Probe the root and `/demo/` before sharing. Download the receipt and ODbL archive, compare the approved checksums, use an HTTP Range request for `data/basemap.pmtiles`, and check desktop and mobile meter search. Use `gh workflow run public-demo.yml --ref main -f distribution=demo` to restore the separately tested demo at the root. The owner approved manifest `1827e7275c62a60d0efa26c139b6d92c31c093950a499ddb881ab86b479c58fe` on December 9. [The exact release](https://github.com/KaiwenMo1/CurbOS/releases/tag/curbos-lite-20261209) deployed from `efbb7a91ce952f94461561ba72ccea19a38fe439`. The [Pages workflow](https://github.com/KaiwenMo1/CurbOS/actions/runs/48246253314) verified the hashes before publishing. Desktop and mobile Chromium, the separate demo, the complete public asset hashes and PMTiles byte ranges passed. The published root uses the dated snapshot while the optional cache remains in review.

### Review the Westwood City geometry locally

Run `python3 tools/westwood-curb-pilot.py "$WESTWOOD_REVIEW"` into a new private directory outside Git. The exact bounding envelope is `[-118.4515, 34.0545, -118.4445, 34.0615]`. The City Bureau of Engineering inventory traced six-inch curb strip polygons and driveway polygons from 2014 LARIAC imagery in 2017. It states it has not been maintained since. The pilot preserves the returned polygons and source IDs. PostGIS found all 387 polygons valid. In the sample, 78 curb polygons were within one metre of a mapped driveway. This proximity is a geometry QA measurement. Neither their age nor geometry supports capacity, current physical condition or legal claims. The layer rights text allows access and visual display with a warranty disclaimer. Confirm exact rights for downstream derivatives and redistribution with BOE. The LADOT Red Curb program area is excluded as a curb-geometry source. [BOE layers and methods](https://services5.arcgis.com/7nsPwEMP38bSkCjy/arcgis/rest/services/Sidewalks_Mapped_Areas/FeatureServer) · [BOE item terms](https://www.arcgis.com/home/item.html?id=10854b6040a74950abeab5502c69fe77) · [NavigateLA Curbs](https://maps.lacity.org/arcgis/rest/services/Mapping/NavigateLA/MapServer/324)

Make a separate review copy of the Lite pack, add `curb-review.geojson`, append that file's SHA-256 to `SHA256SUMS`, and use the following local mode from the repository. Public mode refuses any pack that contains the City review file.

```sh
cd apps/web
CURBOS_LITE_DATA_DIR="$LITE_REVIEW_PACK" ./node_modules/.bin/vite build --config vite.demo.config.ts --mode lite-review
./node_modules/.bin/vite preview --config vite.demo.config.ts --mode lite-review \
  --base /CurbOS/ --host 127.0.0.1 --port 4185 --strictPort
```

Center the map near longitude −118.4474 and latitude 34.0584 to compare the City curb strips and driveway polygons. An owner-only eight-target worksheet samples actual curb and driveway pairs within one metre from this envelope. Each target carries both feature IDs, a representative map link and fields for dated imagery, paint, signs, a confirmed street side and a reviewer. The distance is an inspection aid. In the eight pairs, a private PostGIS pass found eight positive clips of an original curb boundary within 0.30 metres of its mapped driveway polygon. The derived geometry can include both edges of a six-inch strip. It supplies driveway-adjacency inspection leads. The source polygons, clips and worksheet carry no verified restrictions, paint, current condition or street-side findings. Field-check which side the geometry physically represents and whether modern imagery shows changes. A later exploration segment can be clipped at driveway mouths and corners after those bindings and reuse rights are verified. Keep City geometry, any derived leads and legal evidence distinct.

For Mapillary, the documented web export requires login. Export traffic signs for the same envelope from the map data tab, separately from point features. First review parking and prohibition signs, passenger and commercial loading signs, visible painted curbs and driveway edges in ten dated images. Traffic sign detections supply candidates. Paint and driveway classification need image review or a separately verified model, plus examples for shadows, occlusion and faded paint. Bind to the City curb only after reviewing the approach view and side. Retain the image ID, contributor, capture time, attribution, classification, geometry side and unresolved cases. Imagery is CC BY-SA per Mapillary guidance, and export of derived map data also follows Mapillary terms. Westwood image and sign extraction remains unrun pending a permitted export. Ask the [BOE GIS and Mapping Division](https://engineering.lacity.gov/about-us/divisions/gis-and-mapping) for written reuse terms for item `10854b6040a74950abeab5502c69fe77`, layers 3 and 4. Request confirmation that the source permits extracting curb segments, subtracting driveway and corner approaches, combining the result with OSM, and sharing the derived geometry. Ask for required attribution and any LARIAC restrictions. Keep the retained source and the dated independent street-side checks linked to each candidate. [Map data export](https://help.mapillary.com/hc/en-us/articles/4407521157138-Downloading-map-data-via-the-Mapillary-web-app) · [Image attribution and license](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data)

## OSM Web Beta

The first real-data staging build uses only the exact dated Greater LA OSM projection, basemap, geocoder and two OSRM profiles. It runs the same React map and Go/PostGIS search against a disposable database with a limited search login. It has an anonymous read-only HTTP surface under `/beta`. Search and routes use bounded JSON POSTs and return no-store responses. Static hashed files are immutable, and tile slices cache for one minute. The beta caps search operations at 12 concurrent and 360 per minute across the instance. The existing result, radius, request-body and timeout bounds still apply. Sample reports, the private LADOT worker and inventory, CDS, permit overlays, raw private assets and all `/private` endpoints are outside this build. The beta retains no user coordinates or sensor observations. OSRM request logging is off. [Regional pack and attribution](PRIVATE_PREVIEW.md#prepare-a-greater-la-map)

### Stage locally

Create a new mode-0600 configuration outside Git. Use the matching artifacts from a single regional build and its pinned parking overlay.

```bash
CURBOS_BETA_ORIGIN=http://127.0.0.1:4177
CURBOS_PRIVATE_MAP_DIR="/path/to/verified/region-map"
CURBOS_OSRM_GRAPHS_DIR="/path/to/verified/region-graphs"
CURBOS_PRIVATE_GEOCODER="/path/to/verified/open-geocode"
CURBOS_PRIVATE_OSM="/path/to/verified/osm-overlay.json"
CURBOS_PRIVATE_OSM_SHA256="<recorded overlay SHA-256>"
```

Then run:

```bash
make bootstrap
env -u CURBOS_LADOT_APP_TOKEN CURBOS_PRIVATE_CONFIG=/path/to/beta.env make private-dev
curl --fail -H 'X-CurbOS-Private-Search: 1' http://127.0.0.1:4177/beta/ready
```

Culver City City Hall has mapped OSM curb sides for a real-data smoke test. An optional local HTTPS proxy can use `CURBOS_BETA_ORIGIN=https://localhost:4443` with Caddy's `tls internal`. Verify the certificate using the local Caddy CA and leave the application bound to IPv4 loopback.

### Host after review

A single regular DigitalOcean Basic VM with 2 vCPUs, 4 GiB RAM and 80 GiB SSD lists at $24/month. Weekly backups add $4.80 at the published rate, before taxes and domain registration. The measured larger private workload used roughly 1.4 GiB for services with about 1.08 GB of runtime map and routing assets. Build the regional pack off-host. The 4 GiB size leaves headroom for the host and low traffic. Sustained CPU and connection load remain staging checks. Railway gives managed HTTPS and private networking. Assuming 2 GB average RAM, 0.3 vCPU, 10 GB volume and 20 GB egress, the published container rates imply about $28.50/month. Those are planning inputs. The Compose host reuses the tested topology. [DigitalOcean regular pricing](https://www.digitalocean.com/pricing/droplets) · [Railway pricing](https://docs.railway.com/pricing/plans) · [Measured Greater LA services](../../docs/context/DEVELOPMENT_STATUS.md#greater-la-private-coverage-review)

1. Approve the budget and the exact ODbL distribution, including attribution and a public HTTPS download of the corresponding regional database and overlay or the complete inputs and modifications required by the license. Keep the release download on a documented static path. Private CDS, LADOT and unresolved third-party inputs stay out of the distribution.
2. Provision the VM after approval, install the [pinned tools](../../docs/codex/DEVELOPMENT_RUNBOOK.md#prerequisites), set DNS and permit HTTPS, HTTP for certificate issuance and restricted administrative SSH. Keep PostGIS and OSRM published only on IPv4 loopback. Copy the approved immutable artifacts and check their hashes before starting. Do not transfer the ordinary private workspace.
3. Set `CURBOS_BETA_ORIGIN` to the canonical HTTPS origin and provide `CURBOS_BETA_RELEASE_FILE` with a mode-0600 owner record. The record records an operator decision. The app checks configured identity and artifact hashes and relies on the authorized operator for rights verification.

```json
{
  "origin": "https://beta.example.org",
  "scope": "OSM_ONLY",
  "license": "ODbL-1.0",
  "approvedBy": "<authorized owner>",
  "approvedAt": "<RFC3339 approval time>",
  "crop": "<crop_sha256 from graph recipe>",
  "overlay": "<approved overlay SHA-256>",
  "tiles": "<SHA-256 from BASEMAP_SHA256SUMS>",
  "graph": "<graph.id>",
  "databaseDownload": "https://beta.example.org/data/greater-la-osm.tar.gz"
}
```

4. Start the same launcher under a dedicated service account and process supervisor with the approved config. Configure Caddy with a site block for the real hostname and `reverse_proxy 127.0.0.1:4177`. Keep the default absence of HTTP access logging. Use a separate static download path or host for the approved OSM package. Check the live certificate, download and license, then probe `/beta/ready` with the header above and exercise search and routing over HTTPS. Verify that the ordinary private path, meter path and foreign-origin POSTs are denied.
5. To withdraw, disable the site at Caddy first, then stop the launcher. Search and route responses have no cache, regional map ranges may live in a browser cache for up to 60 seconds, and lawful downloaded packages can persist independently. Roll back by restoring the previous approved artifact set, receipt and application SHA before re-enabling the proxy.

A future LADOT release needs exact public-serving approval and its own reviewed retention settings. It can reuse one existing centralized poller with expiry-aware projections and batched pruning. This beta has zero observation retention because it reads and collects no observations. Full-stay legal claims, residential probabilities and independent legal releases remain outside the beta.

### Oracle Always Free ARM candidate

Oracle currently documents 1,500 A1 OCPU-hours and 9,000 GB-hours monthly for Always Free tenancies. One 2 OCPU, 12 GB ARM VM fits. The account also includes 200 GB of qualifying block storage in the home region, with a minimum 47 GB boot volume. The measured Greater LA warm services need about 1.4 GiB and runtime data about 1.08 GB. Build artifacts ahead of time or allow extra build headroom. Capacity in the home region is uncertain, and Oracle can reclaim idle free instances. Pages remains independent of this VM. [Oracle Always Free limits and idle policy](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

| Component | ARM evidence and setup |
| --- | --- |
| PostgreSQL/PostGIS | The current application Compose digest provides AMD64 only. Use the optional OCI Dockerfile and Compose override, with signed PGDG 17.12 and PostGIS 3.7.0 packages. Use a new beta database. Restore any approved portable data from a logical dump if needed. |
| OSRM | The pinned 6.0.0 OCI index includes a Linux ARM64 image. Rebuild the car and foot graphs on ARM from the matched OSM crop. Both existing regional graphs passed initialization under the pinned ARM64 runtime in Docker emulation. Native route performance remains unverified. |
| Go and Node | Use the Linux ARM64 archives at the versions in `.go-version` and `.nvmrc`. The search command and snapshot tool cross-compiled. Run the pinned npm and Go checks natively before public serving. |
| Open-geocode | Version 1.1.1 provides an official `aarch64-unknown-linux-musl` archive. Its checksum and executable startup under emulation passed. Build the index from the same crop. Existing index portability remains unverified. |

1. The owner signs up at [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/), completes identity and card verification and keeps the account on Free Tier. Choose the home region carefully. In **Compute → Instances → Create Instance**, select an Always Free-eligible Ampere `VM.Standard.A1.Flex`, 2 OCPUs, 12 GB and an ARM64 Ubuntu image. Use an eligible boot volume. If quota or host capacity blocks the shape, try another availability domain in the same region or wait.
2. Add the owner's SSH public key. Permit TCP 22 from the owner's IP and 80/443 for the intended public HTTPS site only. Keep PostgreSQL, OSRM and the application ports on IPv4 loopback. Install Docker Engine and Compose and the pinned [CurbOS tools](../../docs/codex/DEVELOPMENT_RUNBOOK.md#prerequisites) using ARM builds.
3. Clone the reviewed code, verify the approved region source and rebuild both routing profiles and geocode index using the [regional preparation recipe](PRIVATE_PREVIEW.md#prepare-a-greater-la-map). Build the optional native image with `docker build -f infra/oci-postgis.Dockerfile -t curbos/oci-postgis:pg17.12-postgis3.7.0 infra`.
4. Follow the ordinary OSM Web Beta staging procedure above with `CURBOS_OCI_POSTGIS=1` in its separate config and launch using `make private-dev`. Verify the health result, both route profiles, autocomplete and the private-route denial. Follow the existing host procedure for TLS, scope approval and withdrawal before exposing the VM. Local ARM emulation passed PostGIS initialization and a spatial query. Native OCI execution and capacity remain unverified.

Render Free has 512 MB per web instance, sleeps after 15 idle minutes, can take about one minute to wake and offers an expiring 30-day free PostgreSQL instance. This is a possible small HTTP cache with bounded fetches and stale-on-error behavior. Those limits preclude the measured full stack on a single free service. [Render Free limits](https://render.com/docs/free) · [Render instance resources](https://render.com/pricing) · [OSRM pinned registry](https://github.com/project-osrm/osrm-backend/pkgs/container/osrm-backend) · [Open-geocode v1.1.1](https://github.com/open-geocode-rs/open-geocode/releases/tag/v1.1.1)

## Software and source licenses

The repository is public and currently has no project-wide license. The checked history lists two contributor identities and no prior root license commit. That inspection cannot establish copyright ownership for every contribution. A license proposal requires owner confirmation of contribution rights and preservation of third-party notices, including the bundled OFL font licenses. The demo assets are fictional. Future OSM extracts require ODbL attribution and applicable derived-database terms. LADOT, CDS, permit districts and CURB inputs each have separate terms and release approvals. [Comparison and upstream credits](../../docs/context/DEVELOPMENT_STATUS.md#reuse-first-parking-pilot) · [OpenStreetMap copyright](https://www.openstreetmap.org/copyright)
