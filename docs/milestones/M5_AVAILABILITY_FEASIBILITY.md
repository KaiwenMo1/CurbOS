# M5 parking availability feasibility

Measured December 7, 2026. PR #29 merged at `6e31c36fb2ec8eac59ee94c2bf7bbb99198c3b82`. The diagnostic and presentation follow-up are on the separate local branch `m5/availability-coverage-review`. The pilot remains private. Legal eligibility, current sensor evidence and arrival prediction are separate under ADR-006, ADR-010 and ADR-024.

## What LADOT publishes

The live meter feed supplies SpaceID, a UTC occupancy transaction time and the last-known state. LADOT says the records update as available. The implementation report says IPS sensors generally stopped recording new events after paid hours in the proof of concept, using 8 p.m. as an example. Its observation concerns the studied sensors and hours. The public schema contains no per-device health field, heartbeat time, operating-hour proof, or completeness guarantee. A timestamp can remain unchanged while a space stays in the same state or while new observations are missing. Inventory coordinates, prices and posted hours also cannot certify that a particular sensor is operational. [LADOT live schema](https://data.lacity.org/Transportation/LADOT-Parking-Meter-Occupancy/e7h6-4a3e/data?pane=feed) · [Implementation report, §3.1, printed p. 12](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=15) · [Meter inventory](https://data.lacity.org/d/s49e-q6j2)

A 2024 LADOT request for information describes a centralized system with meter health, hours, policies and paid status, and occupancy detection capability for over 7,700 spaces in Downtown, Hollywood, Westwood Village and Venice. Its count describes the city system at the time. LADOT reported 5,450 deployed sensors in the original three areas in 2018, while the public catalog advertises coverage of over 5,000 spaces. The 2026 DTLA pilot separately reports 5,198 parking meters and 56 cameras. These counts have different dates, geographies and units. No current, public SpaceID-level roster, sensor health or publication-eligibility contract was verified. The observed 3,502 rows cannot determine how many sensors are installed, active, excluded from publication or using another identity. CurbOS keeps the provisional five-minute pilot threshold and shows historical reports in a separate mode. A successful HTTP and import check indicates pipeline reachability. An identical successful payload advances that check clock and leaves individual event times untouched. [2024 LADOT RFI §2, mirrored copy](https://media.governmentnavigator.com/media/bid/1717541114_2024-06-04_208997.pdf#page=1) · [2018 launch](https://ladot.lacity.gov/sites/default/files/press-releases/ladot-press-release-publishes-real-time-parking-data-to-empower-drive-innovation.pdf#page=1) · [2026 report, Table 2](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=14)

## Measured coverage

Two new tokenless polls at 00:57:24 and 00:58:27 PST on December 7 returned 3,502 usable unique feed rows each with zero invalid rows or duplicate IDs. Exactly 3,348 joined to usable inventory points (**95.60% of feed rows**, **9.56% of 35,024 usable inventory points**). The remaining 154 feed IDs lacked an exact usable inventory match. The second response included 1,672 last-reported vacant, 1,637 occupied, and 193 unknown. **11 vacant and 6 occupied** observations were under five minutes old.

| Observation age, disjoint bins | Dec 6 20:48:19 PST (retained replay) | Dec 7 00:58:27 PST |
| --- | ---: | ---: |
| Under 1 minute | 2 | 0 |
| 1 to under 5 minutes | 47 | 17 |
| 5 to under 15 minutes | 111 | 69 |
| 15 to under 30 minutes | 94 | 60 |
| 30 to under 60 minutes | 144 | 107 |
| 60 minutes to under 24 hours | 2,412 | 2,671 |
| 24 hours or older | 698 | 578 |

The new 62.87-second pair observed 9 advances among 3,502 comparable SpaceIDs (**0.26%**) and 7 known occupied↔vacant changes among 3,309 comparable known-state pairs (**0.21%**). The other 3,493 event timestamps were unchanged. The retained 34.64-second pair observed 22 advances among 3,508 pairs (**0.63%**) and 15 changes among 3,295 comparable known-state pairs (**0.46%**). Snapshot transitions are lower bounds on changes observed between fetches. They do not measure complete turnover or per-sensor uptime.

| Neighborhood rectangle at 00:58:27 PST | Usable meter inventory | Exact joined reports | Under 5 min vacant / occupied | IDs advanced |
| --- | ---: | ---: | ---: | ---: |
| Westwood | 1,498 | 134 | 0 / 0 | 0 |
| Downtown | 9,661 | 1,904 | 1 / 1 | 2 |
| Hollywood | 2,473 | 659 | 7 / 3 | 4 |

Candidate circles use spherical distance around Weyburn and Gayley, The Last Bookstore and Sunset and Vine. These geographic inventory denominators are independent of route caps and are limited to exact joined LADOT points.

| Radius | Westwood inventory / reported / fresh known | Downtown inventory / reported / fresh known | Hollywood inventory / reported / fresh known |
| --- | --- | --- | --- |
| 100 m | 43 / 5 / 0 | 26 / 4 / 0 | 31 / 14 / 0 |
| 200 m | 109 / 15 / 0 | 83 / 22 / 0 | 109 / 46 / 1 |
| 400 m | 306 / 74 / 0 | 340 / 100 / 0 | 463 / 173 / 4 |
| 600 m | 448 / 134 / 0 | 744 / 195 / 0 | 830 / 307 / 6 |

The fixed cohort had a new baseline at 01:21:51 and 01:22:54 PST on December 7. Both responses returned 3,502 usable rows and 3,348 exact inventory joins. The second response had nine fresh vacant and ten fresh occupied reports, with 565 rows at least 24 hours old. Across 62.93 seconds, five event clocks advanced and four known occupied↔vacant transitions were observed. Twelve of the 24 tracked IDs appeared on both reads, with zero advances in that fixed cohort. The design deliberately included four historically matching and four historically unmatched IDs per area, so its inclusion rate cannot estimate wider coverage.

| Area at 01:22:54 PST | Usable inventory | Joined reports | Fresh vacant / occupied | Event clocks advanced | Known transitions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Westwood | 1,498 | 134 | 0 / 0 | 0 | 0 |
| Downtown | 9,661 | 1,904 | 4 / 0 | 3 | 2 |
| Hollywood | 2,473 | 659 | 3 / 4 | 1 | 1 |

The original pairs and the new baseline were all sampled after dark. A separate local run tracks the same 24 usable SpaceIDs across three candidate circles in two-fetch pairs. The December 7, 2026 collections at 06:00, 10:00, 14:00, 19:45, 20:15 and 22:00 PST were scheduled and depend on the local workstation remaining available. Daytime captures were pending at review. These clock buckets are independent of the unverified hours of particular meters. The implementation report’s separate Downtown utilization study has a different metric and sampling period. A paid-hours and weekend comparison needs dated meter-specific schedules and repeated weekday and weekend windows. [Prior inventory audit and areas](M5_A_LADOT_FEED_AUDIT.md#measured-source-coverage) · [Implementation report, §3.2](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=16)

## Meter charging schedules

The LA Express Park guide describes an inventory with hours and restrictions. The current public catalog exposes seven source fields: `spaceid`, `blockface`, `metertype`, `ratetype`, `raterange`, `timelimit` and `latlng`. Full metadata also lists six derived polygon enrichment fields for ZIP Code, Census Tract, Precinct, Specific Plan, Council District and Neighborhood Council. An unprojected API sample returned the seven source fields. The checksum-pinned, December 6 source snapshot contains 35,056 inventory rows and the same seven fields. [LA Express Park data guide](https://www.laexpresspark.org/la-city-open-data/) · [Inventory catalog](https://data.lacity.org/d/s49e-q6j2) · [Machine-readable schema](https://data.lacity.org/api/views/s49e-q6j2.json)

| Inventory evidence | Measured in the retained snapshot |
| --- | --- |
| Rate type | 27,208 FLAT, 6,334 TOD, 1,514 JUMP |
| Rate range and limit fields | Present in all 35,056 rows, with 64 rate descriptors and 11 time-limit descriptors after trimming and capitalizing |
| Common limits | 22,469 at 2HR, 6,889 at 1HR, 3,618 at 4HR, 1,099 at 10HR. In 11 rows the label `2HR-30MIN` gave no mapping to a window |
| Weekday and weekend hours, overnight, holidays, no-parking, no-stopping, cleaning and temporary restrictions | No fields in the public schema, and zero day, clock or restriction tokens found in the rate/type/limit strings by the audit scan. Unknown for all 35,056 rows |
| Weyburn and Gayley, 100 m | 43 usable inventory points. 30 TOD and 13 flat prices. 36 reported 2HR and 7 reported 30MIN. Five had exact occupancy reports in the retained evening read |

LADOT documents posted holiday exceptions, peak-hour tow-away and street-cleaning periods. Those citywide instructions supply context without resolving the schedule of a particular meter. The private workspace shows **Unknown charging schedule** for this inventory and retains the source rate and time-limit strings. [LADOT holiday and restriction guidance](https://ladotparking.org/parking-meters/parking-restrictions-holiday-parking/) · [LADOT meter FAQ](https://ladotparking.org/parking-meters/faq/)

The smallest follow-up is one dated schedule artifact from LADOT or CurbIQ with an exact SpaceID crosswalk, effective dates and explicit exception coverage. Preserve the raw artifact, timezone, per-weekday windows, applicable rate/limit strings and completeness. A bounded projection would return `WITHIN_PAID_HOURS`, `OUTSIDE_PAID_HOURS` or `UNKNOWN` at the assessment instant, plus the next known paid start within seven days when all intervening windows are resolved. Missing overrides, conflicting IDs and unresolved DST boundaries remain unknown. Overnight windows require an explicit next-day end. Reuse M3's half-open UTC interval semantics and gap/fold tests. Its public Go normalization entry point requires synthetic fixture bindings, so reusing its runtime needs a small source-neutral boundary once a real schedule format is known. Charging state neither asserts legal eligibility nor drives occupancy freshness.

## CurbIQ access

The LA request form is the official inquiry path. CurbIQ documents a provisioned query token and paginated responses. Curbs documents Places and timed Policies. Events documents live and historical records from devices, payments and other channels, plus device status such as commissioning, online status and communications loss. Metrics provides hourly aggregates derived from sessions. The LA implementation report describes inputs from IPS and smart cameras used in the pilot. Actual LA token entitlements, meter-to-Place IDs, coverage by neighborhood and device, raw historical retention, sampling cadence, costs and permitted uses require a provider response. A camera zone observation, payment session or hourly aggregate cannot be assigned to an individual meter without an exact identity and semantics. [LA access request](https://www.curbiq.io/curb-api-la) · [Authentication](https://curbiq.gitbook.io/curbiq-api-documentation/authentication) · [Timed policies](https://curbiq.gitbook.io/curbiq-api-documentation/curbs/curbs_policies) · [Events](https://curbiq.gitbook.io/curbiq-api-documentation/events) · [Device status](https://curbiq.gitbook.io/curbiq-api-documentation/events/events_status) · [Aggregates](https://curbiq.gitbook.io/curbiq-api-documentation/metrics/metrics_aggregates)

## Archive feasibility and first empirical baseline

The official catalog advertises monthly releases with about a two-month lag. The metadata lists 36 CSV attachment names from October 2023 through September 2026 and a Public Domain license. Its three declared columns, `spaceid`, `eventtime_utc` and `occupancystate`, are typed as text in the catalog. The tabular resource count returned zero again during this audit. Earlier HEAD requests returned 403 at the redirected storage endpoint. A public `GET` with `Range: bytes=0-0` now returned HTTP 206 for the first, middle and last attachments. The declared total lengths were 201,226,204 bytes (October 2023), 259,394,756 bytes (April 2025) and 210,963,772 bytes (September 2026). The probe read response headers only. Archive schema compatibility, sensor coverage and reconstructable sessions remain unassessed pending authorization to process archive contents. [Parking occupancy archive](https://data.lacity.org/d/cj8s-ivry) · [LA Express Park data description](https://www.laexpresspark.org/la-city-open-data/)

1. Verify the CSV header, time convention, exact SpaceID joins, event ordering and duplicates with an authorized sample. Quantify sensor continuity, daily first and last events, midnight behavior, conflicts and schedule overlap. Small byte samples verify format and sample identities. They cannot establish a monthly denominator or representative turnover.
2. For known operating windows, reconstruct sessions from valid, alternating state changes. Treat the first and last partial intervals, missing events, unresolved state conflicts and sensor shutdown as censored or unknown. A gap may be bridged only after the feed and schedule coverage support it. Clock-local hour/day bins should handle DST explicitly.
3. Start with an empirical observed-vacant-time share using vacant minutes divided by known monitored minutes in hour-of-week buckets. Start at a meter and pool to a separately identified block or neighborhood only when the sample supports it. Show known-window coverage, sample counts, censored intervals and source version. Withhold estimates for unsupported hours or sparse coverage. Interpret a turnover count only over periods with verified continuous event coverage.
4. Backtest against held-out weeks and independently observed arrival outcomes before presenting probabilities. Compare to a pooled time-of-week baseline and a fresh-state persistence baseline, and measure calibration and coverage alongside error. Price and availability remain distinct. Use timestamped observed data if no arrival predictor clears validation.

## Complementary sources

| Source | Verified access and granularity | LA fit, rights and cost |
| --- | --- | --- |
| LADOT public facilities and Express Park | Public facilities directory and historical procurement appendix. The City documents off-street guidance and integrations. A supported public developer feed for capacity changes was not verified. | Static garage and facility discovery is the cheapest independent lead. Confirm operator publication rights before consuming live signals. Existing city facility locations include Downtown. [Facilities](https://ladotparking.org/parking-facilities/) · [Express Park facilities appendix](https://cityclerk.lacity.org/onlinedocs/2024/24-0061_rpt_DOT_01-16-24.pdf#page=116) |
| LA Metro and LAX | Metro publishes facility locations, rates and terms by rail line. Its open-data index mentions undocumented legacy station parking data. LAX displays garage availability on its public site. | Useful as distinct facility-level alternatives. No supported general developer occupancy feed, redistribution terms or developer price was confirmed. The LAX service concerns airport garages. [Metro parking](https://www.metro.net/riding/parking/lotsbyline/) · [Metro open-data index](https://github.com/LACMTA/open-data) · [Official LAX availability](https://sandd.flylax.com/parking) |
| LADOT meter payments | Public rate and policy inventory plus customer-facing payment and receipt services. No public transaction-level LA feed was verified. City documentation describes internal transaction data. | A licensed aggregate could help assess paid demand during covered hours. Payment and physical occupancy differ through exemptions, expired stays, grace periods and unpaid parking. No access or cost verified for bulk transactions. [LADOT payments](https://ladotparking.org/parking-meters/la-express-park-and-parking-in-la/) · [City system description](https://cityclerk.lacity.org/onlinedocs/2024/24-0061_rpt_DOT_01-16-24.pdf#page=13) |
| INRIX ParkMe | The documented API requires credentials and an access token. On-street returns block or segment data. Off-street returns lots. The current bulk docs describe static and dynamic curbs and lots. | Obtain an LA sample with timestamp, observed-versus-modeled provenance, permitted caching and redistribution, and written pricing before evaluating. Specific Westwood/Downtown/Hollywood coverage and price were not verified. [Authentication](https://docs.inrix.com/) · [On-street](https://docs.inrix.com/parking/blocks/) · [Current bulk API](https://parking-api.inrix.com/doc/v3/bulk/) |
| Parkopedia | Commercial API or feed via sales. Dynamic data include segment- or facility-level occupancy and modeled probabilities. | Request a licensed same-area sample and separate observed garage counts from predictions. No public developer rate card or current neighborhood-level coverage guarantee was verified. [Provider data and access](https://business.parkopedia.com/parking-data) |
| Caltrans park and ride | Public facility inventory and ArcGIS resources. | Static commuter-lot discovery in LA County. Informational terms apply. This source supplies no verified local curb vacancy, and use restrictions differ from on-street parking. [Caltrans facilities](https://dot.ca.gov/programs/traffic-operations/park-ride) · [Service metadata](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/Park_and_Ride/FeatureServer/0/metadata?f=html&format=default) |

The next review slice is authorized archive acquisition and verification, then censored session reconstruction and a private holdout baseline. Separate off-street static discovery can provide useful fallbacks while real-time facility access remains unverified.
