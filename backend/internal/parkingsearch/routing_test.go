package parkingsearch

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

func TestWalkBackUsesPrivateWalkingRouter(t *testing.T) {
	for _, tc := range []struct {
		body string
		code int
	}{
		{`{"from":[-118.25,34.05],"to":[-118.251,34.051]}`, http.StatusOK},
		{`{"from":[-118.25,34.05],"to":[181,0]}`, http.StatusBadRequest},
		{`{"from":[-118.25,34.05]}`, http.StatusBadRequest},
	} {
		req := httptest.NewRequest(http.MethodPost, "/private/walk-back", strings.NewReader(tc.body))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		(&Engine{}).Handler(fixtureRouting{}).ServeHTTP(res, req)
		if res.Code != tc.code || res.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("walk-back status %d: %s", res.Code, res.Body)
		}
		var got routing.Leg
		if tc.code == http.StatusOK && (json.Unmarshal(res.Body.Bytes(), &got) != nil || got.Reason != "UNREACHABLE") {
			t.Fatalf("walk-back did not use the foot profile: %s", res.Body)
		}
	}
}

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
