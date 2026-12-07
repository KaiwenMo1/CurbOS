package parkingsearch

import (
	"math"
	"slices"
	"testing"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

func rankingCandidate(id, group string, geography, drive, walk, walkDistance float64) Candidate {
	return Candidate{Zone: Zone{ID: id}, Group: group, LegalEligibility: "UNKNOWN",
		DistanceMeters: geography, Routing: &CandidateRouting{
			Driving: routing.Leg{Status: "STATIC_ESTIMATE", Seconds: &drive},
			Walking: routing.Leg{Status: "STATIC_ESTIMATE", Seconds: &walk, Meters: &walkDistance},
		}}
}

func TestRankModes(t *testing.T) {
	a := rankingCandidate("z-a", potentialDiscovery, 40, 60, 240, 60)
	b := rankingCandidate("z-b", potentialDiscovery, 15, 300, 60, 90)
	origin := &Point{0, 0}
	tests := []struct {
		name                    string
		req                     Request
		first                   string
		to                      rankCriterion
		value                   float64
		driveWeight, walkWeight int
	}{
		{"Balanced Home default", Request{Journey: "home", Origin: origin}, b.ID, weightedMinutes, 2.2, 30, 70},
		{"Balanced Out", Request{Journey: "out", RankMode: balanced, Origin: origin}, a.ID, weightedMinutes, 2.5, 50, 50},
		{"Shortest walk measures distance", Request{RankMode: shortestWalk, Origin: origin}, a.ID, walkMeters, 60, 0, 0},
		{"Fastest drive measures duration", Request{RankMode: fastestDrive, Origin: origin}, a.ID, driveMinutes, 1, 0, 0},
		{"Nearest geographically", Request{RankMode: nearest, Origin: origin}, b.ID, geographyMeters, 15, 0, 0},
		{"Balanced without an origin", Request{RankMode: balanced}, b.ID, walkMinutes, 1, 0, 0},
		{"Fastest drive without an origin", Request{RankMode: fastestDrive}, b.ID, walkMinutes, 1, 0, 0},
		{"Nearest without an origin", Request{RankMode: nearest}, b.ID, geographyMeters, 15, 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			out := Result{Candidates: []Candidate{a, b}}
			rankCandidates(rankPolicy(tt.req, Defaults()), &out)
			head := out.Candidates[0]
			if head.ID != tt.first || head.Rank.Position != 1 || out.Candidates[1].Rank.Position != 2 ||
				head.Rank.Value == nil || math.Abs(*head.Rank.Value-tt.value) > 1e-12 ||
				out.Ranking.Criterion != tt.to || out.Ranking.DrivePct != tt.driveWeight || out.Ranking.WalkPct != tt.walkWeight {
				t.Fatalf("ranking %v, first %+v, second %+v", out.Ranking, head, out.Candidates[1])
			}
		})
	}
}

func TestRankStableTiesAndEvidenceBoundaries(t *testing.T) {
	nearestUnverified := rankingCandidate("a", incompleteDiscovery, 1, 1, 1, 1)
	a := rankingCandidate("b", potentialDiscovery, 10, 120, 120, 10)
	b := rankingCandidate("c", potentialDiscovery, 20, 120, 120, 20)
	missing := rankingCandidate("d", potentialDiscovery, 1, 1, 1, 1)
	missing.Routing.Driving = routing.Unknown("UNREACHABLE")
	want := []string{"b", "c", "d", "a"}
	for _, input := range [][]Candidate{{b, nearestUnverified, missing, a}, {missing, a, b, nearestUnverified}} {
		out := Result{Candidates: input}
		rankCandidates(rankPolicy(Request{Journey: "home", Origin: &Point{0, 0}, RankMode: balanced}, Defaults()), &out)
		for i, candidate := range out.Candidates {
			if candidate.ID != want[i] || candidate.LegalEligibility != "UNKNOWN" {
				t.Fatalf("position %d produced %+v", i, candidate)
			}
		}
		if out.Candidates[2].Rank.Position != 0 || out.Candidates[2].Rank.Value != nil ||
			!slices.Equal(out.Candidates[2].Rank.Missing, []rankCriterion{driveMinutes}) ||
			out.Candidates[3].Rank.Position != 1 {
			t.Fatalf("group ranks %+v / %+v", out.Candidates[2].Rank, out.Candidates[3].Rank)
		}
	}
}

func TestRankRequiredMetrics(t *testing.T) {
	complete := rankingCandidate("valid", potentialDiscovery, 3, 0, 0, 0)
	partial := rankingCandidate("partial", potentialDiscovery, 2, 1, 1, 1)
	partial.Routing.Walking.Seconds = nil
	nan := math.NaN()
	partial.Routing.Driving.Seconds = &nan
	geoOnly := Candidate{Zone: Zone{ID: "geo"}, Group: potentialDiscovery, DistanceMeters: 1, LegalEligibility: "UNKNOWN"}
	candidates := []Candidate{geoOnly, partial, complete}
	origin := &Point{0, 0}
	check := func(req Request, positions ...string) Result {
		t.Helper()
		out := Result{Candidates: slices.Clone(candidates)}
		rankCandidates(rankPolicy(req, Defaults()), &out)
		var got []string
		for _, candidate := range out.Candidates {
			if candidate.Rank.Position > 0 {
				got = append(got, candidate.ID)
			}
		}
		if !slices.Equal(got, positions) || len(out.Candidates) != len(candidates) {
			t.Fatalf("mode %v: ranked %v, want %v", req.RankMode, got, positions)
		}
		return out
	}
	out := check(Request{RankMode: balanced, Origin: origin}, "valid")
	if !slices.Equal(out.Candidates[2].Rank.Missing, []rankCriterion{driveMinutes, walkMinutes}) {
		t.Fatalf("both missing inputs must be explicit: %+v", out.Candidates[2].Rank)
	}
	check(Request{RankMode: balanced}, "valid")
	check(Request{RankMode: fastestDrive, Origin: origin}, "valid")
	check(Request{RankMode: shortestWalk, Origin: origin}, "valid", "partial")
	check(Request{RankMode: nearest}, "geo", "partial", "valid")
}

func TestTunableBalancedWeights(t *testing.T) {
	options := Defaults()
	options.HomeDrivePct = 80
	options.OutDrivePct = 15
	for _, tc := range []struct {
		journey  string
		drivePct int
	}{{"home", 80}, {"out", 15}} {
		policy := rankPolicy(Request{Journey: tc.journey, Origin: &Point{0, 0}}, options)
		if !options.valid() || policy.DrivePct != tc.drivePct || policy.WalkPct != 100-tc.drivePct {
			t.Fatalf("policy %+v", policy)
		}
	}
	options.OutDrivePct = 101
	if options.valid() {
		t.Fatal("an out-of-range weight was accepted")
	}
}
