package regulations

import (
	"crypto/sha256"
	"reflect"
	"slices"
	"testing"
	"time"
)

func reviewedEvidence(locator, issuer string) ReviewedEvidence {
	return ReviewedEvidence{
		Ref: EvidenceRef("synthetic/" + locator), Dataset: "synthetic-dataset", Batch: "synthetic-batch",
		ArtifactSHA256: sha256.Sum256([]byte("synthetic artifact")), Locator: locator, Issuer: issuer,
	}
}

func reviewedFixture() (ReviewedInput, ReviewManifest) {
	input, fixture := syntheticFixture(span(0, 60))
	request := ReviewedInput{Stay: input.Stay, Target: input.Target, AssessAt: instant(-60)}
	base := ReviewedRule{
		ID: "base", Target: input.Target, Effect: Permission, Absolute: &request.Stay,
		Authority: "synthetic-ordinance", Evidence: reviewedEvidence("base", "synthetic-ordinance"),
	}
	coverage := reviewedEvidence("coverage", "synthetic-review-authority")
	coverage.ObservedAt, coverage.SourceAsOf, coverage.MaxAge = instant(-70), instant(-71), time.Hour
	return request, ReviewManifest{
		Version: "synthetic-version-1", Target: fixture.Target, ReviewAuthority: "synthetic-review-authority",
		Rules: []ReviewedRule{base}, Coverage: []ReviewedCoverage{{request.Stay, PermissionLayers, "", coverage}},
		Vehicle: ReviewedVehicle{"PASSENGER", []EvidenceRef{"synthetic/vehicle"}},
		Permits: PermitInventory{State: InventoryComplete, Evidence: []EvidenceRef{"synthetic/inventory"}},
	}
}

func approveFixture(t *testing.T, m ReviewManifest) *ReviewRecord {
	t.Helper()
	digest, err := ReviewManifestDigest(m)
	if err != nil {
		t.Fatal(err)
	}
	return &ReviewRecord{
		ID: "synthetic/independent-review", Reviewer: "synthetic-independent-reviewer", Authority: m.ReviewAuthority,
		ManifestVersion: m.Version, ManifestSHA256: digest, Target: m.Target, ValidAt: span(-90, 120),
	}
}

func addReviewedBan(m *ReviewManifest, id RuleID, window Stay) *ReviewedRule {
	const issuer = "synthetic-sign-authority"
	m.Rules = append(m.Rules, ReviewedRule{
		ID: id, Target: m.Target, Effect: Prohibition, Absolute: &window,
		Authority: issuer, Evidence: reviewedEvidence(string(id), issuer),
	})
	closure := reviewedEvidence("negative-proof/"+string(id), m.ReviewAuthority)
	closure.ObservedAt, closure.MaxAge = instant(-70), time.Hour
	m.Coverage = append(m.Coverage, ReviewedCoverage{window, RestrictionLayers, id, closure})
	return &m.Rules[len(m.Rules)-1]
}

func fixturePrecedence(m ReviewManifest, winner, loser ReviewedRule, window Stay) ReviewedPrecedence {
	ref := string(winner.ID) + "-over-" + string(loser.ID)
	return ReviewedPrecedence{
		Winner: winner.ID, Loser: loser.ID, WinnerAuthority: winner.Authority, LoserAuthority: loser.Authority,
		Target: m.Target, Window: window, Evidence: reviewedEvidence(ref, m.ReviewAuthority),
	}
}

func TestT08T09ReviewedVehicle(t *testing.T) {
	for _, tc := range []struct {
		name    string
		vehicle VehicleClass
		legal   LegalOutcome
		reason  ReasonCode
	}{
		{"T08 known nonmatch", "PASSENGER", Permitted, FullStayAuthorized},
		{"T09 unknown", "", Unknown, VehicleUnresolved},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input, m := reviewedFixture()
			ban := addReviewedBan(&m, "freight", span(20, 40))
			ban.Conditions.Vehicle = "FREIGHT"
			m.Vehicle.Class = tc.vehicle
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Complete, tc.legal, tc.reason)
			assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, tc.legal), want(40, 60, Permitted))
			assertEvidence(t, got.Intervals[1], "synthetic/freight", "synthetic/vehicle")
		})
	}
	t.Run("known mismatch dominates missing permit facts", func(t *testing.T) {
		input, m := reviewedFixture()
		ban := addReviewedBan(&m, "freight", input.Stay)
		ban.Conditions = Qualifiers{"FREIGHT", PermitKey{"commercial", "zone", "issuer"}}
		m.Permits = PermitInventory{}
		assertResult(t, EvaluateReviewed(input, m, approveFixture(t, m)), Complete, Permitted, FullStayAuthorized)
	})
}

