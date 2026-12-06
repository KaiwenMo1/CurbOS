package regulations

import (
	"crypto/sha256"
	"encoding/json"
	"time"
)

// ReviewManifest contains proposed synthetic premises. Only the independently
// supplied ReviewRecord can bind them for a reviewed synthetic assessment.
type ReviewManifest struct {
	Version, ReviewAuthority string
	Target                   SyntheticTarget
	Vehicle                  ReviewedVehicle
	Permits                  PermitInventory
	Rules                    []ReviewedRule
	Coverage                 []ReviewedCoverage
	Exclusions               []ReviewedExclusion
	Exemptions               []ReviewedExemption
	Precedence               []ReviewedPrecedence
	TimezoneBinding          *SyntheticTimezoneBinding
	Timezone                 *PinnedTimezone
	CalendarBinding          *CalendarPin
	Calendar                 *SyntheticCalendar
}

// ReviewRecord comes from the test-owned review input, separate from the
// manifest being assessed. The test harness owns the record's authenticity.
type ReviewRecord struct {
	ID                  EvidenceRef
	Reviewer, Authority string
	ManifestVersion     string
	ManifestSHA256      [32]byte
	Target              SyntheticTarget
	ValidAt             Stay
}

type ReviewedInput struct {
	Stay     Stay
	Target   SyntheticTarget
	AssessAt time.Time
}

type VehicleClass string

type ReviewedVehicle struct {
	Class    VehicleClass // Empty means unknown.
	Evidence []EvidenceRef
}

// The positive qualifiers compose with AND. An explicit nonmatch is decisive.
type Qualifiers struct {
	Vehicle VehicleClass
	Permit  PermitKey
}

type ReviewedEvidence struct {
	Ref                    EvidenceRef
	Dataset, Batch         string
	ArtifactSHA256         [32]byte
	Locator, Issuer        string
	ObservedAt, SourceAsOf time.Time
	MaxAge                 time.Duration // Zero for evidence with no freshness requirement.
}

type ReviewedRule struct {
	ID         RuleID
	Target     SyntheticTarget
	Effect     RuleEffect
	Permit     PermitKey // For PermitOnly effects.
	Conditions Qualifiers
	Absolute   *Stay
	Civil      *CivilSchedule
	Temporary  bool
	Authority  string
	Evidence   ReviewedEvidence
}

type LegalLayers uint8

const (
	BaseRestrictions LegalLayers = 1 << iota
	PostedSigns
	PermitConditions
	Exceptions
	TemporaryOrders
	ExcludedEvidence
	CompetingAuthorities

	PermissionLayers  = BaseRestrictions | PostedSigns | PermitConditions | Exceptions | TemporaryOrders | ExcludedEvidence
	RestrictionLayers = PermitConditions | Exceptions | TemporaryOrders | ExcludedEvidence | CompetingAuthorities
)

type ReviewedCoverage struct {
	Window      Stay
	Layers      LegalLayers
	Restriction RuleID // Empty for permission coverage.
	Evidence    ReviewedEvidence
}

type ReviewedExclusion struct {
	Window      *Stay // Nil leaves the possible scope open for the whole stay.
	Kind        UnresolvedKind
	Restriction RuleID // Optional narrower scope for a possible override.
	Unsupported bool
	Source      ReviewedEvidence
	// A different exact target can be established by a scoped review.
	OtherTarget *SyntheticTarget
	Disposition *ReviewedEvidence
}

type ReviewedExemption struct {
	Restriction RuleID
	Target      SyntheticTarget
	Window      Stay
	Conditions  Qualifiers
	Evidence    ReviewedEvidence
}

type ReviewedPrecedence struct {
	Winner, Loser                   RuleID
	WinnerAuthority, LoserAuthority string
	Target                          SyntheticTarget
	Window                          Stay
	Conditions                      Qualifiers
	Evidence                        ReviewedEvidence
}

// ReviewManifestDigest hashes the exact ordered, typed manifest encoding.
// A reviewer supplies the resulting pin separately from the evaluated input.
func ReviewManifestDigest(manifest ReviewManifest) ([32]byte, error) {
	body, err := json.Marshal(manifest)
	if err != nil {
		return [32]byte{}, err
	}
	return sha256.Sum256(body), nil
}

func within(window Stay, instant time.Time) bool {
	return !instant.Before(window.Start) && instant.Before(window.End)
}

func (e ReviewedEvidence) issue(at time.Time, requireObservation bool) ReasonCode {
	if (requireObservation || e.MaxAge != 0) &&
		(e.ObservedAt.IsZero() || e.ObservedAt.After(at) || e.MaxAge == 0) {
		return CoverageMissing
	}
	if e.MaxAge != 0 && at.Sub(e.ObservedAt) > e.MaxAge {
		return EvidenceStale
	}
	return ""
}

