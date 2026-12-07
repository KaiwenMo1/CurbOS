package parkingsearch

import (
	"context"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

type fixtureRouting struct{}

func (fixtureRouting) GraphID() string { return "synthetic" }
func (fixtureRouting) Estimate(_ context.Context, mode routing.Mode, endpoint routing.Point, anchors []routing.Point) routing.Table {
	legs := make([]routing.Leg, len(anchors))
	for i, point := range anchors {
		legs[i] = fixtureRouting{}.Path(context.Background(), mode, endpoint, point)
	}
	return routing.Table{Legs: legs}
}
func (fixtureRouting) Path(_ context.Context, mode routing.Mode, from, to routing.Point) routing.Leg {
	if mode == routing.Walk {
		return routing.Unknown("UNREACHABLE")
	}
	seconds, meters := 90.5, 880.0
	return routing.Leg{Status: "STATIC_ESTIMATE", Seconds: &seconds, Meters: &meters, Geometry: []routing.Point{from, to}}
}

func TestStaticTimingAndMissingLegIsolation(t *testing.T) {
	start, err := time.Parse(time.RFC3339, "2026-12-06T23:59:00-08:00")
	if err != nil {
		t.Fatal(err)
	}
	stay := 30
	req := Request{Destination: &Point{0, 0}, Origin: &Point{.002, 0}, DepartureAt: &start, StayMinutes: &stay}
	zone := sample().Zones[0]
	candidate := Candidate{Zone: &zone, LegalEligibility: "UNKNOWN"}
	out := Result{Candidates: []Candidate{candidate}}
	enrich(t.Context(), fixtureRouting{}, req, &out)
	got := out.Candidates[0]
	expected := time.Date(2026, 12, 7, 8, 0, 30, 500_000_000, time.UTC)
	if got.Routing == nil || got.Routing.EstimatedParkingAt == nil || *got.Routing.EstimatedParkingAt != expected ||
		got.Routing.EstimatedParkingEnd == nil || *got.Routing.EstimatedParkingEnd != expected.Add(30*time.Minute) ||
		got.Routing.Walking.Status != "UNKNOWN" || got.Routing.CurbAccess != "UNVERIFIED" || got.LegalEligibility != "UNKNOWN" {
		t.Fatalf("bad static times or partial-leg handling: %+v", got.Routing)
	}
	req.Origin = nil
	missing := selectedPaths(t.Context(), fixtureRouting{}, req, candidate)
	if missing.EstimatedParkingAt == nil || !missing.EstimatedParkingAt.Equal(start) || missing.EstimatedParkingEnd == nil ||
		!missing.EstimatedParkingEnd.Equal(start.Add(30*time.Minute)) || missing.Driving.Reason != "ORIGIN_REQUIRED" {
		t.Fatalf("missing origin should use the requested time as intended arrival: %+v", missing)
	}
	req.StayMinutes = nil
	anyDuration := selectedPaths(t.Context(), fixtureRouting{}, req, candidate)
	if anyDuration.EstimatedParkingAt == nil || anyDuration.EstimatedParkingEnd != nil {
		t.Fatalf("an unspecified duration must leave the end unspecified: %+v", anyDuration)
	}
}