func TestT10T11ReviewedPrecedence(t *testing.T) {
	input, m := reviewedFixture()
	ban := addReviewedBan(&m, "ban", span(20, 40))
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Unknown, AuthorityConflict)
	assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, Unknown), want(40, 60, Permitted))
	assertEvidence(t, got.Intervals[1], "synthetic/base", "synthetic/ban")
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], span(20, 40))}
	record := approveFixture(t, m)
	got = EvaluateReviewed(input, m, record)
	assertResult(t, got, Complete, Prohibited, PrecedenceApplied, ApplicableRestriction)
	assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, Prohibited), want(40, 60, Permitted))
	assertEvidence(t, got.Intervals[1], "synthetic/ban-over-base", "synthetic/ban", "synthetic/negative-proof/ban", record.ID)
	if got.Review == nil || got.Review.SHA256 != record.ManifestSHA256 || got.Review.Version != record.ManifestVersion {
		t.Fatalf("missing review pin: %+v", got.Review)
	}
	slices.Reverse(m.Rules)
	slices.Reverse(m.Coverage)
	if reordered := EvaluateReviewed(input, m, approveFixture(t, m)); !reflect.DeepEqual(got.Intervals, reordered.Intervals) {
		t.Fatal("reordering a separately pinned manifest changed interval output")
	}
}

func TestT15T49ReviewedExclusions(t *testing.T) {
	for _, locator := range []string{"ds11/user_classes-null-entry", "ds11/user_classes-string"} {
		t.Run(locator, func(t *testing.T) {
			input, m := reviewedFixture()
			m.Exclusions = []ReviewedExclusion{{
				Window: &input.Stay, Kind: PotentialEffectUnknown, Unsupported: true,
				Source: reviewedEvidence(locator, ""),
			}}
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Complete, Unknown, UnsupportedRule, CoverageMissing)
			assertIntervals(t, got, want(0, 60, Unknown))
			assertEvidence(t, got.Intervals[0], EvidenceRef("synthetic/"+locator))
		})
	}
	t.Run("reviewed different side", func(t *testing.T) {
		input, m := reviewedFixture()
		window := span(20, 40)
		m.Exclusions = []ReviewedExclusion{{Window: &window, Kind: PotentialRestriction, Source: reviewedEvidence("excluded", "")}}
		got := EvaluateReviewed(input, m, approveFixture(t, m))
		assertResult(t, got, Complete, Unknown, CoverageMissing)
		assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, Unknown), want(40, 60, Permitted))
		assertEvidence(t, got.Intervals[1], "synthetic/excluded")

		other := m.Target
		other.Side = SideRight
		disposition := reviewedEvidence("excluded-reviewed-side", m.ReviewAuthority)
		m.Exclusions[0].OtherTarget = &other
		m.Exclusions[0].Disposition = &disposition
		got = EvaluateReviewed(input, m, approveFixture(t, m))
		assertResult(t, got, Complete, Permitted, FullStayAuthorized)
		assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, Permitted), want(40, 60, Permitted))
		assertEvidence(t, got.Intervals[1], "synthetic/excluded", "synthetic/excluded-reviewed-side")
	})
}

