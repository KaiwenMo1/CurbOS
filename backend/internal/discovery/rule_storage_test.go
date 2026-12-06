package discovery

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/platform/postgres/ruleevidence"
	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The test shares Discovery's disposable database guards and real synthetic
// freeze workflow. The production Discovery handler does not use rule storage.
func TestT51RuleEvidenceStorage(t *testing.T) {
	admin := disposablePool(t)
	registrar := testLogin(t, admin, "t51_registrar", "curbos_publication_registrar")
	verifier := testLogin(t, admin, "t51_verifier", "curbos_publication_verifier")
	m2Reviewer := testLogin(t, admin, "t51_m2_reviewer", "curbos_publication_reviewer")
	operator := testLogin(t, admin, "t51_operator", "curbos_publication_operator")
	writer := testLogin(t, admin, "t51_writer", "curbos_rule_writer")
	reviewer := testLogin(t, admin, "t51_reviewer", "curbos_rule_reviewer")
	reader := testLogin(t, admin, "t51_reader", "curbos_rule_reader")
	revoker := testLogin(t, admin, "t51_revoker", "curbos_rule_revoker")
	apiReader := testLogin(t, admin, "t51_api", "curbos_api_reader")

	f := seedFixture(t, admin, registrar, verifier, m2Reviewer, 600, "synthetic-rules-one", true)
	other := seedFixture(t, admin, registrar, verifier, m2Reviewer, 700, "synthetic-rules-other", true)
	pending := seedFixture(t, admin, registrar, verifier, m2Reviewer, 800, f.scope, false)
	change(t, operator, f.scope, &f.releaseID, 0, "ACTIVATE")

	target := ruleevidence.Identity{ID: uid(900), Scope: f.scope, Release: f.releaseID, Batch: uid(605), Zone: uid(10)}
	oriented := regulations.SyntheticTarget{
		Resource: target.Zone, Geometry: strings.Repeat("1", 64), Orientation: "fixture-road:zone-order-v1",
		Jurisdiction: f.scope, Side: regulations.SideLeft,
	}
	start := time.Date(2026, 1, 2, 0, 0, 0, 123, time.UTC)
	stay := regulations.Stay{Start: start, End: start.Add(time.Hour + time.Nanosecond)}
	source := regulations.ReviewedEvidence{
		Ref: "fixture/policy", Dataset: f.datasetID, Batch: target.Batch, Locator: "policies:0",
		Issuer: "fixture-authority",
	}
	policyHash, err := hex.DecodeString(strings.Repeat("2", 64))
	if err != nil {
		t.Fatal(err)
	}
	copy(source.ArtifactSHA256[:], policyHash)
	coverage := source
	coverage.Ref, coverage.Locator, coverage.ObservedAt, coverage.MaxAge = "fixture/coverage", "policies:1", start, time.Hour
	manifest := regulations.ReviewManifest{
		Version: "v1", ReviewAuthority: source.Issuer, Target: oriented,
		Vehicle: regulations.ReviewedVehicle{Class: "PASSENGER", Evidence: []regulations.EvidenceRef{"vehicle/2", "vehicle/1"}},
		Permits: regulations.PermitInventory{State: regulations.InventoryComplete, Evidence: []regulations.EvidenceRef{"permit/inventory"}},
		Rules: []regulations.ReviewedRule{
			{ID: "base", Target: oriented, Effect: regulations.Permission, Absolute: &stay, Authority: source.Issuer, Evidence: source},
		},
		Coverage: []regulations.ReviewedCoverage{{Window: stay, Layers: regulations.PermissionLayers, Evidence: coverage}},
	}
	encode := func(m regulations.ReviewManifest) []byte {
		t.Helper()
		body, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		return body
	}
	payload := encode(manifest)
	digest := sha256.Sum256(payload)
	digestText := hex.EncodeToString(digest[:])
	ctx := t.Context()
	store := func(identity ruleevidence.Identity, body []byte) error {
		return ruleevidence.StoreV1(ctx, writer, identity, body)
	}
	callSQL := func(pool *pgxpool.Pool, wantCode, statement string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, statement, args...)
		assertStorageSQLState(t, err, wantCode)
	}
	storeSQL := func(wantCode string, body []byte, hash string) {
		t.Helper()
		callSQL(writer, wantCode, `SELECT rules.store_rule_set_v1($1,$2,$3,$4,$5,$6,$7)`,
			target.ID, target.Scope, target.Release, target.Batch, target.Zone, hash, string(body))
	}
	historyQuery := `SELECT jsonb_build_array(
		(SELECT jsonb_agg(to_jsonb(row) ORDER BY id) FROM public.goose_db_version row WHERE version_id <= 6),
		(SELECT jsonb_agg(to_jsonb(row) ORDER BY release_id) FROM sources.dataset_release row),
		(SELECT jsonb_agg(to_jsonb(row) ORDER BY scope_key) FROM sources.active_release row),
		(SELECT jsonb_agg(to_jsonb(row) ORDER BY event_id) FROM sources.activation_event row)
	)::text`
	var baseline string
	if err := admin.QueryRow(ctx, historyQuery).Scan(&baseline); err != nil {
		t.Fatal(err)
	}
	goose := func(command string) {
		t.Helper()
		cmd := exec.CommandContext(ctx, "bash", "../../../db/goose.sh", command)
		if output, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("Goose %s: %v\n%s", command, err, output)
		}
	}

	t.Run("reject cross-lineage and nonfrozen versions", func(t *testing.T) {
		for _, test := range []struct {
			name   string
			mutate func(*ruleevidence.Identity)
		}{
			{"scope", func(k *ruleevidence.Identity) { k.Scope = other.scope }},
			{"release", func(k *ruleevidence.Identity) { k.Release = other.releaseID }},
			{"batch", func(k *ruleevidence.Identity) { k.Batch = uid(705) }},
			{"Zone", func(k *ruleevidence.Identity) { k.Zone = uid(708) }},
			{"nonfrozen", func(k *ruleevidence.Identity) { k.Release, k.Batch = pending.releaseID, uid(805) }},
		} {
			t.Run(test.name, func(t *testing.T) {
				identity := target
				test.mutate(&identity)
				assertStorageSQLState(t, store(identity, payload), "23503")
			})
		}
		for _, test := range []struct {
			name   string
			mutate func(*regulations.ReviewManifest)
		}{
			{"geometry", func(m *regulations.ReviewManifest) {
				m.Target.Geometry = strings.Repeat("a", 64)
				m.Rules[0].Target = m.Target
			}},
			{"orientation", func(m *regulations.ReviewManifest) {
				m.Target.Orientation = "reversed"
				m.Rules[0].Target = m.Target
			}},
			{"side", func(m *regulations.ReviewManifest) {
				m.Target.Side = regulations.SideRight
				m.Rules[0].Target = m.Target
			}},
			{"evidence batch", func(m *regulations.ReviewManifest) { m.Rules[0].Evidence.Batch = uid(705) }},
			{"evidence dataset", func(m *regulations.ReviewManifest) { m.Rules[0].Evidence.Dataset = other.datasetID }},
			{"evidence digest", func(m *regulations.ReviewManifest) { m.Rules[0].Evidence.ArtifactSHA256[0] = 255 }},
		} {
			t.Run(test.name, func(t *testing.T) {
				m := manifest
				m.Rules = append([]regulations.ReviewedRule(nil), manifest.Rules...)
				test.mutate(&m)
				assertStorageSQLState(t, store(target, encode(m)), "23503")
			})
		}
	})

	t.Run("strict input before JSONB conversion", func(t *testing.T) {
		duplicate := bytes.Replace(payload, []byte(`"Resource":`), []byte(`"Resource":"other","Resource":`), 1)
		unknown := bytes.Replace(payload, []byte(`"Geometry":`), []byte(`"Unknown":true,"Geometry":`), 1)
		invalidPrecision := bytes.ReplaceAll(payload, []byte(".000000123Z"), []byte(".0000001239Z"))
		for _, body := range [][]byte{duplicate, unknown, invalidPrecision} {
			if err := store(target, body); err == nil {
				t.Fatal("invalid payload reached storage")
			}
		}
		duplicateDigest := sha256.Sum256(duplicate)
		storeSQL("22023", duplicate, hex.EncodeToString(duplicateDigest[:]))
		storeSQL("22023", payload, strings.Repeat("0", 64))
	})

	t.Run("typed database round trip and independent review", func(t *testing.T) {
		if err := store(target, payload); err != nil {
			t.Fatal(err)
		}
		loaded, err := ruleevidence.ReadManifestV1(ctx, reader, target.ID, digest)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(encode(loaded), payload) || loaded.Rules[0].Absolute.Start.Nanosecond() != 123 {
			t.Fatal("JSONB changed ordered typed encoding or timestamp precision")
		}
		var evidenceCount int
		if err := reader.QueryRow(ctx, `SELECT count(*) FROM rules.rule_set_evidence
			WHERE rule_set_id=$1 AND batch_id=$2 AND component_role='policies' AND artifact_id=$3`,
			target.ID, target.Batch, uid(607)).Scan(&evidenceCount); err != nil || evidenceCount != 2 {
			t.Fatalf("evidence binding count %d: %v", evidenceCount, err)
		}
		callSQL(reviewer, "23503", `SELECT rules.attest_rule_set_v1($1,$2,$3,$4,$5)`,
			uid(901), target.ID, strings.Repeat("0", 64), "2026-01-01T00:00:00.000000000Z", "2026-01-03T00:00:00.000000000Z")
		validity := regulations.Stay{Start: start.Add(-time.Hour), End: stay.End}
		if err := ruleevidence.AttestV1(ctx, reviewer, uid(901), target.ID, digest, validity); err != nil {
			t.Fatal(err)
		}
		var author, bound, from, until string
		err = reader.QueryRow(ctx, `SELECT reviewer, manifest_sha256, valid_from, valid_until
			FROM rules.rule_set_review WHERE review_id=$1 AND rule_set_id=$2`,
			uid(901), target.ID).Scan(&author, &bound, &from, &until)
		if err != nil || author != "discovery_test_t51_reviewer" || bound != digestText ||
			from != "2026-01-01T23:00:00.000000123Z" || until != "2026-01-02T01:00:00.000000124Z" {
			t.Fatalf("unexpected review binding: %q %q %q %q (%v)", author, bound, from, until, err)
		}
		assertStorageSQLState(t, store(target, payload), "23505")
	})

	t.Run("least privilege and immutability", func(t *testing.T) {
		callSQL(writer, "42501", `SELECT rules.attest_rule_set_v1(NULL,NULL,NULL,NULL,NULL)`)
		callSQL(reviewer, "42501", `SELECT rules.store_rule_set_v1(NULL,NULL,NULL,NULL,NULL,NULL,NULL)`)
		callSQL(reader, "42501", `SELECT rules.revoke_rule_review(NULL)`)
		callSQL(apiReader, "42501", `SELECT manifest FROM rules.rule_set_version`)
		execSQL(t, admin, "GRANT curbos_rule_reviewer TO discovery_test_t51_writer")
		callSQL(writer, "42501", `SELECT rules.attest_rule_set_v1($1,$2,$3,NULL,NULL)`, uid(902), target.ID, digestText)
		execSQL(t, admin, "REVOKE curbos_rule_reviewer FROM discovery_test_t51_writer")
		callSQL(writer, "42501", `INSERT INTO rules.rule_set_evidence DEFAULT VALUES`)
		callSQL(reviewer, "42501", `UPDATE rules.rule_set_version SET manifest='{}'`)
		callSQL(reader, "42501", `DELETE FROM rules.rule_set_review`)
		callSQL(admin, "55000", `UPDATE rules.rule_set_version SET manifest='{}'`)
		callSQL(admin, "55000", `DELETE FROM rules.rule_set_evidence`)
		callSQL(admin, "55000", `TRUNCATE rules.rule_set_review CASCADE`)
		execSQL(t, revoker, `SELECT rules.revoke_rule_review($1)`, uid(901))
		callSQL(revoker, "23505", `SELECT rules.revoke_rule_review($1)`, uid(901))
		callSQL(admin, "55000", `DELETE FROM rules.rule_review_revocation`)
		var generation int
		if err := reader.QueryRow(ctx, `SELECT generation FROM rules.rule_scope_generation WHERE scope_key=$1`, f.scope).Scan(&generation); err != nil || generation != 1 {
			t.Fatalf("revocation generation %d: %v", generation, err)
		}
	})

	t.Run("repeat Up and disposable Down preserve M2", func(t *testing.T) {
		applied := func(version int) int {
			t.Helper()
			var count int
			if err := admin.QueryRow(ctx, `SELECT count(*) FROM public.goose_db_version
				WHERE version_id=$1 AND is_applied`, version).Scan(&count); err != nil {
				t.Fatal(err)
			}
			return count
		}
		goose("up")
		if applied(7) != 1 {
			t.Fatal("repeat Up altered migration history")
		}
		goose("test-down-to-6")
		var tableExists bool
		if err := admin.QueryRow(ctx, `SELECT to_regclass('rules.rule_set_version') IS NOT NULL`).Scan(&tableExists); err != nil || tableExists {
			t.Fatalf("Down retained rule storage: %t (%v)", tableExists, err)
		}
		var afterward string
		if err := admin.QueryRow(ctx, historyQuery).Scan(&afterward); err != nil || afterward != baseline {
			t.Fatalf("Down changed M2 publication or Goose history: %v", err)
		}
		goose("up")
		var count int
		if err := reader.QueryRow(ctx, `SELECT count(*) FROM rules.rule_set_version`).Scan(&count); err != nil || count != 0 {
			t.Fatalf("Up did not restore empty rule storage: %d (%v)", count, err)
		}
	})
}

func assertStorageSQLState(t *testing.T, err error, want string) {
	t.Helper()
	var databaseError *pgconn.PgError
	if !errors.As(err, &databaseError) || databaseError.Code != want {
		t.Fatalf("expected SQLSTATE %s, got %v", want, err)
	}
}
