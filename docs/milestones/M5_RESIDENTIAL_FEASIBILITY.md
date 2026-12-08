# Residential block availability feasibility

## Measured image evidence

On 2026-12-08, a public Planetary Computer NAIP catalog query returned two Westwood tiles with 0.60 m native ground sampling and UTC metadata `2024-05-06T16:00:00Z`. A single RGB crop from USDA NAIP item `ca_m_3411861_sw_11_060_20240506` at `[-118.4457,34.0604,-118.4432,34.062]` was acquired through the documented image API. The 385 × 296 PNG has 224,799 bytes and SHA-256 `6a02aac882e1631c78c0ff895458e701b92456e2da4b935591e099302273e2ef`. USDA Farm Production and Conservation Business Center, Geospatial Enterprise Operations is the imagery source. No image bytes are stored in Git. [USDA catalog and public-domain record](https://catalog.data.gov/dataset/national-agriculture-imagery-program-naip-imagery) · [Exact STAC item](https://planetarycomputer.microsoft.com/api/stac/v1/collections/naip/items/ca_m_3411861_sw_11_060_20240506)

Visual screening found distinguishable vehicle-like shapes alongside an unobscured road edge and in paved areas around buildings. Tree canopy and building shadow hide some edges, and a single frame cannot distinguish cars in a travel lane from parked cars at an obstructed boundary. At 60 cm, a 4.5 m vehicle spans roughly 7.5 source pixels in length. The next bounded detector check should use two readers marking curbside, travel lane, private off-street and unresolved classes against reviewed curb/lot footprints. Score both detection and curb assignment. Compare with an imagery-free baseline and record shaded/obscured coverage. Detector precision and recall are unmeasured.

| Reuse candidate | Fit and limitation |
| --- | --- |
| [MMRotate Oriented R-CNN](https://github.com/open-mmlab/mmrotate) | Apache-2.0 inference code and pretrained oriented-box configurations. DOTA includes a small-vehicle class. Check the exact weight and training-data terms separately and evaluate transfer to 60 cm NAIP. [DOTA](https://captain-whu.github.io/DOTA/dataset.html) |
| [xView](https://challenge.xviewdataset.org/rules) | Dataset subject to CC BY-NC-SA 4.0 and based on finer imagery than this crop. Suitable for comparing research approaches subject to terms. Do not reuse a model in the product based solely on its inference-code license. |
| [Geo-Trax](https://huggingface.co/rfonod/geo-trax) | Model card lists CC BY 4.0 and drone-video vehicle detections. Check the specific weights and validate on NAIP before relying on it for static curb imagery. |
| [UC Berkeley SpaceChase](https://www.ischool.berkeley.edu/projects/2025/spacechase) | Uses LADOT meter history for Downtown LA parking forecasts. A useful temporal-baseline comparator. Its public project description does not establish generalization to uninstrumented residential blocks. |

## Bounded detector run

The same Westwood crop was tested offline on CPU with the Geo-Trax YOLOv8s ONNX checkpoint, revision `de9de9ac6d7a61dfe24359c2554851541b47e981`, SHA-256 `85fd9e0558618b283d5925ffe4484922f33685ac481009ee611c593feceee05b`. The publisher's model card lists CC BY 4.0, and the downloaded ONNX metadata embeds an Ultralytics AGPL-3.0 label. Keep the checkpoint out of product distribution pending license reconciliation. The experiment distributed neither the model nor the imagery. [Exact checkpoint revision](https://huggingface.co/rfonod/geo-trax/tree/de9de9ac6d7a61dfe24359c2554851541b47e981)

| Input to a 1920 px padded frame | Retained car, bus and truck boxes | CPU inference |
| --- | ---: | ---: |
| Native 385 × 296 crop | 0 | 1.040 s |
| Same crop enlarged 4× with bicubic resampling | 37 (35 labeled car, 2 labeled bus) | 1.004 s |

ONNX Runtime 1.25.1 used four intra-op threads, a 0.25 class-score floor and 0.45 overlap suppression across vehicle classes. Combined wall time was 2.92 s and peak RSS was 1,106,396 KiB. A qualitative inspection of the enlarged crop saw candidates near a curb, across the roadway interior and beside buildings on off-street pavement. Some boxes overlap shadows or structures, and trees obscure parts of the curb. The same static image has no motion or authoritative parking-lane labels. The 37 count measures model proposals. There is no independent annotation denominator for precision, recall, or curb assignment. Upsampling added zero source detail. Hold the detector and all numerical availability estimates out of the product.

## Ground truth and smallest model

Pick 25 block faces across the worksheet's five local strata. Record signed street endpoints, direction and side in a private inventory before field work. Repeat in matched weekday and weekend windows, including morning, midday, evening and late evening across different dates. Record real start/end times and America/Los_Angeles offsets. Survey each face curb-to-curb on foot from a safe location. Use predefined vehicle-length/clearance criteria to identify a usable empty gap between physical boundaries. Document marked bays, driveways, occlusions, cones and accessibility. Keep legal applicability and signage review in a separate evidence column. Use an independent second reader for a sample of complete faces. Collect no license plates, faces or household identifiers.

Set the physical-arrival target `HAS_USABLE_GAP` when at least one gap is directly observed to fit, `NO_USABLE_GAP` only after a complete inspection finds none, and `UNKNOWN` when the relevant face or its timing cannot be assessed. Use labels at the evaluation arrival instant or within a preregistered tolerance. Report target coverage separately and never map unobserved rows to negative labels. A separate legal proof is needed to offer verified eligibility.

Start with prevalence by local hour group and weekday/weekend, falling back to the training-fold global prevalence when sparse. Add logistic regression only when the labels justify it. Prospective features include reviewed curb length and geometry, nearby POIs and land use, local time and holidays, tract housing units and vehicle availability from ACS five-year B25001/B25044, and a dated imagery count with occlusion and private-lot flags. Tract estimates describe neighborhoods, not individual households. Retain LADOT history for commercial-meter comparisons and continuity analysis. It does not supply the residential holdout labels. [Census housing units](https://api.census.gov/data/2024/acs/acs5/groups/B25001.html) · [Census vehicles available](https://api.census.gov/data/2024/acs/acs5/groups/B25044.html) · [LADOT historical coverage](M5_AVAILABILITY_FEASIBILITY.md#september-2026-archive-evidence)

Freeze spatial groups by adjacent streets and withhold whole later dates. Split before computing baselines, filling values, training or calibrating. Compare binary Brier score against the empirical baseline on the same jointly held-out records. Show reliability bins, sample sizes, prediction coverage and spatial/date group uncertainty. With a small pilot, wide calibration uncertainty is expected. Accuracy, Brier score, probability calibration, and real arrival outcomes are all **NOT ASSESSED**. No numerical predictions are served.

[Blank 25-face field worksheet](M5_WESTWOOD_FIELD_WORKSHEET.csv)