func TestT16T50EvidenceClocks(t *testing.T) {
	t.Run("T16 stale effective sign", func(t *testing.T) {
		input, m := reviewedFixture()
		sign := &m.Rules[0].Evidence
		sign.ObservedAt, sign.SourceAsOf, sign.MaxAge = instant(-120), instant(-125), 30*time.Minute
		got := EvaluateReviewed(input, m, approveFixture(t, m))
		assertResult(t, got, Complete, Unknown, EvidenceStale)
		assertIntervals(t, got, want(0, 60, Unknown))
		assertEvidence(t, got.Intervals[0], sign.Ref)
	})
	for _, variation := range []struct {
		name   string
		change func(*ReviewManifest)
		reason ReasonCode
	}{
		{"missing observation", func(m *ReviewManifest) { m.Rules[1].Evidence.ObservedAt = time.Time{} }, CoverageMissing},
		{"stale observation", func(m *ReviewManifest) { m.Rules[1].Evidence.ObservedAt = instant(-125) }, EvidenceStale},
		{"silence", func(m *ReviewManifest) {
			m.Rules = m.Rules[:1]
			m.Coverage = m.Coverage[:1]
			m.Coverage[0].Layers &^= TemporaryOrders
		}, CoverageMissing},
	} {
		t.Run("T50 "+variation.name, func(t *testing.T) {
			input, m := reviewedFixture()
			ban := addReviewedBan(&m, "temporary", input.Stay)
			ban.Temporary, ban.Evidence.MaxAge = true, time.Hour
			ban.Evidence.ObservedAt = instant(-70)
			variation.change(&m)
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Complete, Unknown, variation.reason)
			assertIntervals(t, got, want(0, 60, Unknown))
			if len(m.Rules) > 1 {
				assertEvidence(t, got.Intervals[0], "synthetic/temporary")
			}
		})
	}
}

func TestT19ReviewedExemption(t *testing.T) {
	input, m := reviewedFixture()
	ban := addReviewedBan(&m, "ban", input.Stay)
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
	m.Exemptions = []ReviewedExemption{{
		Restriction: ban.ID, Target: m.Target, Window: input.Stay,
		Conditions: Qualifiers{Vehicle: "PASSENGER"}, Evidence: reviewedEvidence("exemption", ban.Authority),
	}}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Permitted, FullStayAuthorized)
	assertEvidence(t, got.Intervals[0], "synthetic/exemption", "synthetic/vehicle")
	m.Vehicle = ReviewedVehicle{}
	got = EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Unknown, CoverageMissing, VehicleUnresolved)
	assertIntervals(t, got, want(0, 60, Unknown))
	assertEvidence(t, got.Intervals[0], "synthetic/exemption")
}

func TestReviewedExemptionEvidenceStaysWithItsRestriction(t *testing.T) {
	input, m := reviewedFixture()
	ban := addReviewedBan(&m, "ban", span(20, 40))
	m.Vehicle = ReviewedVehicle{}
	m.Exemptions = []ReviewedExemption{{
		Restriction: ban.ID, Target: m.Target, Window: input.Stay,
		Conditions: Qualifiers{Vehicle: "PASSENGER"}, Evidence: reviewedEvidence("exemption", ban.Authority),
	}}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Unknown, VehicleUnresolved)
	assertIntervals(t, got, want(0, 20, Permitted), want(20, 40, Unknown), want(40, 60, Permitted))
	assertEvidence(t, got.Intervals[1], "synthetic/exemption")
	for _, index := range []int{0, 2} {
		interval := got.Intervals[index]
		if slices.Contains(interval.EvidenceRefs, "synthetic/exemption") ||
			slices.Contains(interval.Reasons, Reason{Code: VehicleUnresolved, Rule: ban.ID}) {
			t.Fatalf("inactive restriction contributed exemption diagnostics: %+v", interval)
		}
	}
}

func TestT52ReviewDoesNotEstablishIssuingAuthority(t *testing.T) {
	input, m := reviewedFixture()
	m.Rules[0].Authority = ""
	m.Rules[0].Evidence = reviewedEvidence("community-record", "")
	for _, review := range []*ReviewRecord{nil, approveFixture(t, m)} {
		got := EvaluateReviewed(input, m, review)
		assertResult(t, got, Complete, Unknown, CoverageMissing)
		assertIntervals(t, got, want(0, 60, Unknown))
		assertEvidence(t, got.Intervals[0], "synthetic/community-record")
	}
}

