package occupancy

import (
	"context"
	"errors"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	Pool *pgxpool.Pool
}

func (s Store) ActivateInventory(ctx context.Context, inventory Inventory) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	tag, err := tx.Exec(ctx, `
		INSERT INTO meter_feed.inventory VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		ON CONFLICT DO NOTHING`, inventory.Digest, InventoryURI, License, Attribution,
		inventory.RetrievedAt, inventory.SourceAsOf, inventory.Version, inventory.Kind)
	if err != nil {
		return err
	}
	if tag.RowsAffected() > 0 {
		_, err = tx.Exec(ctx, `CREATE TEMP TABLE meter_stage (
			space_id text, lng float8, lat float8, blockface text,
			meter_type text, rate_type text, rate_range text, time_limit text
		) ON COMMIT DROP`)
		if err != nil {
			return err
		}
		_, err = tx.CopyFrom(ctx, pgx.Identifier{"pg_temp", "meter_stage"},
			[]string{"space_id", "lng", "lat", "blockface", "meter_type", "rate_type", "rate_range", "time_limit"},
			pgx.CopyFromSlice(len(inventory.Spaces), func(i int) ([]any, error) {
				point := inventory.Spaces[i]
				return []any{point.ID, point.Point[0], point.Point[1], point.Blockface, point.MeterType,
					point.RateType, point.RateRange, point.TimeLimit}, nil
			}))
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO meter_feed.space
			SELECT $1, space_id, public.ST_SetSRID(public.ST_MakePoint(lng,lat),4326),
				blockface, meter_type, rate_type, rate_range, time_limit
			FROM pg_temp.meter_stage`, inventory.Digest)
		if err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO meter_feed.active_inventory VALUES (true,$1)
		ON CONFLICT (singleton) DO UPDATE SET sha256=EXCLUDED.sha256`, inventory.Digest)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s Store) ApplyPoll(ctx context.Context, inventory Inventory, raw []byte, at time.Time) error {
	observations, received, err := parsePoll(raw, at)
	if err != nil {
		return err
	}
	var ids, states []string
	var times []time.Time
	for _, row := range observations {
		ids, states, times = append(ids, row.ID), append(states, row.State), append(times, row.Time)
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var active string
	if err := tx.QueryRow(ctx, `SELECT sha256 FROM meter_feed.active_inventory FOR SHARE`).Scan(&active); err != nil {
		return err
	}
	if active != inventory.Digest {
		return errors.New("active meter inventory changed")
	}
	sha := checksum(raw)
	receipt, err := tx.Exec(ctx, `
		INSERT INTO meter_feed.poll
		SELECT $1,$2,$3,$4,$5,$6,count(*)
		FROM unnest($7::text[]) AS incoming(space_id)
		JOIN meter_feed.space s ON s.inventory_sha256=$5 AND s.space_id=incoming.space_id
		ON CONFLICT DO NOTHING`, sha, len(raw), at, LiveURI, active, received, ids)
	if err != nil || receipt.RowsAffected() == 0 {
		return err
	}
	_, err = tx.Exec(ctx, `
		WITH incoming AS MATERIALIZED (
		   SELECT DISTINCT i.space_id, i.observed_at, i.state
		   FROM unnest($4::text[], $5::timestamptz[], $6::text[]) AS i(space_id,observed_at,state)
		   JOIN meter_feed.space s ON s.inventory_sha256=$1 AND s.space_id=i.space_id
		), history AS (
		   INSERT INTO meter_feed.observation
		   SELECT $1,space_id,observed_at,$3,state,$2 FROM incoming
		   ON CONFLICT DO NOTHING
		), effective AS (
		   SELECT DISTINCT ON (space_id) space_id,observed_at,
		       CASE WHEN count(*)>1 THEN 'UNKNOWN' ELSE min(state) END AS state, count(*)>1 AS conflict
		   FROM incoming GROUP BY space_id,observed_at
		   ORDER BY space_id,observed_at DESC
		)
		INSERT INTO meter_feed.latest AS previous
		SELECT $1,space_id,observed_at,$3,state,conflict,$2 FROM effective
		ON CONFLICT (inventory_sha256,space_id) DO UPDATE SET
		    observed_at=EXCLUDED.observed_at, ingested_at=EXCLUDED.ingested_at, poll_sha256=EXCLUDED.poll_sha256,
		    state=CASE WHEN previous.observed_at=EXCLUDED.observed_at THEN 'UNKNOWN' ELSE EXCLUDED.state END,
		    conflict=previous.observed_at=EXCLUDED.observed_at OR EXCLUDED.conflict
		WHERE EXCLUDED.observed_at > previous.observed_at OR
		    (EXCLUDED.observed_at=previous.observed_at AND NOT previous.conflict
		     AND (EXCLUDED.conflict OR EXCLUDED.state<>previous.state))`, active, sha, at, ids, times, states)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type Bounds [4]float64

func (b Bounds) Valid() bool {
	return validPoint(Point{b[0], b[1]}) && validPoint(Point{b[2], b[3]}) &&
		b[0] < b[2] && b[1] < b[3]
}

type Meter struct {
	Space
	Status     string     `json:"status"`
	Reported   string     `json:"reported,omitempty"`
	ObservedAt *time.Time `json:"observedAt,omitempty"`
	IngestedAt *time.Time `json:"ingestedAt,omitempty"`
	ExpiresAt  *time.Time `json:"expiresAt,omitempty"`
}

type Snapshot struct {
	InventorySHA256  string        `json:"inventorySHA256"`
	EvidenceKind     string        `json:"evidenceKind"`
	InventoryAsOf    time.Time     `json:"inventoryAsOf"`
	AsOf             time.Time     `json:"asOf"`
	FreshSeconds     int           `json:"freshSeconds"`
	Provider         ProviderCheck `json:"provider"`
	observedCoverage bool
}

type View struct {
	Snapshot
	Nearby    *NearbyCounts `json:"nearby,omitempty"`
	Truncated bool          `json:"truncated"`
	ZoomIn    bool          `json:"zoomIn"`
	Meters    []Meter       `json:"meters"`
}

const viewLimit = 500

func RegionalBrowseBounds() Bounds {
	return Bounds{-118.475, 34.011, -118.202, 34.126}
}

func ReadSnapshot(ctx context.Context, tx pgx.Tx, freshSeconds int) (Snapshot, error) {
	out := Snapshot{FreshSeconds: freshSeconds}
	err := tx.QueryRow(ctx, `SELECT p.sha256,i.evidence_kind,i.source_as_of,transaction_timestamp(),
		EXISTS (SELECT 1 FROM meter_feed.poll WHERE inventory_sha256=p.sha256 AND joined_rows>0),
		CASE WHEN h.checked_at IS NULL THEN 'WAITING'
			WHEN transaction_timestamp() > h.next_check_at + interval '30 seconds' THEN 'CHECK_DELAYED'
			ELSE h.status END,h.checked_at,h.last_success_at
		FROM meter_feed.active_inventory p JOIN meter_feed.inventory i USING (sha256)
		LEFT JOIN meter_feed.provider_check h ON h.inventory_sha256=p.sha256`).
		Scan(&out.InventorySHA256, &out.EvidenceKind, &out.InventoryAsOf, &out.AsOf, &out.observedCoverage,
			&out.Provider.Status, &out.Provider.CheckedAt, &out.Provider.LastSuccessAt)
	return out, err
}

type NearbyMeter struct {
	ID       string
	Distance float64
}

type NearbyCounts struct {
	Total        int         `json:"total"`
	Vacant       int         `json:"vacant"`
	Occupied     int         `json:"occupied"`
	FreshUnknown int         `json:"freshUnknown"`
	Stale        int         `json:"stale"`
	Missing      int         `json:"missing"`
	Reported     StateCounts `json:"reported"`
	ExpiresAt    *time.Time  `json:"expiresAt,omitempty"`
}

const nearbyTotals = `
		SELECT space_id,distance,count(*) OVER(),count(*) FILTER (WHERE fresh='VACANT') OVER(),
			count(*) FILTER (WHERE fresh='OCCUPIED') OVER(),
			count(*) FILTER (WHERE fresh='UNKNOWN') OVER(),
			count(*) FILTER (WHERE observed_at<=$6) OVER(),
			count(*) FILTER (WHERE observed_at IS NULL) OVER(),
			count(*) FILTER (WHERE state='VACANT') OVER(),
			count(*) FILTER (WHERE state='OCCUPIED') OVER(),
			count(*) FILTER (WHERE state='UNKNOWN') OVER(),
			min(observed_at) FILTER (WHERE fresh IS NOT NULL) OVER() FROM matches`

// Nearby uses the same ellipsoidal distances as curb segments and prefers
// fresh vacancies. Its counts describe the full radius before the hit limit.
func Nearby(ctx context.Context, tx pgx.Tx, snapshot Snapshot, destination Point, radius, cap int) ([]NearbyMeter, NearbyCounts, error) {
	rows, err := tx.Query(ctx, `
		WITH point AS (SELECT public.ST_SetSRID(public.ST_MakePoint($1,$2),4326)::public.geography AS location),
		matches AS (
			SELECT s.space_id, public.ST_Distance(s.geom::public.geography,location) AS distance,o.observed_at,o.state,
				CASE WHEN o.observed_at>$6 THEN o.state END AS fresh
			FROM meter_feed.space s LEFT JOIN meter_feed.latest o USING (inventory_sha256,space_id) CROSS JOIN point
			WHERE s.inventory_sha256=$3 AND public.ST_DWithin(s.geom::public.geography,location,$4)
		)`+nearbyTotals+` ORDER BY (fresh IS NOT DISTINCT FROM 'VACANT') DESC,distance,space_id LIMIT $5`, destination[0], destination[1], snapshot.InventorySHA256, radius, cap, snapshot.freshCutoff())
	if err != nil {
		return nil, NearbyCounts{}, err
	}
	return readNearby(rows, snapshot, cap)
}

func (snapshot Snapshot) freshCutoff() time.Time {
	return snapshot.AsOf.Add(-time.Duration(snapshot.FreshSeconds) * time.Second)
}

func readNearby(rows pgx.Rows, snapshot Snapshot, cap int) ([]NearbyMeter, NearbyCounts, error) {
	var item NearbyMeter
	var counts NearbyCounts
	var oldestFresh *time.Time
	hits := make([]NearbyMeter, 0, cap)
	_, err := pgx.ForEachRow(rows, []any{
		&item.ID, &item.Distance, &counts.Total, &counts.Vacant, &counts.Occupied,
		&counts.FreshUnknown, &counts.Stale, &counts.Missing,
		&counts.Reported.Vacant, &counts.Reported.Occupied, &counts.Reported.Unknown, &oldestFresh,
	}, func() error {
		hits = append(hits, item)
		return nil
	})
	if oldestFresh != nil {
		expires := oldestFresh.Add(time.Duration(snapshot.FreshSeconds) * time.Second)
		counts.ExpiresAt = &expires
	}
	return hits, counts, err
}

// Explore uses the approved central LA basemap extent and the active
// inventory. It returns at most 30 fresh candidates in newest-first order.
func (s Store) Explore(ctx context.Context, freshSeconds int) (View, error) {
	const cap = 30
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return View{}, err
	}
	defer tx.Rollback(ctx)
	out := View{Meters: []Meter{}}
	out.Snapshot, err = ReadSnapshot(ctx, tx, freshSeconds)
	if err != nil {
		return out, err
	}
	region := RegionalBrowseBounds()
	rows, err := tx.Query(ctx, `
		WITH matches AS (
			SELECT s.space_id,0::double precision AS distance,o.observed_at,o.state,
				CASE WHEN o.observed_at>$6 THEN o.state END AS fresh
			FROM meter_feed.space s LEFT JOIN meter_feed.latest o USING (inventory_sha256,space_id)
			WHERE s.inventory_sha256=$3 AND s.geom && public.ST_MakeEnvelope($1,$2,$4,$7,4326)
		)`+nearbyTotals+` ORDER BY (fresh IS NOT DISTINCT FROM 'VACANT') DESC,observed_at DESC NULLS LAST,space_id LIMIT $5`,
		region[0], region[1], out.InventorySHA256, region[2], cap, out.freshCutoff(), region[3])
	if err != nil {
		return out, err
	}
	hits, counts, err := readNearby(rows, out.Snapshot, cap)
	if err != nil {
		return out, err
	}
	out.Nearby = &counts
	ids := make([]string, min(len(hits), counts.Vacant))
	for i := range ids {
		ids[i] = hits[i].ID
	}
	if len(ids) > 0 {
		meters, err := ReadMeters(ctx, tx, out.Snapshot, ids)
		if err != nil {
			return out, err
		}
		byID := make(map[string]Meter, len(meters))
		for _, m := range meters {
			byID[m.ID] = m
		}
		for _, id := range ids {
			out.Meters = append(out.Meters, byID[id])
		}
	}
	out.Truncated = counts.Vacant > cap
	return out, tx.Commit(ctx)
}

func ReadMeters(ctx context.Context, tx pgx.Tx, snapshot Snapshot, ids []string) ([]Meter, error) {
	return meterRows(ctx, tx, snapshot, `s.space_id=ANY($2::text[])`, ids)
}

// Observe reads a bounded, inventory-pinned selection independently of the map
// viewport. With no selection, it refreshes the radius counts only.
func (s Store) Observe(ctx context.Context, freshSeconds int, pin string, ids []string, destination Point, radius int) (View, error) {
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return View{}, err
	}
	defer tx.Rollback(ctx)
	out := View{}
	out.Snapshot, err = ReadSnapshot(ctx, tx, freshSeconds)
	if err != nil {
		return View{}, err
	}
	if out.InventorySHA256 != pin {
		return View{}, pgx.ErrNoRows
	}
	out.Meters, err = ReadMeters(ctx, tx, out.Snapshot, ids)
	if err != nil {
		return View{}, err
	}
	_, counts, err := Nearby(ctx, tx, out.Snapshot, destination, radius, 1)
	if err != nil {
		return View{}, err
	}
	out.Nearby = &counts
	return out, tx.Commit(ctx)
}

