package ruleevidence

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	NoEligibleRelease   regulations.ReasonCode = "NO_ELIGIBLE_RELEASE"
	EvidenceRevoked     regulations.ReasonCode = "EVIDENCE_REVOKED"
	EvaluationCancelled regulations.ReasonCode = "EVALUATION_CANCELLED"
	SnapshotUnavailable regulations.ReasonCode = "SNAPSHOT_UNAVAILABLE"

	eligible regulations.ReasonCode = "ELIGIBLE"
)

// EvaluationRequest explicitly selects one reviewed version of one oriented
// synthetic Zone. The supplied assessment clock is part of that evaluation.
type EvaluationRequest struct {
	Identity
	ReviewID       string
	ManifestSHA256 [32]byte
	Input          regulations.ReviewedInput
}

type VersionIdentity struct {
	Identity
	ReviewID        string
	ManifestVersion string
	ManifestSHA256  [32]byte
	Target          regulations.SyntheticTarget
}

type AuthorizationObservation struct {
	ObservedAt        time.Time
	IsCurrent         bool
	ActivationVersion int64
	PointerVersion    int64
	ReviewGeneration  int64
}

type Evaluation struct {
	Result                  regulations.Result
	AssessmentAt            time.Time
	AuthorizationObservedAt time.Time
	// Only an authorized complete result carries exact versions and proof.
	Version          *VersionIdentity
	LoadedSnapshotAt time.Time
	AtLoad           *AuthorizationObservation
	Authorization    *AuthorizationObservation
	Receipt          *ReplayReceipt
}

type observationRow struct {
	ObservedAt        time.Time              `json:"observed_at"`
	Code              regulations.ReasonCode `json:"code"`
	IsCurrent         bool                   `json:"is_current"`
	ActivationVersion int64                  `json:"activation_version"`
	PointerVersion    int64                  `json:"pointer_version"`
	ReviewGeneration  int64                  `json:"review_generation"`
}

func (row observationRow) observation() AuthorizationObservation {
	return AuthorizationObservation{
		ObservedAt: row.ObservedAt.UTC(), IsCurrent: row.IsCurrent, ActivationVersion: row.ActivationVersion,
		PointerVersion: row.PointerVersion, ReviewGeneration: row.ReviewGeneration,
	}
}

type evaluationPin struct {
	observationRow
	snapshotAt time.Time
	manifest   regulations.ReviewManifest
	review     regulations.ReviewRecord
	Binding    json.RawMessage `json:"binding"`
	Manifest   json.RawMessage `json:"manifest"`
}

const pinQuery = `SELECT rules.read_evaluation_pin_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`

func pinArgs(request EvaluationRequest, load bool, binding json.RawMessage) []any {
	return []any{
		request.Scope, request.Release, request.Batch, request.Zone, request.ID, request.ReviewID,
		hex.EncodeToString(request.ManifestSHA256[:]), request.Input.AssessAt.UTC().Format(exactUTC), load, binding,
	}
}

// Evaluate uses an isolated synthetic-reader pool. It finishes the read-only
// transaction before evaluation and uses an independent statement snapshot
// to authorize any proof emitted to the internal caller.
func Evaluate(ctx context.Context, reader *pgxpool.Pool, request EvaluationRequest) Evaluation {
	assessed := request.Input.AssessAt.UTC()
	out := Evaluation{AssessmentAt: assessed}
	if ctx.Err() != nil {
		out.Result = denied(regulations.Failed, EvaluationCancelled)
		return out
	}
	if !request.valid() {
		out.Result = denied(regulations.Failed, regulations.SnapshotInvalid)
		return out
	}

	pin, err := loadEvaluationPin(ctx, reader, request)
	if err != nil {
		out.Result = dependencyFailure(ctx)
		return out
	}
	if pin.Code != eligible {
		out.AuthorizationObservedAt = pin.ObservedAt.UTC()
		out.Result = unavailablePin(pin.observationRow, false)
		return out
	}
	if ctx.Err() != nil {
		out.Result = dependencyFailure(ctx)
		return out
	}
	decision := regulations.EvaluateReviewed(request.Input, pin.manifest, &pin.review)
	if decision.Status != regulations.Complete {
		out.Result = decision
		return out
	}

	var current observationRow
	if err := reader.QueryRow(ctx, pinQuery, pinArgs(request, false, pin.Binding)...).Scan(&current); err != nil || ctx.Err() != nil {
		out.Result = dependencyFailure(ctx)
		return out
	}
	out.AuthorizationObservedAt = current.ObservedAt.UTC()
	if current.Code != eligible {
		out.Result = unavailablePin(current, true)
		return out
	}
	if !current.validObservation() {
		out.Result = denied(regulations.Failed, regulations.SnapshotInvalid)
		return out
	}
	out.Result = decision
	out.Version = &VersionIdentity{
		Identity: request.Identity, ReviewID: request.ReviewID, ManifestVersion: pin.review.ManifestVersion,
		ManifestSHA256: request.ManifestSHA256, Target: pin.manifest.Target,
	}
	loadedAt, authorizedAt := pin.observation(), current.observation()
	out.LoadedSnapshotAt = pin.snapshotAt.UTC()
	out.AtLoad, out.Authorization = &loadedAt, &authorizedAt
	request.Input.AssessAt = assessed
	request.Input.Stay.Start = request.Input.Stay.Start.UTC()
	request.Input.Stay.End = request.Input.Stay.End.UTC()
	out.Receipt = &ReplayReceipt{
		Version: replayVersion, Request: request, ActivationVersion: authorizedAt.ActivationVersion,
		AuthorizedAt: authorizedAt.ObservedAt, EvidenceSHA256: bindingDigest(pin.Binding),
	}
	out.Receipt.ResultSHA256 = out.Receipt.resultDigest(decision)
	return out
}