func TestT54InvalidPrecedence(t *testing.T) {
	for _, tc := range []struct {
		name   string
		mutate func(*ReviewManifest)
	}{
		{"cycle", func(m *ReviewManifest) {
			m.Precedence = append(m.Precedence, fixturePrecedence(*m, m.Rules[0], m.Rules[1], span(0, 60)))
		}},
		{"wrong authority", func(m *ReviewManifest) { m.Precedence[0].WinnerAuthority = "other-authority" }},
		{"wrong jurisdiction", func(m *ReviewManifest) { m.Precedence[0].Target.Jurisdiction = "other-jurisdiction" }},
		{"unbound rule", func(m *ReviewManifest) { m.Precedence[0].Loser = "missing-rule" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input, m := reviewedFixture()
			ban := addReviewedBan(&m, "ban", input.Stay)
			m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
			tc.mutate(&m)
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Failed, Unknown, SnapshotInvalid)
			if len(got.Intervals) != 0 || got.Review != nil {
				t.Fatal("invalid profile returned partial proof")
			}
		})
	}
}

func TestReviewedOverridesExpireAtAnExactBoundary(t *testing.T) {
	for _, exemption := range []bool{false, true} {
		testName := "precedence"
		if exemption {
			testName = "exemption"
		}
		t.Run(testName, func(t *testing.T) {
			input, m := reviewedFixture()
			ban := addReviewedBan(&m, "ban", input.Stay)
			expiry := instant(30).Add(time.Nanosecond)
			override := Stay{input.Stay.Start, expiry}
			after := Unknown
			if exemption {
				m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
				m.Exemptions = []ReviewedExemption{{
					Restriction: ban.ID, Target: m.Target, Window: override, Evidence: reviewedEvidence("bounded-exemption", ban.Authority),
				}}
				after = Prohibited
			} else {
				m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, m.Rules[0], *ban, override)}
				m.Coverage = m.Coverage[:1]
			}
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Complete, after)
			assertIntervals(t, got, intervalWant{override, Permitted}, intervalWant{Stay{expiry, input.Stay.End}, after})
			ref := EvidenceRef("synthetic/base-over-ban")
			if exemption {
				ref = "synthetic/bounded-exemption"
			}
			assertEvidence(t, got.Intervals[0], ref)
			if slices.Contains(got.Intervals[0].Reasons, Reason{Code: CoverageMissing, Rule: ban.ID}) {
				t.Fatal("a displaced restriction was reported as a gap in permission proof")
			}
			if slices.Contains(got.Intervals[1].EvidenceRefs, ref) {
				t.Fatal("expired override carried into the following interval")
			}
		})
	}
}

func TestReviewRecordBindsExactManifest(t *testing.T) {
	for _, tc := range []struct {
		name   string
		mutate func(*ReviewManifest, *ReviewRecord)
	}{
		{"wrong geometry", func(_ *ReviewManifest, r *ReviewRecord) { r.Target.Geometry = "other-version" }},
		{"wrong manifest version", func(m *ReviewManifest, _ *ReviewRecord) { m.Version = "other-version" }},
		{"wrong review authority", func(_ *ReviewManifest, r *ReviewRecord) { r.Authority = "other-authority" }},
		{"changed evidence", func(m *ReviewManifest, _ *ReviewRecord) { m.Rules[0].Evidence.ArtifactSHA256[0] ^= 0xff }},
		{"changed coverage", func(m *ReviewManifest, _ *ReviewRecord) { m.Coverage[0].Layers &^= Exceptions }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input, m := reviewedFixture()
			review := approveFixture(t, m)
			tc.mutate(&m, review)
			got := EvaluateReviewed(input, m, review)
			assertResult(t, got, Failed, Unknown, SnapshotInvalid)
			if len(got.Intervals) != 0 || got.Review != nil {
				t.Fatal("mismatched review returned partial proof")
			}
		})
	}
	t.Run("missing or expired", func(t *testing.T) {
		input, m := reviewedFixture()
		expired := approveFixture(t, m)
		expired.ValidAt.End = input.AssessAt
		for _, review := range []*ReviewRecord{nil, expired} {
			got := EvaluateReviewed(input, m, review)
			assertResult(t, got, Complete, Unknown, CoverageMissing)
			assertIntervals(t, got, want(0, 60, Unknown))
			if got.Review != nil {
				t.Fatal("unusable review returned a successful review pin")
			}
		}
	})
	t.Run("unresolved target", func(t *testing.T) {
		input, m := reviewedFixture()
		input.Target.Side = SideUnknown
		got := EvaluateReviewed(input, m, approveFixture(t, m))
		assertResult(t, got, Complete, Unknown, TargetUnresolved)
		assertIntervals(t, got, want(0, 60, Unknown))
		if got.Review != nil || len(got.Intervals[0].EvidenceRefs) != 0 {
			t.Fatal("unresolved target inherited proof")
		}
	})
}

