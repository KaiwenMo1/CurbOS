// Package parkingsearch implements private geographical Discovery over one
// immutable, operator-pinned source corpus.
package parkingsearch

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Radius struct {
	Initial int
	Maximum int
}

type Options struct {
	MapBounds                 *[4]float64
	Home, Out                 Radius
	HomeDrivePct, OutDrivePct int
	MeterDisplayMinutes       int
	Factor                    int
	Target                    int
	Cap                       int
}

func Defaults() Options {
	return Options{Home: Radius{100, 600}, Out: Radius{200, 1000}, HomeDrivePct: 30, OutDrivePct: 50,
		MeterDisplayMinutes: 30, Factor: 2, Target: 20, Cap: 50}
}

func (o Options) valid() bool {
	validRadius := func(r Radius) bool { return r.Initial >= 1 && r.Maximum >= r.Initial && r.Maximum <= 10_000 }
	return (o.MapBounds == nil || occupancy.Bounds(*o.MapBounds).Valid()) && validRadius(o.Home) && validRadius(o.Out) && o.MeterDisplayMinutes >= 15 && o.MeterDisplayMinutes <= 120 && o.Factor >= 2 && o.Factor <= 8 &&
		o.Target >= 1 && o.Target <= 100 && o.Cap >= 1 && o.Cap <= 100 &&
		o.HomeDrivePct >= 1 && o.HomeDrivePct <= 99 && o.OutDrivePct >= 1 && o.OutDrivePct <= 99
}

type Request struct {
	Destination *Point     `json:"destination"`
	Journey     string     `json:"journey"`
	StayMinutes *int       `json:"stayMinutes,omitempty"`
	Origin      *Point     `json:"origin,omitempty"`
	DepartureAt *time.Time `json:"departureAt,omitempty"`
	RankMode    RankMode   `json:"rankMode,omitempty"`
	VacantOnly  bool       `json:"vacantOnly,omitempty"`
	ParkingType string     `json:"parkingType,omitempty"`
}

type OverviewLine struct {
	ID       string `json:"id"`
	Geometry *Line  `json:"geometry"`
	QA       string `json:"qa"`
}

type MapParkingFeature struct {
	ID       string        `json:"id"`
	Kind     string        `json:"kind"`
	OSM      OSMRecord     `json:"osm"`
	Sweeping *SweepingInfo `json:"sweeping,omitempty"`
}

type Summary struct {
	MapBounds         *[4]float64       `json:"mapBounds,omitempty"`
	MeterFeed         bool              `json:"meterFeed,omitempty"`
	MeterBrowseBounds *occupancy.Bounds `json:"meterBrowseBounds,omitempty"`
	Provenance
	SnapshotSHA256           string              `json:"snapshotSHA256"`
	Bounds                   *[4]float64         `json:"bounds"`
	RoutingGraphID           string              `json:"routingGraphId,omitempty"`
	OSMSourceAsOf            string              `json:"osmSourceAsOf,omitempty"`
	OSMSourceSHA256          string              `json:"osmSourceSHA256,omitempty"`
	PermitDistrictSourceAsOf string              `json:"permitDistrictSourceAsOf,omitempty"`
	PermitDistrictFeatures   int                 `json:"permitDistrictFeatures,omitempty"`
	PermitDistrictExcluded   int                 `json:"permitDistrictExcluded,omitempty"`
	PermitDistrictMap        json.RawMessage     `json:"permitDistrictMap,omitempty"`
	Overview                 []OverviewLine      `json:"overview"`
	MapCurbs                 []MapParkingFeature `json:"mapCurbs,omitempty"`
	MapFacilities            []MapParkingFeature `json:"mapFacilities,omitempty"`
	ScopedCount              int                 `json:"scopedCount"`
	Searchable               int                 `json:"searchableCount"`
	Excluded                 int                 `json:"excludedCount"`
}

type Step struct {
	RadiusMeters int `json:"radiusMeters"`
	MatchCount   int `json:"matchCount"`
}

