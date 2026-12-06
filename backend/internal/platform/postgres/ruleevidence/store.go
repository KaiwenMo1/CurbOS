package ruleevidence

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"

	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Identity locates one explicitly selected version and its frozen M2
// target. Its presence in storage conveys no current-use authorization.
type Identity struct {
	ID, Scope, Release, Batch, Zone string
}

const exactUTC = "2006-01-02T15:04:05.000000000Z"

// StoreV1 requires the exact ordered Go JSON representation. The
// equality check rejects duplicate or mis-cased fields and time strings that
// the standard decoder would otherwise silently normalize.
func StoreV1(ctx context.Context, writer *pgxpool.Pool, target Identity, payload []byte) error {
	manifest, err := regulations.DecodeReviewManifestV1(payload)
	if err != nil {
		return err
	}
	canonical, err := json.Marshal(manifest)
	if err != nil || !bytes.Equal(canonical, payload) {
		return errors.New("rule manifest v1 is not canonical")
	}
	digest, err := regulations.ReviewManifestDigest(manifest)
	if err != nil {
		return err
	}
	_, err = writer.Exec(ctx, `SELECT rules.store_rule_set_v1($1, $2, $3, $4, $5, $6, $7)`,
		target.ID, target.Scope, target.Release, target.Batch, target.Zone, hex.EncodeToString(digest[:]), string(canonical))
	return err
}

// ReadManifestV1 verifies an exact immutable payload for internal
// fixture inspection and review. Release eligibility is a separate gate.
func ReadManifestV1(ctx context.Context, reader *pgxpool.Pool, id string, expected [32]byte) (regulations.ReviewManifest, error) {
	var payload []byte
	var digest string
	const query = `SELECT manifest, manifest_sha256 FROM rules.rule_set_version
		WHERE rule_set_id = $1 AND codec_version = 1`
	if err := reader.QueryRow(ctx, query, id).Scan(&payload, &digest); err != nil {
		return regulations.ReviewManifest{}, err
	}
	return decodeManifestPin(payload, digest, expected)
}

func decodeManifestPin(payload []byte, digest string, expected [32]byte) (regulations.ReviewManifest, error) {
	manifest, err := regulations.DecodeReviewManifestV1(payload)
	if err != nil {
		return regulations.ReviewManifest{}, err
	}
	actual, err := regulations.ReviewManifestDigest(manifest)
	if err != nil || actual != expected || digest != hex.EncodeToString(actual[:]) {
		return regulations.ReviewManifest{}, errors.New("rule manifest v1 digest mismatch")
	}
	return manifest, nil
}

// AttestV1 persists the reviewer-selected digest only after verifying
// the same typed manifest from storage. PostgreSQL records the login identity.
func AttestV1(ctx context.Context, reviewer *pgxpool.Pool, reviewID, ruleSetID string, digest [32]byte, validity regulations.Stay) error {
	start, end := validity.Start.UTC(), validity.End.UTC()
	if start.IsZero() || end.IsZero() || !start.Before(end) || start.Year() < 1 || end.Year() > 9999 {
		return errors.New("invalid rule review validity")
	}
	if _, err := ReadManifestV1(ctx, reviewer, ruleSetID, digest); err != nil {
		return err
	}
	_, err := reviewer.Exec(ctx, `SELECT rules.attest_rule_set_v1($1, $2, $3, $4, $5)`,
		reviewID, ruleSetID, hex.EncodeToString(digest[:]), start.Format(exactUTC), end.Format(exactUTC))
	return err
}
