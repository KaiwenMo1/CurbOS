package occupancy

import (
	"context"
	"time"
)

const (
	Reachable           = "REACHABLE"
	ProviderUnavailable = "PROVIDER_UNAVAILABLE"
	ImportUnavailable   = "IMPORT_UNAVAILABLE"
)

type ProviderCheck struct {
	Status        string     `json:"status"`
	CheckedAt     *time.Time `json:"checkedAt,omitempty"`
	LastSuccessAt *time.Time `json:"lastSuccessAt,omitempty"`
}

// RecordProviderCheck keeps the most recent polling outcome independently of
// content-addressed poll receipts, which omit identical successful responses.
func (s Store) RecordProviderCheck(ctx context.Context, pin, status string, checked, next time.Time) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO meter_feed.provider_check AS previous
			(inventory_sha256,status,checked_at,next_check_at,last_success_at)
		VALUES ($1,$2,$3,$4,CASE WHEN $2='REACHABLE' THEN $3::timestamptz END)
		ON CONFLICT (inventory_sha256) DO UPDATE SET status=EXCLUDED.status,
			checked_at=EXCLUDED.checked_at,next_check_at=EXCLUDED.next_check_at,
			last_success_at=coalesce(EXCLUDED.last_success_at,previous.last_success_at)
		WHERE EXCLUDED.checked_at >= previous.checked_at`, pin, status, checked, next)
	return err
}
