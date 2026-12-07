package occupancy

import (
	"testing"
	"time"
)

func TestProfileDisambiguatesCoverageFreshnessAndTransitions(t *testing.T) {
	at := time.Date(2026, 12, 7, 8, 0, 0, 0, time.UTC)
	old, err := measureSample([]byte(`[
	  {"spaceid":"a","eventtime":"2026-12-07T07:58:00","occupancystate":"VACANT"},
	  {"spaceid":"b","eventtime":"2026-12-07T07:56:00","occupancystate":"VACANT"},
	  {"spaceid":"c","eventtime":"2026-12-07T07:59:10","occupancystate":"UNKNOWN"}
	]`), at)
	if err != nil {
		t.Fatal(err)
	}
	current, err := measureSample([]byte(`[
	  {"spaceid":"a","eventtime":"2026-12-07T08:00:10","occupancystate":"OCCUPIED"},
	  {"spaceid":"b","eventtime":"2026-12-07T07:56:00","occupancystate":"OCCUPIED"},
	  {"spaceid":"c","eventtime":"2026-12-07T08:00:30","occupancystate":"VACANT"},
	  {"spaceid":"unmatched","eventtime":"2026-12-06T08:00:00","occupancystate":"VACANT"},
	  {"spaceid":"duplicate","eventtime":"2026-12-07T08:00:10","occupancystate":"VACANT"},
	  {"spaceid":"duplicate","eventtime":"2026-12-07T08:00:10","occupancystate":"OCCUPIED"},
	  {"spaceid":"future","eventtime":"2026-12-07T08:01:01","occupancystate":"VACANT"}
	]`), at.Add(time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if row := current.SpaceReport("a"); row == nil || row.State != "OCCUPIED" || !row.ObservedAt.Equal(at.Add(10*time.Second)) {
		t.Fatalf("tracked report lost provider event evidence: %+v", row)
	}
	if row := old.SpaceReport("c"); row == nil || row.State != "UNKNOWN" {
		t.Fatalf("reported unknown must remain distinct from an absent row: %+v", row)
	}
	for _, id := range []string{"no-evidence", "duplicate", "future"} {
		if row := current.SpaceReport(id); row != nil {
			t.Fatalf("unexpected report for %s: %+v", id, row)
		}
	}
	inventory := Inventory{Rows: 5, Spaces: []Space{
		{ID: "a", Point: Point{-118.447978, 34.0619965}},
		{ID: "b", Point: Point{-118.448, 34.062}},
		{ID: "c", Point: Point{-118.449, 34.062}},
		{ID: "no-evidence", Point: Point{-118.448, 34.062}},
		{ID: "duplicate", Point: Point{-118.448, 34.062}},
	}}
	got, err := ProfileSample(inventory, current, &old)
	if err != nil {
		t.Fatal(err)
	}
	if got.Rows != 7 || got.RejectedRows != 1 || got.DuplicateIDs != 1 || got.Joined != 3 || got.WithoutJoin != 1 ||
		got.Feed.Age["under1m"] != 2 || got.Feed.Age["5to15m"] != 1 || got.Feed.Age["24hOrOlder"] != 1 ||
		got.Feed.Fresh != (StateCounts{Vacant: 1, Occupied: 1}) {
		t.Fatalf("unexpected profile: %+v", got)
	}
	activity := got.Feed.Activity
	if activity.Compared != 3 || activity.Advanced != 2 || activity.KnownCompared != 2 ||
		activity.KnownTransitions != 1 || activity.SameTimeConflict != 1 || activity.ElapsedSeconds != 60 {
		t.Fatalf("unexpected transitions: %+v", activity)
	}
	center := got.CandidateCircles["westwood_100m"]
	if center.Inventory != 5 || center.Reported != 3 || center.Fresh.Occupied != 1 {
		t.Fatalf("unexpected candidate-circle coverage: %+v", center)
	}
	if got.JoinedVacant["westwood"] != [5]int{1, 1, 1, 1, 1} ||
		got.JoinedVacant["citywide"] != [5]int{1, 1, 1, 1, 1} || got.JoinedVacant["downtown"] != [5]int{} {
		t.Fatalf("unexpected joined age counts: %+v", got.JoinedVacant)
	}
	if _, err := ProfileSample(inventory, old, &current); err == nil {
		t.Fatal("reversed retrieval order accepted")
	}
}