func (s Store) View(ctx context.Context, b Bounds, freshSeconds int, selected, pin string) (View, error) {
	out := View{Meters: []Meter{}}
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	out.Snapshot, err = ReadSnapshot(ctx, tx, freshSeconds)
	if err != nil {
		return out, err
	}
	if selected != "" && out.InventorySHA256 != pin {
		return out, pgx.ErrNoRows
	}
	if selected == "" && (math.Abs(b[2]-b[0]) > .085 || math.Abs(b[3]-b[1]) > .085) {
		out.ZoomIn = true
		return out, tx.Commit(ctx)
	}
	if selected != "" {
		out.Meters, err = ReadMeters(ctx, tx, out.Snapshot, []string{selected})
	} else {
		out.Meters, err = meterRows(ctx, tx, out.Snapshot, `s.geom && public.ST_MakeEnvelope($2,$3,$4,$5,4326)
		      ORDER BY s.geom <-> public.ST_SetSRID(public.ST_MakePoint(($2+$4)/2,($3+$5)/2),4326),s.space_id LIMIT $6`,
			b[0], b[1], b[2], b[3], viewLimit+1)
	}
	if err != nil {
		return out, err
	}
	out.Truncated = len(out.Meters) > viewLimit
	out.Meters = out.Meters[:min(viewLimit, len(out.Meters))]
	return out, tx.Commit(ctx)
}

