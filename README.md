# CurbOS

**Make a parking plan before you leave.** Explore mapped curbs, meter reports and facility fallbacks around your destination, with walking and driving estimates when a local routing graph is available.

[![CI](https://github.com/KaiwenMo1/CurbOS/actions/workflows/ci.yml/badge.svg)](https://github.com/KaiwenMo1/CurbOS/actions/workflows/ci.yml)

<!-- Synthetic screenshot generated from the documented demo. -->
![The CurbOS planner showing synthetic parking alternatives and a selected map location](docs/context/media/parking-demo.png)

## Try the demo

Use Linux or WSL2 with a running local Docker Compose engine, GNU Make, Go and Node/npm. The pinned toolchains are in the [developer runbook](docs/codex/DEVELOPMENT_RUNBOOK.md#prerequisites).

```bash
git clone https://github.com/KaiwenMo1/CurbOS.git
cd CurbOS
make demo
```

Open the printed loopback URL, search **Demo Library**, and choose a starting location or backup. The launcher prepares the repository's synthetic fixture and an isolated PostGIS database. The demo uses synthetic addresses and geometry and geographic distances. It uses no owner files, provider credentials, live feed or OSRM graph. Ctrl+C stops the demo.

## What it does

- **Going Home** searches for mapped parking sides and includes a separate facility fallback. The plan can favor a source-tagged residential curb or a reported no-fee curb where the source provides that information.
- **Going Out** uses current source vacancy evidence when available, with an alternative based on the same bounded search and route estimates. Leave now and Any duration are the defaults.
- **Recent reports** show the original observation ages. The strongest green marks reports under five minutes. Lighter green marks older vacancy reports in the default 30-minute display window. Fresh only keeps the existing strict search cutoff.
- **Real parking rules** remain unverified. Source-reported rates, permit hints and restrictions are evidence to inspect. Full-stay legal evaluation is available for reviewed synthetic fixtures. Arrival predictions and public real-data serving remain gated.

## Private real-data workspace

For a workspace already provisioned with authorized LADOT, CDS and regional map inputs:

```bash
make setup-live
make private-dev
```

Setup verifies the retained OSM crop from the configured OSRM graph and prepares a separate pinned overlay. It requires Python and `osmium-tool`. First-time municipal acquisition, local map and graph preparation, and permissions still follow the [private workspace runbook](apps/web/PRIVATE_PREVIEW.md#daily-launch).

The retained Central LA OSM crop added **322 tagged curb sides and 2,076 mapped facility records** to private search. These are source features. Coverage varies sharply by neighborhood and the app makes no legal, availability or capacity claim from map tags. [Comparative measurements and implementation](docs/context/DEVELOPMENT_STATUS.md#reuse-first-parking-pilot)

```mermaid
flowchart LR
  Sources[Local OSM, CDS and LADOT evidence] --> DB[(Private PostGIS)]
  DB --> API[Go search and ranking]
  API <--> Router[Optional local OSRM]
  API --> UI[React and MapLibre planner]
```

## Development and credits

- [Developer runbook](docs/codex/DEVELOPMENT_RUNBOOK.md) · [Project context](docs/context/MASTER_PROJECT_CONTEXT.md) · [Decision register](docs/architecture/DECISION_REGISTER.md)
- Map and search evidence includes [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright), [LADOT live occupancy](https://data.lacity.org/d/e7h6-4a3e), and the [LADOT Code the Curb distribution](https://rosap.ntl.bts.gov/view/dot/94217). Dataset terms and source attribution apply independently. The repository does not currently include a software license file.
- [Find Parking](https://github.com/BrandonSkar/find-parking), [Open Parking Map](https://github.com/jakecoppinger/open-parking-map), [sfpark](https://github.com/huguesb/sfpark), [Parkadelphia](https://github.com/laurenancona/parkadelphia), and [CurbWatch LA](https://curbwatch.la/) informed this comparison. Their source code was not copied.

## Local PostgreSQL and PostGIS

See [database setup and operations](docs/codex/DEVELOPMENT_RUNBOOK.md#local-postgresql-and-postgis).
