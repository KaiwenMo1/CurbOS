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