func EvaluateReviewed(request ReviewedInput, manifest ReviewManifest, review *ReviewRecord) Result {
	stay := request.Stay.utc()
	if !stay.valid() {
		return newResult(InvalidInput, InvalidStayTime)
	}
	if stay.End.Sub(stay.Start) > maxStay {
		return newResult(InvalidInput, StayLimitExceeded)
	}
	if request.Target.Side > SideRight {
		return newResult(InvalidInput, InvalidTarget)
	}
	if request.AssessAt.IsZero() {
		return newResult(InvalidInput, InvalidAssessmentTime)
	}
	reserved, ok := reviewBudget(manifest, review != nil)
	if !ok {
		return newResult(Failed, EvaluationLimit)
	}
	if !validateReviewManifest(manifest) {
		return newResult(Failed, SnapshotInvalid)
	}
	if review != nil {
		digest, err := ReviewManifestDigest(manifest)
		if err != nil || review.ID == "" || review.Reviewer == "" || !review.ValidAt.valid() ||
			review.Authority != manifest.ReviewAuthority || review.Target != manifest.Target ||
			review.ManifestVersion != manifest.Version || review.ManifestSHA256 != digest {
			return newResult(Failed, SnapshotInvalid)
		}
	}

	input := EvaluationInput{Stay: stay, Target: manifest.Target, Permits: manifest.Permits}
	fixture := CivilSnapshot{
		Absolute: SyntheticSnapshot{Target: manifest.Target}, TimezoneBinding: manifest.TimezoneBinding, Timezone: manifest.Timezone,
		CalendarBinding: manifest.CalendarBinding, Calendar: manifest.Calendar,
	}
	for _, rule := range manifest.Rules {
		refs := []EvidenceRef{rule.Evidence.Ref}
		if rule.Absolute != nil {
			fixture.Absolute.Rules = append(fixture.Absolute.Rules, SyntheticRule{
				ID: rule.ID, Effect: rule.Effect, Permit: rule.Permit,
				FixtureWindow: FixtureWindow{rule.Target, *rule.Absolute, refs},
			})
		} else {
			fixture.Rules = append(fixture.Rules, CivilRule{
				ID: rule.ID, Effect: rule.Effect, Permit: rule.Permit,
				CivilWindow: CivilWindow{rule.Target, *rule.Civil, refs},
			})
		}
	}
	windows := reviewWindows(manifest, stay)
	normalized, reason := normalizeCivil(input, fixture, reserved, windows)
	if reason == JurisdictionUnresolved {
		return unknownReviewResult(stay, reason)
	}
	if reason != "" {
		return newResult(Failed, reason)
	}

	normalizedWindows, _ := preflight(input, normalized.Snapshot)
	events, boundaries, ok := prepareEvents(stay, normalized.Snapshot, input.Permits, normalizedWindows+len(windows), windows)
	if !ok {
		return newResult(Failed, EvaluationLimit)
	}
	if targetApplicability(request.Target, manifest.Target) != Match {
		return unknownReviewResult(stay, TargetUnresolved)
	}
	proof := newReviewedProof(manifest, normalized, review, request.AssessAt)
	active := snapshotWindows(normalized.Snapshot, input.Permits)
	active[reviewWindow] = make([]bool, len(windows))
	result := sweep(events, boundaries, active, proof.prove)
	if proof.reviewed {
		result.Review = &ReviewPin{review.ID, review.ManifestVersion, review.ManifestSHA256}
	}
	addCalendarEvidence(normalized, &result)
	return result
}

func unknownReviewResult(stay Stay, reason ReasonCode) Result {
	result := newResult(Complete, reason)
	result.Intervals = []IntervalResult{{Window: stay, Legal: Unknown, Reasons: []Reason{{Code: reason}}}}
	return result
}

// Keep this order in sync with the active review slices in reviewedProof.
func reviewWindows(m ReviewManifest, stay Stay) []Stay {
	windows := make([]Stay, 0, len(m.Coverage)+len(m.Exclusions)+len(m.Exemptions)+len(m.Precedence))
	for _, claim := range m.Coverage {
		windows = append(windows, claim.Window)
	}
	for _, exclusion := range m.Exclusions {
		windows = append(windows, windowOrStay(exclusion.Window, stay))
	}
	for _, exemption := range m.Exemptions {
		windows = append(windows, exemption.Window)
	}
	for _, edge := range m.Precedence {
		windows = append(windows, edge.Window)
	}
	return windows
}
