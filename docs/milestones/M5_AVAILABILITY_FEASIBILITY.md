# M5 parking availability feasibility

Measured December 7, 2026. The diagnostic and presentation follow-up are isolated from Draft PR #29. The pilot remains private. Legal eligibility, current sensor evidence and arrival prediction are separate under ADR-006, ADR-010 and ADR-024.

## What LADOT publishes

The live meter feed supplies SpaceID, a UTC occupancy transaction time and the last-known state. LADOT says the records update as available. The implementation report says IPS sensors generally stopped recording new events after paid hours in the proof of concept, using 8 p.m. as an example. Its observation concerns the studied sensors and hours. The public schema contains no per-device health field, heartbeat time, operating-hour proof, or completeness guarantee. A timestamp can remain unchanged while a space stays in the same state or while new observations are missing. Inventory coordinates, prices and posted hours also cannot certify that a particular sensor is operational. [LADOT live schema](https://data.lacity.org/Transportation/LADOT-Parking-Meter-Occupancy/e7h6-4a3e/data?pane=feed) · [Implementation report, §3.1, printed p. 12](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=15) · [Meter inventory](https://data.lacity.org/d/s49e-q6j2)

The 2024 procurement scope describes a system requirement for continuous occupancy data and permits measured or estimated values. It supplies no public-feed heartbeat or guarantee for a meter. CurbOS keeps the provisional five-minute pilot threshold and shows historical reports in a separate mode. A successful HTTP and import check indicates pipeline reachability. An identical successful payload advances that check clock and leaves individual event times untouched. [City procurement scope, §1.5.3](https://cityclerk.lacity.org/onlinedocs/2024/24-0061_rpt_DOT_01-16-24.pdf#page=16)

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

Both comparable pairs were sampled after dark. The one-shot daytime run is pending at 10:00 PST on December 7 and depends on the local workstation remaining available. The report’s separate daytime Downtown utilization study is context, with a different metric and sampling period. A weekday/weekend and paid-hours comparison needs repeated windows and actual meter-specific coverage. The observed nightly ratios are evidence availability for those reads. [Prior inventory audit and areas](M5_A_LADOT_FEED_AUDIT.md#measured-source-coverage) · [Implementation report, §3.2](https://www.transportation.gov/sites/dot.gov/files/2026-10/City%20of%20LA%20-%20USDOT%20Implementation%20Report%204.14.2026_Updated%20%281%29.pdf#page=16)

## Archive feasibility and first empirical baseline

The official catalog advertises monthly releases with about a two-month lag. The metadata lists 36 CSV attachment names from October 2023 through September 2026 and a Public Domain license. Its three declared columns, `spaceid`, `eventtime_utc` and `occupancystate`, are typed as text in the catalog. The tabular resource count returned zero again during this audit. Unauthenticated HEAD requests for the first, middle and last attachments redirected to signed storage URLs and then returned 403. The catalog describes monthly files as at least 300 MB. Actual sizes and coverage need an authorized bounded download or a supported publisher export. The HEAD results alone do not establish whether a signed GET works. The archive payload has yet to be sampled. [Parking occupancy archive](https://data.lacity.org/d/cj8s-ivry) · [LA Express Park data description](https://www.laexpresspark.org/la-city-open-data/)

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
