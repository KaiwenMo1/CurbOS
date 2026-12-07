package parkingsearch

import (
	"cmp"
	"math"
	"slices"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

type RankMode string

const (
	balanced     RankMode = "BALANCED"
	shortestWalk RankMode = "SHORTEST_WALK"
	fastestDrive RankMode = "FASTEST_DRIVE"
	nearest      RankMode = "NEAREST_GEOGRAPHICALLY"

	potentialDiscovery  = "POTENTIAL_DISCOVERY"
	incompleteDiscovery = "INCOMPLETE_DISCOVERY"
)

func (mode RankMode) valid() bool {
	switch mode {
	case "", balanced, shortestWalk, fastestDrive, nearest:
		return true
	default:
		return false
	}
}

type rankCriterion string

const (
	weightedMinutes rankCriterion = "WEIGHTED_MINUTES"
	walkMinutes     rankCriterion = "WALK_MINUTES"
	walkMeters      rankCriterion = "WALK_METERS"
	driveMinutes    rankCriterion = "DRIVE_MINUTES"
	geographyMeters rankCriterion = "GEOGRAPHY_METERS"
)

type RankPolicy struct {
	Mode      RankMode      `json:"mode"`
	Criterion rankCriterion `json:"criterion"`
	DrivePct  int           `json:"drivePct,omitempty"`
	WalkPct   int           `json:"walkPct,omitempty"`
}

type CandidateRank struct {
	Position int             `json:"position,omitempty"`
	Value    *float64        `json:"value,omitempty"`
	Missing  []rankCriterion `json:"missing,omitempty"`
}

func rankPolicy(req Request, options Options) RankPolicy {
	policy := RankPolicy{Mode: req.RankMode}
	if policy.Mode == "" {
		policy.Mode = balanced
	}
	switch policy.Mode {
	case shortestWalk:
		policy.Criterion = walkMeters
	case nearest:
		policy.Criterion = geographyMeters
	case fastestDrive:
		policy.Criterion = driveMinutes
		if req.Origin == nil {
			policy.Criterion = walkMinutes
		}
	case balanced:
		policy.Criterion = walkMinutes
		if req.Origin != nil {
			policy.Criterion = weightedMinutes
			policy.DrivePct = options.HomeDrivePct
			if req.Journey == "out" {
				policy.DrivePct = options.OutDrivePct
			}
			policy.WalkPct = 100 - policy.DrivePct
		}
	}
	return policy
}

func knownMetric(value *float64) bool {
	return value != nil && *value >= 0 && !math.IsInf(*value, 0)
}

func scoreCandidate(candidate *Candidate, policy RankPolicy) CandidateRank {
	var drive, walk routing.Leg
	if candidate.Routing != nil {
		drive, walk = candidate.Routing.Driving, candidate.Routing.Walking
	}
	var score float64
	switch policy.Criterion {
	case geographyMeters:
		score = candidate.DistanceMeters
		if !knownMetric(&score) {
			return CandidateRank{Missing: []rankCriterion{geographyMeters}}
		}
	case walkMeters:
		if walk.Status != "STATIC_ESTIMATE" || !knownMetric(walk.Meters) {
			return CandidateRank{Missing: []rankCriterion{walkMeters}}
		}
		score = *walk.Meters
	case walkMinutes:
		if walk.Status != "STATIC_ESTIMATE" || !knownMetric(walk.Seconds) {
			return CandidateRank{Missing: []rankCriterion{walkMinutes}}
		}
		score = *walk.Seconds / 60
	case driveMinutes:
		if drive.Status != "STATIC_ESTIMATE" || !knownMetric(drive.Seconds) {
			return CandidateRank{Missing: []rankCriterion{driveMinutes}}
		}
		score = *drive.Seconds / 60
	case weightedMinutes:
		var missing []rankCriterion
		if drive.Status != "STATIC_ESTIMATE" || !knownMetric(drive.Seconds) {
			missing = append(missing, driveMinutes)
		}
		if walk.Status != "STATIC_ESTIMATE" || !knownMetric(walk.Seconds) {
			missing = append(missing, walkMinutes)
		}
		if len(missing) > 0 {
			return CandidateRank{Missing: missing}
		}
		score = (*drive.Seconds*float64(policy.DrivePct) + *walk.Seconds*float64(policy.WalkPct)) / 6000
	default:
		return CandidateRank{}
	}
	return CandidateRank{Value: &score}
}

// Rank only the returned set. Preserve evidence and legal outcomes. Unscored
// candidates remain inside their evidence group and follow its scored rows.
func rankCandidates(policy RankPolicy, result *Result) {
	result.Ranking = policy
	for i := range result.Candidates {
		candidate := &result.Candidates[i]
		candidate.Rank = scoreCandidate(candidate, result.Ranking)
	}
	slices.SortFunc(result.Candidates, func(a, b Candidate) int {
		if a.Group != b.Group {
			// Potential Discovery precedes Incomplete Discovery.
			return cmp.Compare(b.Group, a.Group)
		}
		if a.LegalEligibility != b.LegalEligibility {
			return cmp.Compare(a.LegalEligibility, b.LegalEligibility)
		}
		switch {
		case a.Rank.Value == nil && b.Rank.Value != nil:
			return 1
		case a.Rank.Value != nil && b.Rank.Value == nil:
			return -1
		case a.Rank.Value != nil && b.Rank.Value != nil:
			if order := cmp.Compare(*a.Rank.Value, *b.Rank.Value); order != 0 {
				return order
			}
		}
		return cmp.Compare(a.ID, b.ID)
	})
	var group, legal string
	position := 0
	for i := range result.Candidates {
		candidate := &result.Candidates[i]
		if candidate.Group != group || candidate.LegalEligibility != legal {
			group, legal, position = candidate.Group, candidate.LegalEligibility, 0
		}
		if candidate.Rank.Value != nil {
			position++
			candidate.Rank.Position = position
		}
	}
}
