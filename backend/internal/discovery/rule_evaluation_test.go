package discovery

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/platform/postgres/ruleevidence"
	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestT17T38T39T41T43InternalEvaluation(t *testing.T) {
	admin := disposablePool(t)
	registrar := testLogin(t, admin, "eval_registrar", "curbos_publication_registrar")
	verifier := testLogin(t, admin, "eval_verifier", "curbos_publication_verifier")
	m2Reviewer := testLogin(t, admin, "eval_m2_reviewer", "curbos_publication_reviewer")
	operator := testLogin(t, admin, "eval_operator", "curbos_publication_operator")
	writer := testLogin(t, admin, "eval_writer", "curbos_rule_writer")
	reviewer := testLogin(t, admin, "eval_reviewer", "curbos_rule_reviewer")
	reader := testLogin(t, admin, "eval_reader", "curbos_rule_reader")
	revoker := testLogin(t, admin, "eval_revoker", "curbos_rule_revoker")
	api := testLogin(t, admin, "eval_api_reader", "curbos_api_reader")
	ctx := t.Context()
	assessment := time.Now().UTC().Truncate(time.Second)
	validity := regulations.Stay{Start: assessment.Add(-time.Hour + 123), End: assessment.Add(time.Hour + 124)}
	stay := regulations.Stay{
		Start: time.Date(2026, time.January, 12, 9, 0, 0, 123, time.UTC),
		End:   time.Date(2026, time.January, 12, 10, 0, 0, 124, time.UTC),
	}
	seed := func(n int, scope string, effect regulations.RuleEffect) (fixture, ruleevidence.EvaluationRequest) {
		t.Helper()
		f := seedFixture(t, admin, registrar, verifier, m2Reviewer, n, scope, true)
		identity := ruleevidence.Identity{ID: uid(n + 11), Scope: f.scope, Release: f.releaseID, Batch: uid(n + 5), Zone: uid(10)}
		target := regulations.SyntheticTarget{
			Resource: identity.Zone, Geometry: strings.Repeat("1", 64), Orientation: "fixture-road:zone-order-v1",
			Jurisdiction: f.scope, Side: regulations.SideLeft,
		}
		const authority = "fixture-authority"
		rule := regulations.RuleID("fixture-rule-" + f.releaseID)
		evidence := regulations.ReviewedEvidence{
			Ref: regulations.EvidenceRef("fixture-source-" + f.releaseID), Dataset: f.datasetID,
			Batch: identity.Batch, Locator: "policies:0", Issuer: authority,
			ObservedAt: validity.Start.Add(-time.Second), MaxAge: 4 * time.Hour,
		}
		for i := range evidence.ArtifactSHA256 {
			evidence.ArtifactSHA256[i] = 0x22
		}
		coverage := regulations.ReviewedCoverage{Window: stay, Layers: regulations.PermissionLayers, Evidence: evidence}
		if effect == regulations.Prohibition {
			coverage.Restriction, coverage.Layers = rule, regulations.RestrictionLayers
		}
		manifest := regulations.ReviewManifest{
			Version: "v1-" + f.releaseID, Target: target, ReviewAuthority: authority,
			Rules: []regulations.ReviewedRule{
				{ID: rule, Target: target, Absolute: &stay, Effect: effect, Authority: authority, Evidence: evidence},
			},
			Coverage: []regulations.ReviewedCoverage{coverage},
		}
		body, err := json.Marshal(manifest)
		if err != nil {
			t.Fatal(err)
		}
		digest := sha256.Sum256(body)
		request := ruleevidence.EvaluationRequest{
			Identity: identity, ReviewID: uid(n + 12), ManifestSHA256: digest,
			Input: regulations.ReviewedInput{Stay: stay, Target: target, AssessAt: assessment},
		}
		if err := ruleevidence.StoreV1(ctx, writer, identity, body); err != nil {
			t.Fatal(err)
		}
		if err := ruleevidence.AttestV1(ctx, reviewer, request.ReviewID, identity.ID, digest, validity); err != nil {
			t.Fatal(err)
		}
		return f, request
	}

	a, aRequest := seed(1100, "synthetic-evaluation-switch", regulations.Permission)
	b, bRequest := seed(1200, a.scope, regulations.Prohibition)
	c, cRequest := seed(1300, "synthetic-evaluation-rights", regulations.Permission)
	d, dRequest := seed(1400, "synthetic-evaluation-review", regulations.Permission)
	change(t, operator, a.scope, &a.releaseID, 0, "ACTIVATE")
	change(t, operator, c.scope, &c.releaseID, 0, "ACTIVATE")
	change(t, operator, d.scope, &d.releaseID, 0, "ACTIVATE")

	t.Run("T38 switch while loading keeps A coherent", func(t *testing.T) {
		result := interleaveEvaluation(t, reader, aRequest, true, func(_ context.CancelFunc, _ uint32) {
			change(t, operator, a.scope, &b.releaseID, 1, "ACTIVATE")
		})
		assertAuthorizedEvaluation(t, result, aRequest, regulations.Permitted, 1, 2, false)
		if !result.AtLoad.IsCurrent || result.Authorization.ActivationVersion != 1 {
			t.Fatalf("A load failed to retain its prior active snapshot: %+v", result)
		}
		assertAuthorizedEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, bRequest),
			bRequest, regulations.Prohibited, 2, 2, true)
	})

	t.Run("T41 rollback uses exact selected A version", func(t *testing.T) {
		result := interleaveEvaluation(t, reader, aRequest, false, func(_ context.CancelFunc, _ uint32) {
			change(t, operator, a.scope, &a.releaseID, 2, "ROLLBACK")
		})
		assertAuthorizedEvaluation(t, result, aRequest, regulations.Permitted, 2, 3, true)
		if result.AtLoad.IsCurrent || result.Authorization.ActivationVersion != 3 {
			t.Fatalf("rollback did not select A explicitly: %+v", result)
		}
	})

	t.Run("T17 source rights revoke with unchanged generations", func(t *testing.T) {
		assertAuthorizedEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, cRequest), cRequest, regulations.Permitted, 1, 1, true)
		result := interleaveEvaluation(t, reader, cRequest, false, func(_ context.CancelFunc, _ uint32) {
			execSQL(t, admin, `UPDATE sources.source_dataset SET rights_status = 'WITHDRAWN' WHERE dataset_id = $1`, c.datasetID)
		})
		assertUnavailableEvaluation(t, result, regulations.Complete, ruleevidence.EvidenceRevoked)
		if result.AuthorizationObservedAt.IsZero() {
			t.Fatal("lost safe observation time on rights revocation")
		}
	})

	t.Run("T17 exact review revoke despite eligible release and other review", func(t *testing.T) {
		additional := dRequest
		additional.ReviewID = uid(1499)
		if err := ruleevidence.AttestV1(t.Context(), reviewer, additional.ReviewID, additional.ID, additional.ManifestSHA256, validity); err != nil {
			t.Fatal(err)
		}
		result := interleaveEvaluation(t, reader, dRequest, false, func(_ context.CancelFunc, _ uint32) {
			execSQL(t, revoker, `SELECT rules.revoke_rule_review($1)`, dRequest.ReviewID)
		})
		assertUnavailableEvaluation(t, result, regulations.Complete, ruleevidence.EvidenceRevoked)
		other := ruleevidence.Evaluate(t.Context(), reader, additional)
		assertAuthorizedEvaluation(t, other, additional, regulations.Permitted, 1, 1, true)
		if other.Authorization.ReviewGeneration != 1 {
			t.Fatal("revocation generation was not observed")
		}
	})

	t.Run("T42 malformed and mismatched exact snapshots", func(t *testing.T) {
		for _, mutate := range []func(*ruleevidence.EvaluationRequest){
			func(p *ruleevidence.EvaluationRequest) { p.ReviewID = bRequest.ReviewID },
			func(p *ruleevidence.EvaluationRequest) { p.ID = bRequest.ID },
			func(p *ruleevidence.EvaluationRequest) { p.Batch = bRequest.Batch },
			func(p *ruleevidence.EvaluationRequest) { p.Input.Target.Orientation = "wrong-orientation" },
			func(p *ruleevidence.EvaluationRequest) { p.ManifestSHA256 = [32]byte{} },
			func(p *ruleevidence.EvaluationRequest) { p.ManifestSHA256[0] ^= 1 },
		} {
			wrong := aRequest
			mutate(&wrong)
			assertUnavailableEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, wrong),
				regulations.Failed, regulations.SnapshotInvalid)
		}
		// A simulated storage fault in the isolated database removes evidence
		// that the still-pinned manifest requires. Restore it after the test.
		var saved string
		if err := admin.QueryRow(ctx, `SELECT to_jsonb(e)::text FROM rules.rule_set_evidence e WHERE rule_set_id=$1`,
			aRequest.ID).Scan(&saved); err != nil {
			t.Fatal(err)
		}
		execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence DISABLE TRIGGER immutable_row`)
		execSQL(t, admin, `DELETE FROM rules.rule_set_evidence WHERE rule_set_id=$1`, aRequest.ID)
		got := ruleevidence.Evaluate(t.Context(), reader, aRequest)
		execSQL(t, admin, `INSERT INTO rules.rule_set_evidence SELECT *
			FROM jsonb_populate_record(NULL::rules.rule_set_evidence, $1::jsonb)`, saved)
		execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence ENABLE TRIGGER immutable_row`)
		assertUnavailableEvaluation(t, got, regulations.Failed, regulations.SnapshotInvalid)

		changed := interleaveEvaluation(t, reader, aRequest, false, func(_ context.CancelFunc, _ uint32) {
			execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence DISABLE TRIGGER immutable_row`)
			execSQL(t, admin, `UPDATE rules.rule_set_evidence SET record_locator='changed' WHERE rule_set_id=$1`, aRequest.ID)
		})
		execSQL(t, admin, `UPDATE rules.rule_set_evidence SET record_locator='policies:0' WHERE rule_set_id=$1`, aRequest.ID)
		execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence ENABLE TRIGGER immutable_row`)
		assertUnavailableEvaluation(t, changed, regulations.Failed, regulations.SnapshotInvalid)
	})

	t.Run("review validity retains fractional nanoseconds", func(t *testing.T) {
		atStart := aRequest
		atStart.Input.AssessAt = validity.Start
		assertAuthorizedEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, atStart),
			atStart, regulations.Permitted, 3, 3, true)
		for _, instant := range []time.Time{validity.Start.Add(-1), validity.End} {
			wrong := aRequest
			wrong.Input.AssessAt = instant
			assertUnavailableEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, wrong),
				regulations.Complete, ruleevidence.EvidenceRevoked)
		}
	})

	t.Run("T43 cancellation and dependency failure at both gates", func(t *testing.T) {
		for _, load := range []bool{true, false} {
			cancelled := interleaveEvaluation(t, reader, aRequest, load, func(cancel context.CancelFunc, _ uint32) { cancel() })
			assertUnavailableEvaluation(t, cancelled, regulations.Failed, ruleevidence.EvaluationCancelled)
			failed := interleaveEvaluation(t, reader, aRequest, load, func(_ context.CancelFunc, pid uint32) {
				execSQL(t, admin, `SELECT pg_terminate_backend($1::integer)`, int32(pid))
			})
			assertUnavailableEvaluation(t, failed, regulations.Failed, ruleevidence.SnapshotUnavailable)
		}
		_, err := api.Exec(t.Context(), `SELECT rules.read_evaluation_pin_v1(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,false,NULL)`)
		assertStorageSQLState(t, err, "42501")
		_, err = reader.Exec(t.Context(), `UPDATE sources.active_release SET pointer_version=0`)
		assertStorageSQLState(t, err, "42501")
	})

	permitted := ruleevidence.Evaluate(ctx, reader, aRequest)
	original := ruleevidence.Evaluate(ctx, reader, bRequest)
	t.Run("T39 scope withdrawal suppresses historical B then T41 denies reload", func(t *testing.T) {
		result := interleaveEvaluation(t, reader, bRequest, false, func(_ context.CancelFunc, _ uint32) {
			change(t, operator, a.scope, nil, 3, "WITHDRAW")
		})
		assertUnavailableEvaluation(t, result, regulations.Complete, ruleevidence.EvidenceRevoked)
		for _, request := range []ruleevidence.EvaluationRequest{aRequest, bRequest} {
			assertUnavailableEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, request),
				regulations.Complete, ruleevidence.NoEligibleRelease)
		}
	})

	t.Run("T40 authorized historical replay and safe denials", func(t *testing.T) {
		assertAuthorizedEvaluation(t, original, bRequest, regulations.Prohibited, 3, 3, false)
		if original.Receipt == nil {
			t.Fatal("missing minimal synthetic receipt")
		}
		receipt := *original.Receipt
		auditor := testLogin(t, admin, "eval_auditor", "curbos_rule_auditor")
		execSQL(t, revoker, `SELECT rules.revoke_rule_review($1)`, bRequest.ReviewID)

		assertDenied := func(got ruleevidence.ReplayResult) {
			t.Helper()
			if got.Purpose != ruleevidence.HistoricalSyntheticAudit || got.CurrentUseEligible ||
				got.Version != nil || !got.AssessmentAt.IsZero() || !got.OriginalAuthorizedAt.IsZero() ||
				!got.AuditRightsObservedAt.IsZero() {
				t.Fatalf("unexpected denied audit metadata: %+v", got)
			}
			assertUnavailableEvaluation(t, ruleevidence.Evaluation{Result: got.Result},
				regulations.Failed, ruleevidence.AuditReplayUnavailable)
		}
		assertDenied(ruleevidence.Replay(t.Context(), nil, receipt))
		assertDenied(ruleevidence.Replay(t.Context(), reader, receipt))
		canceled, cancel := context.WithCancel(t.Context())
		cancel()
		assertDenied(ruleevidence.Replay(canceled, auditor, receipt))
		_, err := auditor.Exec(t.Context(), `SELECT manifest FROM rules.rule_set_version`)
		assertStorageSQLState(t, err, "42501")

		assertAuthorizedEvaluation(t, permitted, aRequest, regulations.Permitted, 3, 3, true)
		if permitted.Receipt == nil {
			t.Fatal("missing authorized permission receipt")
		}
		historicalPermission := ruleevidence.Replay(t.Context(), auditor, *permitted.Receipt)
		if historicalPermission.CurrentUseEligible || historicalPermission.Purpose != ruleevidence.HistoricalSyntheticAudit ||
			!reflect.DeepEqual(historicalPermission.Result, permitted.Result) {
			t.Fatalf("historical permission replay changed the original proof: %+v", historicalPermission)
		}

		for range 2 {
			got := ruleevidence.Replay(t.Context(), auditor, receipt)
			if got.Purpose != ruleevidence.HistoricalSyntheticAudit || got.CurrentUseEligible ||
				got.Version == nil || *got.Version != *original.Version ||
				!got.AssessmentAt.Equal(original.AssessmentAt) ||
				!got.OriginalAuthorizedAt.Equal(original.AuthorizationObservedAt) ||
				got.AuditRightsObservedAt.Before(got.OriginalAuthorizedAt) ||
				!reflect.DeepEqual(got.Result, original.Result) {
				t.Fatalf("historical result did not reproduce original proof: %+v", got)
			}
		}
		assertUnavailableEvaluation(t, ruleevidence.Evaluate(t.Context(), reader, bRequest),
			regulations.Complete, ruleevidence.NoEligibleRelease)
		for _, mutate := range []func(*ruleevidence.ReplayReceipt){
			func(r *ruleevidence.ReplayReceipt) { r.Request.ReviewID = aRequest.ReviewID },
			func(r *ruleevidence.ReplayReceipt) { r.Request.Input.Stay.End = r.Request.Input.Stay.End.Add(-1) },
			func(r *ruleevidence.ReplayReceipt) { r.Request.Input.AssessAt = r.Request.Input.AssessAt.Add(1) },
			func(r *ruleevidence.ReplayReceipt) { r.EvidenceSHA256[0] ^= 1 },
			func(r *ruleevidence.ReplayReceipt) { r.ActivationVersion += 100 },
		} {
			bad := receipt
			mutate(&bad)
			assertDenied(ruleevidence.Replay(t.Context(), auditor, bad))
		}

		execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence DISABLE TRIGGER immutable_row`)
		execSQL(t, admin, `UPDATE rules.rule_set_evidence SET record_locator='changed' WHERE rule_set_id=$1`, bRequest.ID)
		assertDenied(ruleevidence.Replay(t.Context(), auditor, receipt))
		execSQL(t, admin, `UPDATE rules.rule_set_evidence SET record_locator='policies:0' WHERE rule_set_id=$1`, bRequest.ID)
		execSQL(t, admin, `ALTER TABLE rules.rule_set_evidence ENABLE TRIGGER immutable_row`)

		execSQL(t, admin, `UPDATE sources.source_dataset SET rights_status = 'WITHDRAWN' WHERE dataset_id = $1`, b.datasetID)
		assertDenied(ruleevidence.Replay(t.Context(), auditor, receipt))
	})
}

type pinTracer struct {
	load    bool
	entered chan pinQueryBoundary
	resume  chan struct{}
}

type pinQueryBoundary struct {
	pid    uint32
	status byte
}

func (tracer pinTracer) TraceQueryStart(ctx context.Context, conn *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	if strings.HasPrefix(data.SQL, "SELECT rules.read_evaluation_pin_v1") && data.Args[8] == tracer.load {
		tracer.entered <- pinQueryBoundary{conn.PgConn().PID(), conn.PgConn().TxStatus()}
		select {
		case <-tracer.resume:
		case <-ctx.Done():
		}
	}
	return ctx
}

func (pinTracer) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func interleaveEvaluation(
	t *testing.T, reader *pgxpool.Pool, request ruleevidence.EvaluationRequest, load bool,
	interleave func(context.CancelFunc, uint32),
) ruleevidence.Evaluation {
	t.Helper()
	tracer := pinTracer{load: load, entered: make(chan pinQueryBoundary, 1), resume: make(chan struct{})}
	cfg := reader.Config()
	cfg.ConnConfig.Tracer = tracer
	pool := openPool(t, cfg)
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	result := make(chan ruleevidence.Evaluation, 1)
	go func() { result <- ruleevidence.Evaluate(ctx, pool, request) }()
	select {
	case gate := <-tracer.entered:
		if load && gate.status != 'T' || !load && gate.status != 'I' {
			t.Fatalf("wrong transaction status at evaluation gate: %c", gate.status)
		}
		interleave(cancel, gate.pid)
		close(tracer.resume)
	case early := <-result:
		t.Fatalf("evaluation returned before synchronized gate: %+v", early)
	case <-ctx.Done():
		t.Fatal("evaluation did not reach synchronized query")
	}
	select {
	case finished := <-result:
		return finished
	case <-time.After(5 * time.Second):
		t.Fatal("evaluation did not return after releasing gate")
	}
	return ruleevidence.Evaluation{}
}

func assertAuthorizedEvaluation(
	t *testing.T, got ruleevidence.Evaluation, request ruleevidence.EvaluationRequest,
	outcome regulations.LegalOutcome, loadedVersion, finalVersion int64, current bool,
) {
	t.Helper()
	if got.Result.Status != regulations.Complete || got.Result.Legal != outcome || len(got.Result.Intervals) != 1 ||
		got.Result.Review == nil || got.Result.Review.Record != regulations.EvidenceRef(request.ReviewID) ||
		got.Version == nil || got.Version.Identity != request.Identity ||
		got.Version.ReviewID != request.ReviewID || got.Version.ManifestSHA256 != request.ManifestSHA256 ||
		got.Version.ManifestVersion != "v1-"+request.Release || got.Version.Target != request.Input.Target ||
		!got.AssessmentAt.Equal(request.Input.AssessAt) ||
		got.LoadedSnapshotAt.IsZero() || got.AtLoad == nil || got.AtLoad.PointerVersion != loadedVersion ||
		got.Authorization == nil || got.Authorization.IsCurrent != current || got.Authorization.PointerVersion != finalVersion ||
		!got.AuthorizationObservedAt.Equal(got.Authorization.ObservedAt) || got.AuthorizationObservedAt.IsZero() {
		t.Fatalf("unexpected authorized result %+v", got)
	}
	interval := got.Result.Intervals[0]
	expectedRefs := []regulations.EvidenceRef{
		regulations.EvidenceRef(request.ReviewID), regulations.EvidenceRef("fixture-source-" + request.Release),
	}
	if !interval.Window.Start.Equal(request.Input.Stay.Start) || !interval.Window.End.Equal(request.Input.Stay.End) ||
		interval.Legal != outcome || !slices.Equal(interval.EvidenceRefs, expectedRefs) ||
		len(interval.RuleRefs) != 1 || interval.RuleRefs[0].ID != regulations.RuleID("fixture-rule-"+request.Release) {
		t.Fatalf("mixed or imprecise authorized interval: %+v", interval)
	}
	if outcome == regulations.Permitted && !slices.Contains(got.Result.Reasons, regulations.FullStayAuthorized) ||
		outcome == regulations.Prohibited && !slices.Contains(interval.Reasons, regulations.Reason{
			Code: regulations.ApplicableRestriction, Rule: regulations.RuleID("fixture-rule-" + request.Release),
		}) {
		t.Fatalf("expected proof reason for %s: %+v", outcome, got.Result)
	}
}

func assertUnavailableEvaluation(
	t *testing.T, got ruleevidence.Evaluation, status regulations.EvaluationStatus, reason regulations.ReasonCode,
) {
	t.Helper()
	if got.Result.Status != status || got.Result.Legal != regulations.Unknown ||
		len(got.Result.Reasons) != 1 || got.Result.Reasons[0] != reason ||
		len(got.Result.Intervals) != 0 || got.Result.Review != nil || got.Result.CalendarEvidence != nil ||
		got.Version != nil || got.AtLoad != nil || got.Authorization != nil || !got.LoadedSnapshotAt.IsZero() || got.Receipt != nil {
		t.Fatalf("unexpected or unredacted result %+v", got)
	}
}