// Browse returns a viewport subset of the approved region, with reports ahead
// of the display cap. It never needs to load the surrounding meter inventory.
func (s Store) Browse(ctx context.Context, b Bounds, freshSeconds int, recent bool) (View, error) {
	out := View{Meters: []Meter{}, Nearby: &NearbyCounts{}}
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	out.Snapshot, err = ReadSnapshot(ctx, tx, freshSeconds)
	if err != nil {
		return out, err
	}
	browseRegion := RegionalBrowseBounds()
	b = Bounds{max(b[0], browseRegion[0]), max(b[1], browseRegion[1]), min(b[2], browseRegion[2]), min(b[3], browseRegion[3])}
	if !b.Valid() {
		return out, tx.Commit(ctx)
	}
	const envelope = `s.geom && public.ST_MakeEnvelope($2,$3,$4,$5,4326)`
	cutoff := out.freshCutoff()
	rows, err := tx.Query(ctx, `WITH matches AS (
		SELECT s.space_id,0::double precision AS distance,o.observed_at,o.state,
			CASE WHEN o.observed_at>$6 THEN o.state END AS fresh
		FROM meter_feed.space s LEFT JOIN meter_feed.latest o USING (inventory_sha256,space_id)
		WHERE s.inventory_sha256=$1 AND `+envelope+`)`+nearbyTotals+` LIMIT 1`,
		out.InventorySHA256, b[0], b[1], b[2], b[3], cutoff)
	if err != nil {
		return out, err
	}
	_, counts, err := readNearby(rows, out.Snapshot, 1)
	if err != nil {
		return out, err
	}
	out.Nearby = &counts
	if recent {
		out.Meters, err = meterRows(ctx, tx, out.Snapshot, envelope+`
			AND o.observed_at<=$6 AND o.observed_at>$7 AND o.state IN ('VACANT','OCCUPIED')
			ORDER BY o.observed_at DESC,s.space_id LIMIT $8`,
			b[0], b[1], b[2], b[3], cutoff, out.AsOf.Add(-time.Hour), viewLimit+1)
	} else {
		out.Meters, err = meterRows(ctx, tx, out.Snapshot, envelope+`
			AND o.observed_at>$6 AND o.state='VACANT' ORDER BY o.observed_at DESC,s.space_id LIMIT $7`,
			b[0], b[1], b[2], b[3], cutoff, viewLimit+1)
	}
	if err != nil {
		return out, err
	}
	out.Truncated = len(out.Meters) > viewLimit
	out.Meters = out.Meters[:min(viewLimit, len(out.Meters))]
	return out, tx.Commit(ctx)
}