func (row observationRow) validObservation() bool {
	return !row.ObservedAt.IsZero() && row.ActivationVersion > 0 &&
		row.PointerVersion >= row.ActivationVersion && row.ReviewGeneration >= 0
}

func (request EvaluationRequest) valid() bool {
	target, clock := request.Input.Target, request.Input.AssessAt.UTC()
	if request.Scope == "" || target.Resource == "" || target.Resource != request.Zone ||
		target.Jurisdiction != request.Scope || target.Geometry == "" || target.Orientation == "" ||
		target.Side != regulations.SideLeft && target.Side != regulations.SideRight ||
		clock.IsZero() || clock.Year() < 1 || clock.Year() > 9999 || request.ManifestSHA256 == ([32]byte{}) {
		return false
	}
	for _, id := range []string{request.Release, request.Batch, request.ID, request.ReviewID} {
		var parsed pgtype.UUID
		if err := parsed.Scan(id); err != nil || !parsed.Valid || parsed.String() != id {
			return false
		}
	}
	return true
}

func loadEvaluationPin(ctx context.Context, reader *pgxpool.Pool, request EvaluationRequest) (evaluationPin, error) {
	var pin evaluationPin
	tx, err := reader.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return pin, err
	}
	defer func() {
		rollback, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
		defer cancel()
		_ = tx.Rollback(rollback)
	}()
	// Pin the transaction snapshot before reading the reviewed payload.
	var snapshotAt time.Time
	if err := tx.QueryRow(ctx, `SELECT statement_timestamp()`).Scan(&snapshotAt); err != nil {
		return pin, err
	}
	if err := tx.QueryRow(ctx, pinQuery, pinArgs(request, true, nil)...).Scan(&pin); err != nil {
		return pin, err
	}
	pin.snapshotAt = snapshotAt
	if pin.Code == eligible {
		var valid bool
		pin.manifest, pin.review, valid = pin.validate(request)
		if !valid || !pin.validObservation() || pin.snapshotAt.IsZero() {
			pin.Code = regulations.SnapshotInvalid
		}
	}
	return pin, tx.Commit(ctx)
}

func unavailablePin(row observationRow, recheck bool) regulations.Result {
	switch row.Code {
	case NoEligibleRelease, EvidenceRevoked:
		if recheck {
			return denied(regulations.Complete, EvidenceRevoked)
		}
		return denied(regulations.Complete, row.Code)
	default:
		return denied(regulations.Failed, regulations.SnapshotInvalid)
	}
}

func dependencyFailure(ctx context.Context) regulations.Result {
	if ctx.Err() != nil {
		return denied(regulations.Failed, EvaluationCancelled)
	}
	return denied(regulations.Failed, SnapshotUnavailable)
}

func denied(status regulations.EvaluationStatus, code regulations.ReasonCode) regulations.Result {
	return regulations.Result{
		Status: status, Legal: regulations.Unknown, Reasons: []regulations.ReasonCode{code},
		Cost: regulations.NotAssessed, Fit: regulations.NotAssessed,
		Occupancy: regulations.NotAssessed, Arrival: regulations.NotAssessed,
	}
}