func TestReviewedPermitValidity(t *testing.T) {
	input, m := reviewedFixture()
	ban := addReviewedBan(&m, "permit-only", input.Stay)
	key := PermitKey{Class: "resident", Scope: "zone", Issuer: "synthetic-permit-issuer"}
	ban.Effect, ban.Permit = PermitOnly, key
	validity := span(0, 30)
	m.Permits.Facts = []PermitFact{{key, PermitVerified, &validity, []EvidenceRef{"synthetic/permit"}}}
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Prohibited, PermitRequired)
	assertIntervals(t, got, want(0, 30, Permitted), want(30, 60, Prohibited))
	assertEvidence(t, got.Intervals[0], "synthetic/permit")
	assertEvidence(t, got.Intervals[1], "synthetic/inventory")
	m.Permits.State = InventoryUnknown
	got = EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Unknown, PermitUnverified)
	assertIntervals(t, got, want(0, 30, Permitted), want(30, 60, Unknown))
}

func TestReviewedProhibitionKeepsIndependentUnknown(t *testing.T) {
	input, m := reviewedFixture()
	ban := addReviewedBan(&m, "ban", span(20, 40))
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
	unrelated := span(30, 60)
	m.Exclusions = []ReviewedExclusion{{
		Window: &unrelated, Kind: PotentialRestriction, Source: reviewedEvidence("potential-additional-ban", ""),
	}}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Prohibited, ApplicableRestriction, CoverageMissing)
	assertIntervals(t, got, want(0, 20, Permitted), want(20, 30, Prohibited), want(30, 40, Prohibited), want(40, 60, Unknown))

	m.Exclusions[0].Kind, m.Exclusions[0].Restriction = PotentialOverride, ban.ID
	got = EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Prohibited, ApplicableRestriction, CoverageMissing)
	assertIntervals(t, got, want(0, 20, Permitted), want(20, 30, Prohibited), want(30, 40, Unknown), want(40, 60, Unknown))
}

func TestReviewedUnclosedRestrictionCannotDisplacePermission(t *testing.T) {
	input, m := reviewedFixture()
	first := *addReviewedBan(&m, "insufficient", input.Stay)
	addReviewedBan(&m, "independent", input.Stay)
	m.Coverage = append(m.Coverage[:1], m.Coverage[2:]...)
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, first, m.Rules[0], input.Stay)}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Unknown, AuthorityConflict)
	assertIntervals(t, got, want(0, 60, Unknown))
}

func TestReviewedWorkLimitPrecedesProof(t *testing.T) {
	input, m := reviewedFixture()
	addReviewedBan(&m, "ban", input.Stay)
	m.Rules = m.Rules[1:]
	m.Coverage = slices.Repeat(m.Coverage[1:], maxWindows-1)
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Prohibited, ApplicableRestriction)
	assertIntervals(t, got, want(0, 60, Prohibited))
	extra := m.Coverage[0]
	extra.Window = span(80, 100)
	m.Coverage = append(m.Coverage, extra)
	got = EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Failed, Unknown, EvaluationLimit)
	if len(got.Intervals) != 0 || got.Review != nil {
		t.Fatal("over-budget review returned partial proof")
	}
}