type Candidate struct {
	*Zone
	OSM                          *OSMRecord        `json:"osm,omitempty"`
	Sweeping                     *SweepingInfo     `json:"sweeping,omitempty"`
	ID                           string            `json:"id"`
	Kind                         string            `json:"kind"`
	Meter                        *occupancy.Meter  `json:"meter,omitempty"`
	PermitDistrict               string            `json:"permitDistrict,omitempty"`
	Rank                         CandidateRank     `json:"rank"`
	Routing                      *CandidateRouting `json:"routing,omitempty"`
	DistanceMeters               float64           `json:"distanceMeters"`
	Group                        string            `json:"group"`
	LegalEligibility             string            `json:"legalEligibility"`
	Cost                         string            `json:"cost"`
	VehicleFit                   string            `json:"vehicleFit"`
	Occupancy                    string            `json:"occupancy"`
	PredictedArrivalAvailability string            `json:"predictedArrivalAvailability"`
}

const (
	curbSegment = "CURB_SEGMENT"
	meterSpace  = "METER_SPACE"
	osmCurb     = "OSM_CURB"
	facility    = "PARKING_FACILITY"
)

type SourceCounts struct {
	MeterSpaces  int `json:"meterSpaces"`
	CurbSegments int `json:"curbSegments"`
	OSMCurbs     int `json:"osmCurbs,omitempty"`
	Facilities   int `json:"facilities,omitempty"`
}

type Result struct {
	Ranking        RankPolicy              `json:"ranking"`
	SnapshotSHA256 string                  `json:"snapshotSHA256"`
	Steps          []Step                  `json:"steps"`
	StopReason     string                  `json:"stopReason"`
	Target         int                     `json:"targetCount"`
	Cap            int                     `json:"resultCap"`
	Truncated      bool                    `json:"truncated"`
	StayMinutes    *int                    `json:"stayMinutes,omitempty"`
	DepartureAt    time.Time               `json:"departureAt"`
	Nearby         SourceCounts            `json:"nearby"`
	MeterSnapshot  *occupancy.Snapshot     `json:"meterSnapshot,omitempty"`
	MeterCounts    *occupancy.NearbyCounts `json:"meterCounts,omitempty"`
	Candidates     []Candidate             `json:"candidates"`
	RoutingGraphID string                  `json:"routingGraphId,omitempty"`
	BatchTimings   *BatchTimings           `json:"batchTimings,omitempty"`
}

type Engine struct {
	meterFreshSeconds int
	pool              *pgxpool.Pool
	summary           Summary
	options           Options
	zones             map[string]Zone
	osm               map[string]OSMRecord
}

const tempSchema = `
CREATE TEMP TABLE private_search_zones (
	id text PRIMARY KEY,
 kind text NOT NULL,
 line public.geography(Geometry,4326) NOT NULL
		CHECK (public.ST_IsValid(line::public.geometry, 0))
);
CREATE INDEX ON private_search_zones USING gist (line);`

