package ruleevidence

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	AuditReplayUnavailable   regulations.ReasonCode = "AUDIT_REPLAY_UNAVAILABLE"
	HistoricalSyntheticAudit                        = "HISTORICAL_SYNTHETIC_AUDIT"
	replayVersion                                   = 1
)

// ReplayReceipt is retained by the internal caller. It pins a completed
// synthetic evaluation. Possession of a receipt conveys no database access.
type ReplayReceipt struct {
	Version           int
	Request           EvaluationRequest
	ActivationVersion int64
	AuthorizedAt      time.Time
	EvidenceSHA256    [32]byte
	ResultSHA256      [32]byte
}

type ReplayResult struct {
	Purpose               string
	CurrentUseEligible    bool
	Result                regulations.Result
	Version               *VersionIdentity
	AssessmentAt          time.Time
	OriginalAuthorizedAt  time.Time
	AuditRightsObservedAt time.Time
}

// Replay reads immutable evidence as a separately authorized synthetic audit.
// The present rights observation applies to this audit only.
func Replay(ctx context.Context, auditor *pgxpool.Pool, receipt ReplayReceipt) ReplayResult {
	unavailable := ReplayResult{
		Purpose: HistoricalSyntheticAudit, Result: denied(regulations.Failed, AuditReplayUnavailable),
	}
	request := receipt.Request
	if auditor == nil || ctx.Err() != nil || receipt.Version != replayVersion || !request.valid() ||
		receipt.ActivationVersion <= 0 || receipt.AuthorizedAt.IsZero() ||
		receipt.EvidenceSHA256 == ([32]byte{}) || receipt.ResultSHA256 == ([32]byte{}) {
		return unavailable
	}

	const query = `SELECT rules.read_replay_pin_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)`
	var pin evaluationPin
	if err := auditor.QueryRow(ctx, query, request.Scope, request.Release, request.Batch,
		request.Zone, request.ID, request.ReviewID, hex.EncodeToString(request.ManifestSHA256[:]),
		receipt.ActivationVersion, receipt.AuthorizedAt).Scan(&pin); err != nil ||
		pin.ObservedAt.IsZero() || bindingDigest(pin.Binding) != receipt.EvidenceSHA256 {
		return unavailable
	}
	observedAt := pin.ObservedAt.UTC()
	// Replay tests original review validity. The SQL statement separately
	// checks whether current rights permit access to the historical evidence.
	pin.ObservedAt = receipt.AuthorizedAt.UTC()
	manifest, review, ok := pin.validate(request)
	if !ok || ctx.Err() != nil {
		return unavailable
	}
	result := regulations.EvaluateReviewed(request.Input, manifest, &review)
	if ctx.Err() != nil || result.Status != regulations.Complete || receipt.resultDigest(result) != receipt.ResultSHA256 {
		return unavailable
	}

	return ReplayResult{
		Purpose: HistoricalSyntheticAudit, Result: result,
		Version: &VersionIdentity{
			Identity: request.Identity, ReviewID: request.ReviewID, ManifestVersion: manifest.Version,
			ManifestSHA256: request.ManifestSHA256, Target: manifest.Target,
		},
		AssessmentAt: request.Input.AssessAt.UTC(), OriginalAuthorizedAt: receipt.AuthorizedAt.UTC(),
		AuditRightsObservedAt: observedAt,
	}
}

func (receipt ReplayReceipt) resultDigest(result regulations.Result) [32]byte {
	receipt.ResultSHA256 = [32]byte{}
	return typedDigest(struct {
		Receipt ReplayReceipt
		Result  regulations.Result
	}{receipt, result})
}

func bindingDigest(body json.RawMessage) [32]byte {
	var binding snapshotBinding
	if err := json.Unmarshal(body, &binding); err != nil {
		return [32]byte{}
	}
	return typedDigest(binding)
}

func typedDigest(value any) [32]byte {
	body, err := json.Marshal(value)
	if err != nil {
		return [32]byte{}
	}
	return sha256.Sum256(body)
}
