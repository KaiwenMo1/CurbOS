# M5-A LADOT feed evidence

Measured 2026-12-06 in America/New_York, with timestamped evidence below in UTC. The project owner approved local analysis, disposable database ingestion and loopback-only display of the official LADOT inventory and live occupancy, and all 22,794 retained Downtown Los Angeles CDS source Zones. Preserve the raw files, acquisition receipts and browser evidence in the private workspace. D5 real legal review and real public publication remain blocked.

## Source feasibility

| Source | Measured result and scope |
| --- | --- |
| LADOT live meter occupancy, `e7h6-4a3e` | HTTPS metadata and bounded tokenless responses returned HTTP 200. The source reports meter-space identifier `spaceid`, UTC `eventtime` in a timezone-less wire string, and `occupancystate`. The observed state values were `VACANT`, `OCCUPIED` and `UNKNOWN`. The feed has no coordinates. [Publisher catalog](https://data.lacity.org/d/e7h6-4a3e) |
| LADOT metered inventory and policies, `s49e-q6j2` | HTTPS metadata and eight ordered resource pages returned HTTP 200. `spaceid` identifies the meter/space and `latlng` provides the source location. Descriptive rate and time-limit strings can differ from actual posted conditions. [Publisher catalog](https://data.lacity.org/d/s49e-q6j2) |
| LADOT historical meter occupancy, `cj8s-ivry` | HTTP 200. The tabular resource and count query returned zero rows. The catalog offered monthly attachments through September 2026 at the check. The attachments are outside this live pilot and were not downloaded or assessed. [Publisher catalog](https://data.lacity.org/d/cj8s-ivry) |

The live and inventory catalogs identify their license as Public Domain. Credit LADOT Parking Meters Division and LA Express Park. The City states that updates and warranties vary by dataset. Keep authorization tied to the checked sources and private use. Tokenless reads worked. Provider throttling can vary, and no quota or service level was measured. A Socrata application token is optional and is used only as a provider request header. The audit used ordered pagination with inventory row count and update-time checks, and verified the single live response against an independent count. [City Open Data terms](https://data.lacity.org/terms-of-use) · [LADOT data guide](https://laexpresspark-wp.azurewebsites.net/la-city-open-data/) · [Socrata tokens](https://dev.socrata.com/docs/app-tokens.html) · [Socrata paging](https://dev.socrata.com/docs/paging.html)

## Measured source coverage

- At **2026-12-07 04:47:44 UTC**, the live dataset returned 3,508 rows and 3,508 distinct IDs. Last-reported counts were 1,483 vacant, 1,812 occupied and 213 unknown. With the pilot five-minute window there were **24 fresh vacant and 19 fresh occupied** across the feed. The 3,465 remaining observations were older than five minutes. No malformed or future timestamps were observed in this sample.
- The newest observation at the first read was **04:46:30 UTC** and the oldest was **2026-11-20 05:28:17 UTC**. At **04:48:19 UTC**, 22 meters had advanced and the newest was **04:47:37 UTC**. This establishes observed activity over two samples, with per-space updates varying considerably.
- Inventory source time was **2026-12-06 14:31:08 UTC**. There were **35,056 rows**, 35,045 distinct IDs and **35,024 usable unique points**. Eleven repeated IDs accounted for 22 rows. Another 21 unique IDs had invalid or absent coordinates.
- **3,354 of 3,508 feed spaces (95.61%)** joined to one usable inventory point by exact, case-sensitive `spaceid`. There were 150 unmatched IDs and four ambiguous IDs. No proximity join to CDS was performed.

| Comparison rectangle (W,S,E,N) | Usable inventory | Mapped feed observations of any age | Fresh vacant / occupied |
| --- | ---: | ---: | ---: |
| Downtown graph `-118.2875,34.025,-118.2125,34.078` | 9,661 | 1,906 | 3 / 5 |
| Historic Core `-118.2575,34.041,-118.242,34.056` | 1,198 | 310 | 0 / 0 |
| Westwood `-118.457,34.044,-118.428,34.080` | 1,498 | 136 | 0 / 0 |
| Hollywood `-118.360,34.087,-118.305,34.110` | 2,473 | 659 | 10 / 5 |

## Coverage and remaining gates

The central LA crop `-118.475,34.011,-118.202,34.126` covers Downtown, Westwood and Hollywood. The prepared crop was 40,293,556 bytes, the PMTiles archive 13,717,559 bytes and the autocomplete pack 6,441,824 bytes for 50,069 indexed address and place records. OSRM car and foot directories used about 99 MiB and 235 MiB respectively. Meter inventory extends beyond the map, search index and routing graph. OSM source completeness and routable snaps vary by location. [OpenStreetMap attribution and ODbL](https://www.openstreetmap.org/copyright)

The full authorized CDS export carries all 22,794 source records. 10,879 conditional acceptances and 22 review-required Zones are searchable. The remaining 11,893 retain exclusion evidence. Those categories describe structural and geometry QA. Field confirmation and an exact geometric relationship to meter spaces remain unknown. The portable command is in the [private runbook](../../apps/web/PRIVATE_PREVIEW.md#live-ladot-meter-occupancy).

D5 work identified public authority references and unverified inventory leads around four South Broadway subsections. Current sign and curb evidence for the exact side, scope, permit rules and temporary order coverage are still missing. No independent reviewer or real eligibility case is established. [LADOT sign guidance](https://ladotparking.org/operations-support/) · [Permit districts](https://ladotparking.org/permits/) · [Temporary closure review](https://ladot.lacity.gov/businesses/traffic-engineering-design-plans) · [M3 handoff](../context/ROADMAP.md#d5-field-review-before-real-legal-integration)

## Destination search acceptance

The December 7 follow-up in Draft PR #29 used the approved private inventory and live observation projection with the retained OSM assets. The **Going Home** search met its target at the initial 100 m radius at both destinations.

| Destination and search time (UTC) | Nearby meter inventory | Nearby searchable CDS segments | Fresh vacant / occupied |
| --- | ---: | ---: | ---: |
| Weyburn Avenue and Gayley Avenue, 08:39:50 | 43 | 0 | 0 / 0 |
| The Last Bookstore, 08:39:55 | 26 | 8 | 0 / 0 |

Westwood kept all 43 shortlisted meter spaces in **All parking locations** and showed no results in **Recently reported vacant**. The 43 were stale, unknown or without observed coverage. The Westwood scheduled test used an intended departure of 09:15 Los Angeles time and a 42-minute stay. The selected meter route preserved the exact 17:15 UTC search instant, returned both graph legs, and calculated a 17:15:45 UTC curb arrival and 17:57:45 UTC parking end. A second meter selected by clicking its actual map marker returned the matching SpaceID and the same pinned trip time. The browser requested only the private loopback origin. Counts are snapshot-specific source records and carry no physical identity reconciliation or legal verification.
