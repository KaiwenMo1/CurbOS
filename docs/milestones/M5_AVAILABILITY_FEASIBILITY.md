# M5 parking availability feasibility

Measured December 7, 2026. PRs #29–#33 merged the private live-observation slice. This report retains the source and sampling evidence. The [development record](../context/DEVELOPMENT_STATUS.md#m5-private-availability-follow-up) records the launcher and browser checks. Legal eligibility, current sensor evidence and arrival prediction are separate under ADR-006, ADR-010 and ADR-024.

## What LADOT publishes

The live meter feed supplies SpaceID, a UTC occupancy transaction time and the last-known state. LADOT says the records update as available. The implementation report says IPS sensors generally stopped recording new events after paid hours in the proof of concept, using 8 p.m. as an example. Its observation concerns the studied sensors and hours. The public schema contains no per-device health field, heartbeat time, operating-hour proof, or completeness guarantee. A timestamp can remain unchanged while a space stays in the same state or while new observations are missing. Inventory coordinates, prices and posted hours also cannot certify that a particular sensor is operational. [LADOT live schema](https://data.lacity.org/Transportation/LADOT-Parking-Meter-Occupancy/e7h6-4a3e/data?pane=feed) · [Implementation report, §3.1, printed p. 12](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=15) · [Meter inventory](https://data.lacity.org/d/s49e-q6j2)

A 2024 LADOT request for information describes a centralized system with meter health, hours, policies and paid status, and occupancy detection capability for over 7,700 spaces in Downtown, Hollywood, Westwood Village and Venice. Its count describes the city system at the time. LADOT reported 5,450 deployed sensors in the original three areas in 2018, while the public catalog advertises coverage of over 5,000 spaces. The 2026 DTLA pilot separately reports 5,198 parking meters and 56 cameras. These counts have different dates, geographies and units. No current, public SpaceID-level roster, sensor health or publication-eligibility contract was verified. The observed 3,502 rows cannot determine how many sensors are installed, active, excluded from publication or using another identity. CurbOS keeps the provisional five-minute pilot threshold and shows historical reports in a separate mode. A successful HTTP and import check indicates pipeline reachability. An identical successful payload advances that check clock and leaves individual event times untouched. [2024 LADOT RFI §2, mirrored copy](https://media.governmentnavigator.com/media/bid/1717541114_2024-06-04_208997.pdf#page=1) · [2018 launch](https://ladot.lacity.gov/sites/default/files/press-releases/ladot-press-release-publishes-real-time-parking-data-to-empower-drive-innovation.pdf#page=1) · [2026 report, Table 2](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=14)

## Measured coverage

Two new tokenless polls at 00:57:24 and 00:58:27 PST on December 7 returned 3,502 usable unique feed rows each with zero invalid rows or duplicate IDs. Exactly 3,348 joined to usable inventory points (**95.60% of feed rows**, **9.56% of 35,024 usable inventory points**). The remaining 154 feed IDs lacked an exact usable inventory match. The second response included 1,672 last-reported vacant, 1,637 occupied, and 193 unknown. **11 vacant and 6 occupied** observations were under five minutes old.

| Observation age, disjoint bins | Dec 6 20:48:19 PST (retained replay) | Dec 7 00:58:27 PST | Dec 7 01:44:08 PST |
| --- | ---: | ---: | ---: |
| Under 1 minute | 2 | 0 | 0 |
| 1 to under 5 minutes | 47 | 17 | 12 |
| 5 to under 15 minutes | 111 | 69 | 48 |
| 15 to under 30 minutes | 94 | 60 | 59 |
| 30 to under 60 minutes | 144 | 107 | 109 |
| 60 minutes to under 24 hours | 2,412 | 2,671 | 2,711 |
| 24 hours or older | 698 | 578 | 563 |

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

The original pairs, the new baseline and the independent 01:44:08 comparison snapshot were all sampled after dark. The latter contained eight fresh vacant and four fresh occupied reports citywide. Westwood had zero fresh observations. Downtown had two fresh vacant and one fresh occupied, and Hollywood had five fresh vacant and one fresh occupied. A separate local run tracks the same 24 usable SpaceIDs across three candidate circles in two-fetch pairs. The December 7, 2026 collections at 06:00, 10:00, 14:00, 19:45, 20:15 and 22:00 PST were scheduled and depend on the local workstation remaining available. The 10:00 timer completed at 10:03:10 and 10:04:13 PST. The task labeled 06:00 ran at 10:03:14 and 10:04:17 PST, leaving no measurements at 06:00. Use the recorded clocks for comparison. These clock buckets are independent of the unverified hours of particular meters. The implementation report’s separate Downtown utilization study has a different metric and sampling period. A paid-hours and weekend comparison needs dated meter-specific schedules and repeated weekday and weekend windows. [Prior inventory audit and areas](M5_A_LADOT_FEED_AUDIT.md#measured-source-coverage) · [Implementation report, §3.2](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=16)


| Scope | 00:58:27 reports / fresh vacant / fresh occupied / advanced / changed state | 10:04:13 reports / fresh vacant / fresh occupied / advanced / changed state |
| --- | --- | --- |
| Entire feed | 3,502 / 11 / 6 / 9 / 7 | 3,505 / 27 / 57 / 46 / 32 |
| Westwood | 134 / 0 / 0 / 0 / 0 | 135 / 0 / 1 / 0 / 0 |
| Downtown | 1,904 / 1 / 1 / 2 / 1 | 1,905 / 2 / 13 / 6 / 2 |
| Hollywood | 659 / 7 / 3 / 4 / 3 | 660 / 13 / 21 / 25 / 20 |

The normal daytime pair joined 3,351 of 3,505 feed IDs to the same 35,024 usable inventory points. Across completed fixed-cohort captures, twelve of 24 IDs appeared, eight advanced, and five had an advanced known-state change. The exact date-specific charging schedule remains unknown for the sampled meters. This is a clock-time comparison. The two morning pairs overlapped, and the sample does not establish long-term operating hours.

### Live Hollywood check on December 7

A bounded poll at 10:36:24 PST contained a fresh VACANT report observed at 10:35:43 PST. The report joined exactly to a usable Hollywood inventory point and the browser showed its exact source timestamp. At 100 m, all-locations search counted 28 meter spaces, one fresh vacancy, no fresh occupied or unknown reports, eight stale reports and 19 with no report. The same radius held six last-reported vacant and three last-reported occupied. Vacancy-only search expanded from 100 to 200, 400 and 600 m and returned four fresh reports. The 600 m radius contained 555 inventory spaces, and its historical totals covered all 555 before the result cap. A second live browser check at 10:39 confirmed another fresh report. Its 100 m search contained 33 meter spaces with one fresh vacancy and four historical vacancy reports. The vacancy-only search expanded to 600 m and returned one report. Both checks leave charging and legal eligibility unknown.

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

## Additional official sources

The old LADOT Parking Information site says the project ended and directs visitors to the Bureau of Parking Management. The Bureau publishes general policies and describes hours shown on applicable physical meter displays. The pages examined supply no public, machine-readable SpaceID schedule. [Retired Parking Information site](https://parkinginfo.lacity.org/) · [Bureau meter instructions](https://ladotparking.org/parking-meters/single-multi-space-meters/)

The alternate DataLA map `epux-nymu` identifies itself as a map based on `s49e-q6j2`. Socrata metadata for both views reports `tableId=15531860` and the same row-update time. The map declares no extra columns. It supplies a presentation of the underlying inventory and no independent schedule evidence. [Meter map](https://data.lacity.org/d/epux-nymu) · [Map metadata](https://data.lacity.org/api/views/epux-nymu.json) · [Inventory metadata](https://data.lacity.org/api/views/s49e-q6j2.json)

## CurbIQ access

The LA request form is the official inquiry path. CurbIQ documents a provisioned query token and paginated responses. Curbs documents Places and timed Policies. Events documents live and historical records from devices, payments and other channels, plus device status such as commissioning, online status and communications loss. Metrics provides hourly aggregates derived from sessions. The LA implementation report describes inputs from IPS and smart cameras used in the pilot. Actual LA token entitlements, meter-to-Place IDs, coverage by neighborhood and device, raw historical retention, sampling cadence, costs and permitted uses require a provider response. A camera zone observation, payment session or hourly aggregate cannot be assigned to an individual meter without an exact identity and semantics. [LA access request](https://www.curbiq.io/curb-api-la) · [Authentication](https://curbiq.gitbook.io/curbiq-api-documentation/authentication) · [Timed policies](https://curbiq.gitbook.io/curbiq-api-documentation/curbs/curbs_policies) · [Events](https://curbiq.gitbook.io/curbiq-api-documentation/events) · [Device status](https://curbiq.gitbook.io/curbiq-api-documentation/events/events_status) · [Aggregates](https://curbiq.gitbook.io/curbiq-api-documentation/metrics/metrics_aggregates)

## September 2026 archive evidence

The owner authorized private processing of one monthly attachment. A bounded HTTPS GET to the official DataLA attachment, following the publisher's redirect, acquired `Sensor Transactions_2026_09.csv` at **2026-12-07 09:43:56 UTC**. The Public Domain catalog identified the exact asset. The file measured **210,963,772 bytes** and hashed to `23ded9d64020639e0b4b1cb5e4314079916467d02a79281ac9c687cec701099e`. The attachment header has `SpaceID,EventTime_Local,EventTime_UTC,OccupancyState`, including a local-time column beyond the three catalog fields. Raw bytes, the DuckDB 2.0.1 queries and per-SpaceID results are private. [Official archive](https://data.lacity.org/d/cj8s-ivry) · [Exact attachment](https://data.lacity.org/api/views/cj8s-ivry/files/60eab34b-621d-4224-bdea-e5c3e30f7269)

- **3,235,980 records across 3,802 SpaceIDs**. All parsed within September in Los Angeles, and every supplied local timestamp agreed with the UTC-to-Los Angeles conversion. No repeated same-SpaceID timestamp groups or conflicting states were found. The states were 1,614,081 OCCUPIED, 1,611,834 VACANT and 10,065 UNKNOWN.
- The analysis ordered by UTC within exact SpaceID. Among 3,212,144 consecutive pairs with two known states, 3,202,500 changed state and 9,644 repeated the same state. Unknown records break comparison. The output describes reported transitions.
- Across 3,232,178 observed gaps, the approximate median was 4 min 27 sec and the 95th percentile was 3 h 55 min. The approximate median of per-SpaceID medians was 9 min 17 sec. There were 1,141 gaps of at least 48 hours across 664 IDs, and 290 IDs had at least two such gaps. These gaps are time between observed events and leave the occupancy and device state during them unresolved.
- The 104,338 SpaceID-days with observations had a median first event around 06:14 and median last event around 21:13 Pacific daylight time. There were 568 SpaceID-days with a single event. The busiest local hour began at 17:00 in all three measured areas. The six hours starting at midnight contained 6.46% of all archive events, 4.85% in Westwood, 5.51% Downtown and 8.54% in Hollywood. The clock distribution measures recorded events. Billing hours and sensor uptime remain unknown.

Join results use the December retained inventory and a separate public snapshot at **2026-12-07 09:44:08 UTC**. They compare exact identities across two dates.

| Area | Usable inventory points | Archived IDs with usable inventory | Live IDs with usable inventory | Exact overlap | Archive events on joined IDs |
| --- | ---: | ---: | ---: | ---: | ---: |
| All inventory | 35,024 | 3,661 | 3,348 | 3,112 | 3,040,187 |
| Westwood | 1,498 | 134 | 134 | 114 | 112,958 |
| Downtown | 9,661 | 2,088 | 1,904 | 1,731 | 1,566,654 |
| Hollywood | 2,473 | 698 | 659 | 639 | 885,530 |

Including archive IDs with no usable inventory position, 3,244 IDs were present in both the archive and the 3,502-ID live snapshot. The archive had 558 IDs absent from that snapshot and the snapshot had 258 IDs absent from the archive. Equal Westwood counts concealed 20 IDs exclusive to each period. Retirement, publication policy, meter changes and reporting conditions remain possible explanations. The comparison provides no device health diagnosis.

Proceed with an exact eight-space Westwood field check and request a dated meter schedule and sensor-coverage crosswalk. Verify the physical SpaceID from the curb, record clock-synced observed transitions without personal information, and compare with one-minute public polling. Record the preceding successful poll, first observed update and provider event timestamp. Preserve gaps, mismatches and censored results. Only after monitored windows and omissions can be assessed should an empirical vacant-time baseline be considered. Training and public probabilities remain outside this review.

## Complementary sources

| Source | Verified access and granularity | LA fit, rights and cost |
| --- | --- | --- |
| LADOT public facilities and Express Park | Public facilities directory and historical procurement appendix. The City documents off-street guidance and integrations. A supported public developer feed for capacity changes was not verified. | Static garage and facility discovery is the cheapest independent lead. Confirm operator publication rights before consuming live signals. Existing city facility locations include Downtown. [Facilities](https://ladotparking.org/parking-facilities/) · [Express Park facilities appendix](https://cityclerk.lacity.org/onlinedocs/2024/24-0061_rpt_DOT_01-16-24.pdf#page=116) |
| LA Metro and LAX | Metro publishes facility locations, rates and terms by rail line. Its open-data index mentions undocumented legacy station parking data. LAX displays garage availability on its public site. | Useful as distinct facility-level alternatives. No supported general developer occupancy feed, redistribution terms or developer price was confirmed. The LAX service concerns airport garages. [Metro parking](https://www.metro.net/riding/parking/lotsbyline/) · [Metro open-data index](https://github.com/LACMTA/open-data) · [Official LAX availability](https://sandd.flylax.com/parking) |
| LADOT meter payments | Public rate and policy inventory plus customer-facing payment and receipt services. No public transaction-level LA feed was verified. City documentation describes internal transaction data. | A licensed aggregate could help assess paid demand during covered hours. Payment and physical occupancy differ through exemptions, expired stays, grace periods and unpaid parking. No access or cost verified for bulk transactions. [LADOT payments](https://ladotparking.org/parking-meters/la-express-park-and-parking-in-la/) · [City system description](https://cityclerk.lacity.org/onlinedocs/2024/24-0061_rpt_DOT_01-16-24.pdf#page=13) |
| INRIX ParkMe | The documented API requires credentials and an access token. On-street returns block or segment data. Off-street returns lots. The current bulk docs describe static and dynamic curbs and lots. | Obtain an LA sample with timestamp, observed-versus-modeled provenance, permitted caching and redistribution, and written pricing before evaluating. Specific Westwood/Downtown/Hollywood coverage and price were not verified. [Authentication](https://docs.inrix.com/) · [On-street](https://docs.inrix.com/parking/blocks/) · [Current bulk API](https://parking-api.inrix.com/doc/v3/bulk/) |
| Parkopedia | Commercial API or feed via sales. Dynamic data include segment- or facility-level occupancy and modeled probabilities. | Request a licensed same-area sample and separate observed garage counts from predictions. No public developer rate card or current neighborhood-level coverage guarantee was verified. [Provider data and access](https://business.parkopedia.com/parking-data) |
| Caltrans park and ride | Public facility inventory and ArcGIS resources. | Static commuter-lot discovery in LA County. Informational terms apply. This source supplies no verified local curb vacancy, and use restrictions differ from on-street parking. [Caltrans facilities](https://dot.ca.gov/programs/traffic-operations/park-ride) · [Service metadata](https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/Park_and_Ride/FeatureServer/0/metadata?f=html&format=default) |

Prioritize verified schedules and field evidence before expanding the live claims. Historical session continuity and arrival prediction remain open.

## Vacancy age and map coverage review

A bounded LADOT profile at 19:29:34 UTC on Dec. 7 returned 3,508 source rows. 3,353 joined exactly to usable inventory. The table counts last-reported VACANT rows by cumulative age against that retrieval clock, with a strict upper limit at each window. The three neighborhood rectangles match the existing profiler. Central LA matches the approved map extent. The columns beyond five minutes include progressively older reports. [LADOT transaction feed](https://data.lacity.org/d/e7h6-4a3e) · [Pinned profiler geography](../../backend/internal/occupancy/profile.go)

| Area | <5 min | <10 min | <15 min | <30 min | <60 min |
| --- | ---: | ---: | ---: | ---: | ---: |
| Citywide exact join | 23 | 64 | 94 | 176 | 254 |
| Central LA | 23 | 55 | 83 | 158 | 231 |
| Westwood | 0 | 0 | 0 | 0 | 1 |
| Downtown | 6 | 12 | 21 | 34 | 48 |
| Hollywood | 14 | 36 | 50 | 95 | 138 |

At 23:18:46 UTC a separate live check found 39 fresh vacancy reports in Central LA. The original Explorer returned its maximum 30 points. The browse view returned all 39 at the same inventory pin and regional count. The nine additional displayable points are existing LADOT data. The older-report mode adds visibility for different evidence ages, and this change added zero sensor sources. [Browse query](../../backend/internal/occupancy/store.go)

### Subsequent report study

The private analysis used the already retained September archive and deduplicated observations by exact SpaceID and event time. Conflicting states became unknown. Three disjoint calendar splits in Los Angeles time cover Sept. 1–14, 15–21 and 22–30. Anchors are spaced at 30 minutes, with the first hour and last 15 minutes excluded at split boundaries. At each anchor take the last observed state, keep reported VACANT aged under 60 minutes and find the first later event within 15 minutes. Missing or unknown next events are unlabeled. There are 3,235,980 event keys and 3,802 archive IDs in this analysis.

| Held-out Sept. 22–30, starting report age | Vacancy anchors | Known subsequent events | Next event also VACANT |
| --- | ---: | ---: | ---: |
| <5 min | 52,326 | 27,714 (53.0%) | 22 |
| 5–<10 min | 36,889 | 15,573 (42.2%) | 7 |
| 10–<15 min | 29,069 | 10,464 (36.0%) | 7 |
| 15–<30 min | 65,657 | 18,743 (28.5%) | 8 |
| 30–<60 min | 82,408 | 15,946 (19.4%) | 15 |

The earlier splits showed the same reduction in observed-label coverage by age (52.1% to 19.1% and 52.7% to 19.3%). Nearly all next known events were OCCUPIED across age bands. This is consistent with a reporting stream dominated by transitions and tells us little about the exact moment of physical occupancy. The four retained same-ID live pairs produced three initial VACANT reports aged under an hour, all in the overnight pair. None received a later known update during its pair. These samples cannot validate either a longer freshness window or an arrival prediction. No model was trained. Next evidence is an independently observed curb state and documented periods with reliable observation continuity. [Archive provenance](#september-2026-archive-evidence)

### Additional data sources

CurbIQ's Los Angeles Curbs and Events API requires a provider access request. The owner draft remains the route to an authorized feed. The Santa Monica public facility pages and tourism referral describe real-time information, but the referral currently leads to a ParkMe login. The old public `parking.api.smgov.net` hostname failed DNS resolution and no supported, licensed replacement interface was verified in the city's open data catalog. No additional source met the integration gate. A future facility integration should use published facility identities, aggregate counts and source clocks, with the applicable terms and geographic coverage recorded. [CurbIQ LA access form](https://www.curbiq.io/curb-api-la) · [Santa Monica facility information](https://www.santamonica.gov/places/parking-lots/parking-structure-2) · [Tourism referral](https://www.santamonica.com/tips-to-plan-your-trip-to-santa-monica-pier/) · [Santa Monica data catalog](https://datajs.santamonica.gov/)