func Open(ctx context.Context, cfg *pgxpool.Config, corpus Corpus, digest string, options Options) (*Engine, error) {
	if !options.valid() || !shaPattern.MatchString(digest) || corpus.validate() != nil {
		return nil, errCorpus
	}
	e := &Engine{
		options: options, zones: make(map[string]Zone), osm: make(map[string]OSMRecord),
		summary: Summary{MapBounds: options.MapBounds, Provenance: corpus.Provenance, SnapshotSHA256: digest,
			ScopedCount: len(corpus.Zones), Overview: []OverviewLine{}},
	}
	type row struct{ id, geometry, kind string }
	rows := make([]row, 0, len(corpus.Zones))
	bounds := [4]float64{180, 85, -180, -85}
	for _, z := range corpus.Zones {
		if z.QA == "EXCLUDED" {
			e.summary.Excluded++
			continue
		}
		raw, err := json.Marshal(z.Geometry)
		if err != nil {
			return nil, errCorpus
		}
		e.zones[z.ID] = z
		rows = append(rows, row{id: z.ID, geometry: string(raw), kind: curbSegment})
		for _, p := range z.Geometry.Coordinates {
			bounds = [4]float64{min(bounds[0], p[0]), min(bounds[1], p[1]), max(bounds[2], p[0]), max(bounds[3], p[1])}
		}
	}
	e.summary.Searchable = len(rows)
	if len(rows) > 0 {
		if bounds[2]-bounds[0] > 0.25 || bounds[3]-bounds[1] > 0.25 {
			return nil, errCorpus
		}
		e.summary.Bounds = &bounds
	}
	// Thin the initial display to a bounded overview. Search considers all
	// eligible rows. IDs are stable and the same snapshot backs both views.
	const overviewLimit = 200
	for i := range min(len(rows), overviewLimit) {
		z := e.zones[rows[i*len(rows)/min(len(rows), overviewLimit)].id]
		e.summary.Overview = append(e.summary.Overview, OverviewLine{z.ID, z.Geometry, z.QA})
	}

	if corpus.osm != nil {
		source := corpus.osm
		e.summary.OSMSourceAsOf, e.summary.OSMSourceSHA256 = source.SourceAsOf, source.SourceSHA256
		sum := sha256.Sum256([]byte(digest + ":" + source.digest))
		e.summary.SnapshotSHA256 = hex.EncodeToString(sum[:])
		for _, record := range source.Records {
			id := record.identity()
			kind := osmCurb
			var geometry any = record.Geometry
			if record.Point != nil {
				kind = facility
				geometry = struct {
					Type        string `json:"type"`
					Coordinates Point  `json:"coordinates"`
				}{"Point", *record.Point}
			}
			raw, err := json.Marshal(geometry)
			if err != nil {
				return nil, errCorpus
			}
			e.osm[id] = record
			feature := MapParkingFeature{ID: id, Kind: kind, OSM: record}
			if kind == facility {
				e.summary.MapFacilities = append(e.summary.MapFacilities, feature)
			} else {
				e.summary.MapCurbs = append(e.summary.MapCurbs, feature)
			}
			rows = append(rows, row{id, string(raw), kind})
		}
	}

	if corpus.ppd != nil {
		e.summary.PermitDistrictSourceAsOf = corpus.ppd.SourceAsOf
		sum := sha256.Sum256([]byte(e.summary.SnapshotSHA256 + ":ppd:" + corpus.ppd.digest))
		e.summary.SnapshotSHA256 = hex.EncodeToString(sum[:])
	}

	cfg = cfg.Copy()
	cfg.MaxConns = 2
	cfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		tx, err := conn.Begin(ctx)
		if err != nil {
			return err
		}
		defer rollback(tx)
		if _, err := tx.Exec(ctx, tempSchema); err != nil {
			return err
		}
		// The source hashes and memberships are checked before staging.
		// Use bind parameters, including each JSON geometry.
		var batch pgx.Batch
		for _, row := range rows {
			batch.Queue(`INSERT INTO pg_temp.private_search_zones VALUES
				($1, $2, public.ST_SetSRID(public.ST_GeomFromGeoJSON($3::text),4326)::public.geography)`,
				row.id, row.kind, row.geometry)
		}
		if err := tx.SendBatch(ctx, &batch).Close(); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `ANALYZE pg_temp.private_search_zones`); err != nil {
			return err
		}
		if corpus.ppd != nil {
			if err := stagePermitDistricts(ctx, tx, corpus.ppd); err != nil {
				return err
			}
		}
		return tx.Commit(ctx)
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	if corpus.ppd != nil {
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_temp.private_permit_districts`).Scan(&e.summary.PermitDistrictFeatures); err != nil {
			pool.Close()
			return nil, err
		}
		e.summary.PermitDistrictExcluded = len(corpus.ppd.Records) - e.summary.PermitDistrictFeatures
		bounds := occupancy.RegionalBrowseBounds()
		if err := pool.QueryRow(ctx, `WITH extent AS (SELECT public.ST_MakeEnvelope($1,$2,$3,$4,4326) AS shape),
			visible AS (SELECT id, public.ST_CollectionExtract(public.ST_Intersection(area,shape),3) AS geometry
				FROM pg_temp.private_permit_districts CROSS JOIN extent WHERE area && shape)
			SELECT jsonb_build_object('type','FeatureCollection','features',coalesce(jsonb_agg(
				jsonb_build_object('type','Feature','geometry',public.ST_AsGeoJSON(geometry)::jsonb,
				'properties',jsonb_build_object('district','PPD ' || id)) ORDER BY id), '[]'::jsonb))
			FROM visible WHERE NOT public.ST_IsEmpty(geometry)`, bounds[0], bounds[1], bounds[2], bounds[3]).Scan(&e.summary.PermitDistrictMap); err != nil {
			pool.Close()
			return nil, err
		}
	}
	e.pool = pool
	return e, nil
}

func rollback(tx pgx.Tx) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = tx.Rollback(ctx)
}

func (e *Engine) Close() { e.pool.Close() }

var ErrRequest = errors.New("invalid destination, journey, stay or ranking mode")

const radiusSQL = `
WITH point AS (
	SELECT public.ST_SetSRID(public.ST_MakePoint($1,$2),4326)::public.geography AS location
)
SELECT id, kind, distance, total FROM (
	SELECT id, kind, distance, count(*) OVER (PARTITION BY kind) AS total,
		row_number() OVER (PARTITION BY kind ORDER BY distance, id) AS position
	FROM (
		SELECT id, kind, public.ST_Distance(line,location) AS distance
		FROM pg_temp.private_search_zones CROSS JOIN point
		WHERE public.ST_DWithin(line,location,$3)
		  AND ($5 = '' OR (kind = 'PARKING_FACILITY') = ($5 = 'garage'))
	) AS hits
) AS ranked WHERE position <= $4 ORDER BY distance,id`

func (e *Engine) Search(ctx context.Context, req Request) (Result, error) {
	r := e.options.Home
	if req.Journey == "out" {
		r = e.options.Out
	} else if req.Journey != "home" {
		return Result{}, ErrRequest
	}
	if (req.ParkingType != "" && req.ParkingType != "street" && req.ParkingType != "garage") ||
		(req.VacantOnly && e.meterFreshSeconds == 0) || !req.RankMode.valid() || req.Destination == nil || !req.Destination.valid() || (req.Origin != nil && !req.Origin.valid()) ||
		(req.DepartureAt != nil && (req.DepartureAt.IsZero() || req.DepartureAt.Year() < 1 || req.DepartureAt.Year() >= 9999)) ||
		(req.StayMinutes != nil && (*req.StayMinutes < 1 || *req.StayMinutes > 10080)) {
		return Result{}, ErrRequest
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	tx, err := e.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return Result{}, err
	}
	defer rollback(tx)
	result := Result{
		SnapshotSHA256: e.summary.SnapshotSHA256, Target: e.options.Target, Cap: e.options.Cap, StayMinutes: req.StayMinutes,
		DepartureAt: time.Now().UTC(),
	}
	if req.DepartureAt != nil {
		result.DepartureAt = req.DepartureAt.UTC()
	}
	if e.meterFreshSeconds > 0 {
		snapshot, err := occupancy.ReadSnapshot(ctx, tx, e.meterFreshSeconds)
		if err == nil {
			result.MeterSnapshot = &snapshot
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return Result{}, err
		}
	}
	for radius := r.Initial; ; radius = min(radius*e.options.Factor, r.Maximum) {
		hits, err := tx.Query(ctx, radiusSQL, req.Destination[0], req.Destination[1], radius, e.options.Cap, req.ParkingType)
		if err != nil {
			return Result{}, err
		}
		var counts SourceCounts
		candidates := make([]Candidate, 0, e.options.Cap)
		var id, kind string
		var distance float64
		var total int
		_, err = pgx.ForEachRow(hits, []any{&id, &kind, &distance, &total}, func() error {
			candidate := Candidate{ID: id, Kind: kind, DistanceMeters: distance,
				Group: incompleteDiscovery, LegalEligibility: "UNKNOWN", Cost: "UNKNOWN", VehicleFit: "UNKNOWN",
				Occupancy: "UNKNOWN", PredictedArrivalAvailability: "UNKNOWN"}
			switch kind {
			case curbSegment:
				zone, ok := e.zones[id]
				if !ok {
					return errCorpus
				}
				counts.CurbSegments = total
				candidate.Zone = &zone
				if zone.QA == "ACCEPTED" {
					candidate.Group = potentialDiscovery
				}
			case osmCurb, facility:
				record, ok := e.osm[id]
				if !ok {
					return errCorpus
				}
				candidate.OSM = &record
				if kind == osmCurb {
					counts.OSMCurbs = total
				} else {
					counts.Facilities = total
				}
			default:
				return errCorpus
			}
			candidates = append(candidates, candidate)
			return nil
		})
		if err != nil {
			return Result{}, err
		}
		var meters []occupancy.NearbyMeter
		var meterCounts occupancy.NearbyCounts
		if result.MeterSnapshot != nil && req.ParkingType != "garage" {
			meters, meterCounts, err = occupancy.Nearby(ctx, tx, *result.MeterSnapshot, occupancy.Point(*req.Destination), radius, e.options.Cap)
			if err != nil {
				return Result{}, err
			}
			counts.MeterSpaces = meterCounts.Total
			result.MeterCounts = &meterCounts
		}
		matched := counts.CurbSegments + counts.OSMCurbs + counts.Facilities + counts.MeterSpaces
		if req.VacantOnly {
			matched = meterCounts.Vacant
		}
		result.Steps = append(result.Steps, Step{radius, matched})
		// The nearby meter count alone must not stop a residential search
		// before any mapped curb side has been found.
		lookForCurb := req.ParkingType != "garage" && req.Journey == "home" && !req.VacantOnly && len(e.osm) != 0 && counts.OSMCurbs == 0
		if (matched < e.options.Target || lookForCurb) && radius < r.Maximum {
			continue
		}
		result.StopReason = "RADIUS_LIMIT"
		if matched >= e.options.Target {
			result.StopReason = "CANDIDATE_TARGET"
		}
		result.Nearby = counts
		if req.VacantOnly {
			candidates = candidates[:0]
			meters = meters[:min(len(meters), meterCounts.Vacant)]
		} else {
			candidates, meters = shortlist(prioritizeFallback(candidates), meters, e.options.Cap)
		}
		for _, meter := range meters {
			candidates = append(candidates, Candidate{ID: "meter:" + meter.ID, Kind: meterSpace, DistanceMeters: meter.Distance,
				Group: potentialDiscovery, LegalEligibility: "UNKNOWN", Cost: "UNKNOWN", VehicleFit: "UNKNOWN",
				Occupancy: "UNKNOWN", PredictedArrivalAvailability: "UNKNOWN"})
		}
		result.Candidates = candidates
		if len(meters) > 0 {
			if err := attachMeters(ctx, tx, *result.MeterSnapshot, result.Candidates); err != nil {
				return Result{}, err
			}
		}
		if e.summary.PermitDistrictFeatures > 0 && len(result.Candidates) > 0 {
			if err := attachPermitDistricts(ctx, tx, result.Candidates); err != nil {
				return Result{}, err
			}
		}
		result.Truncated = matched > len(result.Candidates)
		if err := tx.Commit(ctx); err != nil {
			return Result{}, err
		}
		return result, nil
	}
}

// Reserve the first mapped curb and facility within the chosen search radius.
func prioritizeFallback(candidates []Candidate) []Candidate {
	first := 0
	for _, kind := range []string{osmCurb, facility} {
		for i := first; i < len(candidates); i++ {
			if candidates[i].Kind == kind {
				row := candidates[i]
				copy(candidates[first+1:i+1], candidates[first:i])
				candidates[first] = row
				first++
				break
			}
		}
	}
	return candidates
}

func shortlist(curbs []Candidate, meters []occupancy.NearbyMeter, cap int) ([]Candidate, []occupancy.NearbyMeter) {
	// A stable share for each source keeps selected curbs routable while meter
	// freshness changes. A source can use another source's unused share.
	curbCount := min(len(curbs), cap/2)
	meterCount := min(len(meters), cap-curbCount)
	curbCount = min(len(curbs), cap-meterCount)
	return curbs[:curbCount], meters[:meterCount]
}

func attachMeters(ctx context.Context, tx pgx.Tx, snapshot occupancy.Snapshot, candidates []Candidate) error {
	ids := make([]string, 0, len(candidates))
	for _, candidate := range candidates {
		if candidate.Kind == meterSpace {
			ids = append(ids, candidate.ID[len("meter:"):])
		}
	}
	meters, err := occupancy.ReadMeters(ctx, tx, snapshot, ids)
	if err != nil {
		return err
	}
	byID := make(map[string]*occupancy.Meter, len(meters))
	for i := range meters {
		byID["meter:"+meters[i].ID] = &meters[i]
	}
	for i := range candidates {
		if candidates[i].Kind == meterSpace {
			candidates[i].Meter = byID[candidates[i].ID]
			if candidates[i].Meter == nil {
				return errors.New("meter missing from search inventory")
			}
			candidates[i].Occupancy = candidates[i].Meter.Status
		}
	}
	return nil
}
