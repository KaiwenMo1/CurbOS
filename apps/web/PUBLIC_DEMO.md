# Public demo and beta review

## Static site

The synthetic site is live at [kaiwenmo1.github.io/CurbOS](https://kaiwenmo1.github.io/CurbOS/).

The demo uses a fictional street grid, sample destinations and frozen sample reports. The map supports autocomplete, curb and garage layers, adaptive nearby search, sample vacancy filtering, and a parked location saved on this browser. Search uses approximate map distance. Live routing and live parking data are available only through their separately authorized workflows. The manifest supports browser installation where available. Offline operation and installation on a physical device remain unverified.

```sh
npm --prefix apps/web ci
npm --prefix apps/web run build:demo
python3 -m http.server --bind 127.0.0.1 --directory apps/web/dist-demo 4173
```

Open the resulting site, type **Demo Library** and select it. Run `npm --prefix apps/web run test:demo` after installing Playwright Chromium. The smoke test serves the production files under `/CurbOS/`, exercises keyboard selection and verifies that all browser traffic remains under the project's static path.

After independent review and merge, select **GitHub Actions** under **Settings → Pages → Build and deployment → Source**. Run **Public parking demo** on `main` from the Actions tab or run:

```sh
gh workflow run public-demo.yml --ref main --repo KaiwenMo1/CurbOS
gh run list --workflow public-demo.yml --repo KaiwenMo1/CurbOS --limit 3
```

The resulting deployment job reports the public URL. Draft PRs produce a downloadable `synthetic-parking-demo` artifact for reviewers. For rollback, disable Pages to withdraw the site immediately, or revert the reviewed change and rerun the workflow on main. [GitHub Pages deployment](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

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

## Software and source licenses

The repository is public and currently has no project-wide license. The checked history lists two contributor identities and no prior root license commit. That inspection cannot establish copyright ownership for every contribution. A license proposal requires owner confirmation of contribution rights and preservation of third-party notices, including the bundled OFL font licenses. The demo assets are fictional. Future OSM extracts require ODbL attribution and applicable derived-database terms. LADOT, CDS, permit districts and CURB inputs each have separate terms and release approvals. [Comparison and upstream credits](../../docs/context/DEVELOPMENT_STATUS.md#reuse-first-parking-pilot) · [OpenStreetMap copyright](https://www.openstreetmap.org/copyright)
