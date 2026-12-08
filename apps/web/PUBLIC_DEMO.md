# Public demo and beta review

## Static site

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

## Real-data beta gate

The first eligible beta is read-only Discovery. Its API must have its own allowlisted operations and read role restricted to public-eligible projections. Connect it to a separate beta database and check the released artifact, current rights, attribution and scope. Require withdrawal to remove public visibility, including caches, while retaining the evidence history. Keep the private Unix socket, upload endpoints, sample APIs, local asset paths and owner records outside the deployment. No source-to-law inference or numerical availability forecasts belong in this release.

Use one centrally scheduled LADOT worker, conditional polling where the provider supports it, existing transaction-based updates and HTTP cache lifetimes bounded by observation expiry and release eligibility. Configure small per-IP and global traffic budgets, bounded radius and response size, request and SQL deadlines, and no logging of submitted locations. Restrict DB networking to service-to-service connections, manage credentials with platform secrets, terminate HTTPS at the edge and keep only the approved rolling observation window. Check service readiness and separately surface feed reachability and observation age. Exercise backup/restore, rights withdrawal, rollback to a prior permitted release and certificate renewal on staging before public exposure. The existing private CLI and server are not deployment entry points.

Railway is usage-priced, with private service networking, HTTPS and deployment rollback. Example arithmetic at its posted rates is roughly $34/month for 2.5 GB average RAM, 0.3 vCPU average, 10 GB volume and 20 GB egress, before taxes and backups. Those are scenario inputs, with no load-measurement claim. Account volume limits may require a different plan. A small Docker Compose VPS gives predictable fixed capacity and makes reuse of the two pinned OSRM profiles straightforward. The owner must operate upgrades, HTTPS, backups and alerting. Compare a concrete quote only after memory, CPU, storage and egress are measured for the regional workload. Neither plan has been provisioned. [Railway pricing](https://docs.railway.com/pricing/plans) · [Example cloud VPS plans](https://www.hetzner.com/cloud/)

## Software and source licenses

The repository is public and currently has no project-wide license. The checked history lists two contributor identities and no prior root license commit. That inspection cannot establish copyright ownership for every contribution. A license proposal requires owner confirmation of contribution rights and preservation of third-party notices, including the bundled OFL font licenses. The demo assets are fictional. Future OSM extracts require ODbL attribution and applicable derived-database terms. LADOT, CDS, permit districts and CURB inputs each have separate terms and release approvals. [Comparison and upstream credits](../../docs/context/DEVELOPMENT_STATUS.md#reuse-first-parking-pilot) · [OpenStreetMap copyright](https://www.openstreetmap.org/copyright)
