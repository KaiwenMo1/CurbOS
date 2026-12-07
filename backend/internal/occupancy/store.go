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

type View struct {
	InventorySHA256 string    `json:"inventorySHA256"`
	EvidenceKind    string    `json:"evidenceKind"`
	InventoryAsOf   time.Time `json:"inventoryAsOf"`
	AsOf            time.Time `json:"asOf"`
	FreshSeconds    int       `json:"freshSeconds"`
	Truncated       bool      `json:"truncated"`
	ZoomIn          bool      `json:"zoomIn"`
	Meters          []Meter   `json:"meters"`
}

const viewLimit = 500

func (s Store) View(ctx context.Context, b Bounds, freshSeconds int, selected, pin string) (View, error) {
	out := View{FreshSeconds: freshSeconds, Meters: []Meter{}}
	tx, err := s.Pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	var observedCoverage bool
	err = tx.QueryRow(ctx, `SELECT p.sha256,i.evidence_kind,i.source_as_of,statement_timestamp(),
		EXISTS (SELECT 1 FROM meter_feed.poll WHERE inventory_sha256=p.sha256 AND joined_rows>0)
		FROM meter_feed.active_inventory p JOIN meter_feed.inventory i USING (sha256)`).
		Scan(&out.InventorySHA256, &out.EvidenceKind, &out.InventoryAsOf, &out.AsOf, &observedCoverage)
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
	const columns = `SELECT s.space_id,public.ST_X(s.geom),public.ST_Y(s.geom),s.blockface,
	   s.meter_type,s.rate_type,s.rate_range,s.time_limit,o.state,o.observed_at,o.ingested_at
	   FROM meter_feed.space s LEFT JOIN meter_feed.latest o USING (inventory_sha256,space_id)
	   WHERE s.inventory_sha256=$1 AND `
	var rows pgx.Rows
	if selected != "" {
		rows, err = tx.Query(ctx, columns+`s.space_id=$2`, out.InventorySHA256, selected)
	} else {
		rows, err = tx.Query(ctx, columns+`s.geom && public.ST_MakeEnvelope($2,$3,$4,$5,4326)
		      ORDER BY s.geom <-> public.ST_SetSRID(public.ST_MakePoint(($2+$4)/2,($3+$5)/2),4326),s.space_id LIMIT $6`,
			out.InventorySHA256, b[0], b[1], b[2], b[3], viewLimit+1)
	}
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var meter Meter
		var reported *string
		if err := rows.Scan(&meter.ID, &meter.Point[0], &meter.Point[1], &meter.Blockface, &meter.MeterType, &meter.RateType,
			&meter.RateRange, &meter.TimeLimit, &reported, &meter.ObservedAt, &meter.IngestedAt); err != nil {
			return out, err
		}
		meter.Status = "UNKNOWN"
		if observedCoverage {
			meter.Status = "NO_COVERAGE"
		}
		if reported != nil && meter.ObservedAt != nil {
			meter.Reported = *reported
			expires := meter.ObservedAt.Add(time.Duration(freshSeconds) * time.Second)
			meter.ExpiresAt = &expires
			meter.Status = meter.Reported
			if !out.AsOf.Before(expires) {
				meter.Status = "STALE"
			}
		}
		out.Meters = append(out.Meters, meter)
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	out.Truncated = len(out.Meters) > viewLimit
	out.Meters = out.Meters[:min(viewLimit, len(out.Meters))]
	return out, tx.Commit(ctx)
}