func TestReviewedCivilFoldKeepsScopedPrecedence(t *testing.T) {
	at := func(hour, minute int) time.Time { return civilAt(2026, 11, 1, hour, minute) }
	input, m := reviewedFixture()
	input.Stay = Stay{at(5, 15), at(6, 35)}
	m.Rules[0].Absolute = &input.Stay
	m.Coverage[0].Window = input.Stay
	ban := addReviewedBan(&m, "fold-ban", input.Stay)
	schedule := testSchedule(1<<time.Sunday, civilClock(1, 20), civilClock(1, 30))
	ban.Absolute, ban.Civil = nil, &schedule
	var civil CivilSnapshot
	civil.Absolute.Target = m.Target
	setZone(&civil, fixtureTZif(-18000, -14400,
		fixtureTransition{civilAt(2026, 3, 8, 7, 0), 1}, fixtureTransition{at(6, 0), 0},
	))
	m.Timezone, m.TimezoneBinding = civil.Timezone, civil.TimezoneBinding
	m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
	got := EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Complete, Prohibited, ApplicableRestriction, PrecedenceApplied)
	assertIntervals(t, got,
		intervalWant{Stay{at(5, 15), at(5, 20)}, Permitted}, intervalWant{Stay{at(5, 20), at(5, 30)}, Prohibited},
		intervalWant{Stay{at(5, 30), at(6, 20)}, Permitted}, intervalWant{Stay{at(6, 20), at(6, 30)}, Prohibited},
		intervalWant{Stay{at(6, 30), at(6, 35)}, Permitted},
	)
	for _, i := range []int{1, 3} {
		assertEvidence(t, got.Intervals[i], "synthetic/fold-ban", "synthetic/fold-ban-over-base")
		if !slices.ContainsFunc(got.Intervals[i].RuleRefs, func(ref RuleReference) bool { return ref.OriginalID == "fold-ban" }) {
			t.Fatal("reviewed civil fragment lost logical identity")
		}
	}
	// The final expansion is two civil pieces, one absolute rule, two
	// coverage windows and one precedence window before these repeats.
	m.Coverage = append(m.Coverage, slices.Repeat(m.Coverage[:1], maxWindows-6)...)
	assertResult(t, EvaluateReviewed(input, m, approveFixture(t, m)), Complete, Prohibited, ApplicableRestriction)
	m.Coverage = append(m.Coverage, m.Coverage[0])
	got = EvaluateReviewed(input, m, approveFixture(t, m))
	assertResult(t, got, Failed, Unknown, EvaluationLimit)
	if len(got.Intervals) != 0 || got.Review != nil {
		t.Fatal("combined civil and reviewed window limit returned partial proof")
	}

}

func TestReviewedProhibitionRequiresFreshTemporaryOrderClosure(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*ReviewManifest)
		want   LegalOutcome
		reason ReasonCode
	}{
		{"fresh restriction-specific review", func(*ReviewManifest) {}, Prohibited, ApplicableRestriction},
		{"missing restriction-specific coverage", func(m *ReviewManifest) { m.Coverage[1].Layers &^= TemporaryOrders }, Unknown, CoverageMissing},
		{"missing restriction-specific observation", func(m *ReviewManifest) { m.Coverage[1].Evidence.ObservedAt = time.Time{} }, Unknown, CoverageMissing},
		{"stale restriction-specific observation", func(m *ReviewManifest) { m.Coverage[1].Evidence.ObservedAt = instant(-130) }, Unknown, EvidenceStale},
		{"unresolved possible temporary override", func(m *ReviewManifest) {
			m.Exclusions = []ReviewedExclusion{{
				Kind: PotentialOverride, Restriction: "ban", Source: reviewedEvidence("possible-temporary-override", ""),
			}}
		}, Unknown, CoverageMissing},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input, m := reviewedFixture()
			ban := addReviewedBan(&m, "ban", input.Stay)
			m.Precedence = []ReviewedPrecedence{fixturePrecedence(m, *ban, m.Rules[0], input.Stay)}
			tc.change(&m)
			got := EvaluateReviewed(input, m, approveFixture(t, m))
			assertResult(t, got, Complete, tc.want, tc.reason)
			assertIntervals(t, got, want(0, 60, tc.want))
			assertEvidence(t, got.Intervals[0], "synthetic/negative-proof/ban")
			if len(m.Exclusions) != 0 {
				assertEvidence(t, got.Intervals[0], m.Exclusions[0].Source.Ref)
			}
		})
	}
}