func meterRows(ctx context.Context, tx pgx.Tx, snapshot Snapshot, predicate string, args ...any) ([]Meter, error) {
	const columns = `SELECT s.space_id,public.ST_X(s.geom),public.ST_Y(s.geom),s.blockface,
	   s.meter_type,s.rate_type,s.rate_range,s.time_limit,o.state,o.observed_at,o.ingested_at
	   FROM meter_feed.space s LEFT JOIN meter_feed.latest o USING (inventory_sha256,space_id)
	   WHERE s.inventory_sha256=$1 AND `
	rows, err := tx.Query(ctx, columns+predicate, append([]any{snapshot.InventorySHA256}, args...)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	meters := []Meter{}
	for rows.Next() {
		var meter Meter
		var reported *string
		if err := rows.Scan(&meter.ID, &meter.Point[0], &meter.Point[1], &meter.Blockface, &meter.MeterType, &meter.RateType,
			&meter.RateRange, &meter.TimeLimit, &reported, &meter.ObservedAt, &meter.IngestedAt); err != nil {
			return nil, err
		}
		meter.Status = "UNKNOWN"
		if snapshot.observedCoverage {
			meter.Status = "NO_COVERAGE"
		}
		if reported != nil && meter.ObservedAt != nil {
			meter.Reported = *reported
			expires := meter.ObservedAt.Add(time.Duration(snapshot.FreshSeconds) * time.Second)
			meter.ExpiresAt = &expires
			meter.Status = meter.Reported
			if !snapshot.AsOf.Before(expires) {
				meter.Status = "STALE"
			}
		}
		meters = append(meters, meter)
	}
	return meters, rows.Err()
}
