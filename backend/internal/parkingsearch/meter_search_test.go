package parkingsearch

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMeterAndCurbDestinationSearch(t *testing.T) {
	if os.Getenv("CURBOS_TEST_METER_STORE") != "1" {
		t.Skip("run with make meter-test")
	}
	ctx := t.Context()
	config := func(user, password string) *pgxpool.Config {
		cfg, err := pgxpool.ParseConfig("host=127.0.0.1 sslmode=disable dbname=curbos_private_search user=" + user + " port=" + os.Getenv("CURBOS_SEARCH_PORT"))
		if err != nil {
			t.Fatal(err)
		}
		cfg.ConnConfig.Password = os.Getenv(password)
		return cfg
	}
	writer, err := pgxpool.NewWithConfig(ctx, config("curbos_meter_writer", "CURBOS_METER_WRITER_PASSWORD"))
	if err != nil {
		t.Fatal(err)
	}
	defer writer.Close()
	store := occupancy.Store{Pool: writer}
	pin := strings.Repeat("d", 64)
	now := time.Now().UTC()
	inventory := occupancy.Inventory{Digest: pin,
		Manifest: occupancy.Manifest{Kind: "SYNTHETIC", Version: 1, RetrievedAt: now, SourceAsOf: now},
		Spaces: []occupancy.Space{
			{ID: "mixed", Point: occupancy.Point{0, 0}},
			{ID: "vacant", Point: occupancy.Point{1, 1}},
			{ID: "occupied", Point: occupancy.Point{1, 1.0001}},
			{ID: "stale", Point: occupancy.Point{1, 1.0002}},
			{ID: "unseen", Point: occupancy.Point{1, 1.0003}},
			{ID: "near-occupied", Point: occupancy.Point{2, 2}},
			{ID: "near-stale", Point: occupancy.Point{2, 2.0001}},
			{ID: "far-vacant-1", Point: occupancy.Point{2, 2.0012}},
			{ID: "far-vacant-2", Point: occupancy.Point{2, 2.0013}},
			{ID: "far-vacant-3", Point: occupancy.Point{2, 2.0014}},
			{ID: "regional-fresh", Point: occupancy.Point{-118.25, 34.04}},
			{ID: "regional-older", Point: occupancy.Point{-118.251, 34.04}},
		},
	}
	if err := store.ActivateInventory(ctx, inventory); err != nil {
		t.Fatal(err)
	}
	event := now.Format("2006-01-02T15:04:05")
	stale := now.Add(-time.Hour).Format("2006-01-02T15:04:05")
	poll := fmt.Sprintf(`[{"spaceid":"vacant","occupancystate":"VACANT","eventtime":%[1]q},
		{"spaceid":"occupied","occupancystate":"OCCUPIED","eventtime":%[1]q},
		{"spaceid":"stale","occupancystate":"VACANT","eventtime":%[2]q},
		{"spaceid":"near-occupied","occupancystate":"OCCUPIED","eventtime":%[1]q},
		{"spaceid":"near-stale","occupancystate":"VACANT","eventtime":%[2]q},
		{"spaceid":"far-vacant-1","occupancystate":"VACANT","eventtime":%[1]q},
		{"spaceid":"far-vacant-2","occupancystate":"VACANT","eventtime":%[1]q},
		{"spaceid":"far-vacant-3","occupancystate":"VACANT","eventtime":%[1]q},
		{"spaceid":"regional-fresh","occupancystate":"OCCUPIED","eventtime":%[1]q},
		{"spaceid":"regional-older","occupancystate":"VACANT","eventtime":%[2]q}]`, event, stale)
	if err := store.ApplyPoll(ctx, inventory, []byte(poll), now); err != nil {
		t.Fatal(err)
	}
	engine, err := Open(ctx, config("curbos_search", "CURBOS_SEARCH_PASSWORD"), sample(), strings.Repeat("a", 64), Defaults())
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close()
	if err := engine.EnableMeters(300); err != nil {
		t.Fatal(err)
	}
	handler := engine.Handler(fixtureRouting{})
	post := func(path string, input any, status int, result any) {
		t.Helper()
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s returned %d with %s", path, rec.Code, rec.Body)
		}
		if result != nil {
			if err := json.Unmarshal(rec.Body.Bytes(), result); err != nil {
				t.Fatal(err)
			}
		}
	}
	input := Request{Destination: &Point{1, 1}, Journey: "home"}
	var first, second Result
	post("/private/search", input, 200, &first)
	post("/private/search", input, 200, &second)
	if first.DepartureAt.Before(now) || !second.DepartureAt.After(first.DepartureAt) || first.StayMinutes != nil ||
		first.Nearby != (SourceCounts{MeterSpaces: 4}) || first.MeterSnapshot.InventorySHA256 != pin ||
		first.MeterCounts.Vacant != 1 || first.MeterCounts.Occupied != 1 || first.MeterCounts.ExpiresAt == nil ||
		first.MeterCounts.Stale != 1 || first.MeterCounts.Missing != 1 ||
		first.MeterCounts.Reported != (occupancy.StateCounts{Vacant: 2, Occupied: 1}) ||
		len(first.Candidates) != 4 {
		t.Fatalf("unexpected meter-only result: %+v", first)
	}
	expected := map[string]string{"vacant": "VACANT", "occupied": "OCCUPIED", "stale": "STALE", "unseen": "NO_COVERAGE"}
	for _, c := range first.Candidates {
		if c.Kind != meterSpace || c.Zone != nil || c.Meter == nil || c.ID != "meter:"+c.Meter.ID ||
			c.Occupancy != expected[c.Meter.ID] || c.Routing.EstimatedParkingAt == nil ||
			!c.Routing.EstimatedParkingAt.Equal(first.DepartureAt) || c.Routing.EstimatedParkingEnd != nil ||
			c.LegalEligibility != "UNKNOWN" {
			t.Fatalf("invalid meter projection: %+v", c)
		}
	}
	var region occupancy.View
	post("/private/meters", map[string]any{"bounds": occupancy.RegionalBrowseBounds(), "display": "known"}, 200, &region)
	if region.EvidenceKind != "SYNTHETIC" || region.InventorySHA256 != pin || len(region.Meters) != 2 || region.Truncated ||
		region.Meters[0].ID != "regional-fresh" || region.Meters[0].Status != "OCCUPIED" ||
		region.Meters[1].ID != "regional-older" || region.Meters[1].Status != "STALE" || region.Meters[1].Reported != "VACANT" {
		t.Fatalf("unexpected regional report snapshot: %+v", region)
	}
	var refreshed occupancy.View
	watch := map[string]any{"inventorySHA256": pin, "spaceIds": []string{"vacant"}, "destination": input.Destination, "radiusMeters": 600}
	post("/private/meters", watch, 200, &refreshed)
	if len(refreshed.Meters) != 1 || refreshed.Meters[0].ID != "vacant" || refreshed.Nearby.Total != 4 {
		t.Fatalf("pinned refresh mixed the viewport and result area: %+v", refreshed)
	}
	watch["inventorySHA256"] = strings.Repeat("e", 64)
	post("/private/meters", watch, 409, nil)
	stay := 42
	explicit := now.Add(3 * time.Hour).Truncate(time.Second)
	input = Request{Destination: &Point{0, 0}, Journey: "home", Origin: &Point{.01, 0}, DepartureAt: &explicit, StayMinutes: &stay}
	var mixed Result
	post("/private/search", input, 200, &mixed)
	if mixed.Nearby != (SourceCounts{MeterSpaces: 1, CurbSegments: 3}) || !mixed.DepartureAt.Equal(explicit) ||
		mixed.StayMinutes == nil || *mixed.StayMinutes != stay || len(mixed.Candidates) != 4 {
		t.Fatalf("unexpected mixed search: %+v", mixed)
	}
	route := struct {
		Request
		SpaceID         string `json:"spaceId"`
		InventorySHA256 string `json:"inventorySHA256"`
		RoutingGraphID  string `json:"routingGraphId"`
	}{input, "mixed", pin, "synthetic"}
	var selected struct {
		SpaceID     string
		DepartureAt time.Time
		Routing     CandidateRouting
	}
	post("/private/meter-route", route, 200, &selected)
	if selected.SpaceID != "mixed" || !selected.DepartureAt.Equal(explicit) ||
		selected.Routing.EstimatedParkingAt == nil || !selected.Routing.EstimatedParkingAt.Equal(explicit.Add(90500*time.Millisecond)) ||
		selected.Routing.EstimatedParkingEnd == nil || !selected.Routing.EstimatedParkingEnd.Equal(explicit.Add(90500*time.Millisecond+42*time.Minute)) {
		t.Fatalf("unexpected selected meter route: %+v", selected)
	}
	route.InventorySHA256 = strings.Repeat("e", 64)
	post("/private/meter-route", route, 404, nil)

	t.Run("vacancy search uses fresh reports for radius and result cap", func(t *testing.T) {
		options := Defaults()
		options.Target, options.Cap = 2, 2
		capped, err := Open(ctx, config("curbos_search", "CURBOS_SEARCH_PASSWORD"), sample(), strings.Repeat("a", 64), options)
		if err != nil {
			t.Fatal(err)
		}
		defer capped.Close()
		if err := capped.EnableMeters(300); err != nil {
			t.Fatal(err)
		}
		handler = capped.Handler(fixtureRouting{})
		trip := Request{Destination: &Point{2, 2}, Journey: "home", DepartureAt: &explicit}
		var all Result
		post("/private/search", trip, 200, &all)
		if len(all.Steps) != 1 || all.Steps[0] != (Step{100, 2}) || len(all.Candidates) != 2 ||
			all.Candidates[0].Occupancy != "OCCUPIED" || all.Candidates[1].Occupancy != "STALE" {
			t.Fatalf("all locations should stop at the nearby inventory: %+v", all)
		}

		trip.VacantOnly = true
		var vacant Result
		post("/private/search", trip, 200, &vacant)
		if len(vacant.Steps) != 2 || vacant.Steps[0] != (Step{100, 0}) || vacant.Steps[1] != (Step{200, 3}) ||
			vacant.Nearby.MeterSpaces != 5 || vacant.MeterCounts.Vacant != 3 || len(vacant.Candidates) != 2 ||
			vacant.MeterCounts.Reported != (occupancy.StateCounts{Vacant: 4, Occupied: 1}) || vacant.MeterCounts.Stale != 1 ||
			!vacant.Truncated || !vacant.DepartureAt.Equal(explicit) {
			t.Fatalf("vacancy search should widen and include fresh reports up to its cap: %+v", vacant)
		}
		for i, candidate := range vacant.Candidates {
			if candidate.ID != fmt.Sprintf("meter:far-vacant-%d", i+1) || candidate.Occupancy != "VACANT" ||
				candidate.LegalEligibility != "UNKNOWN" || candidate.Routing == nil {
				t.Fatalf("incorrect vacancy candidate: %+v", candidate)
			}
		}

		var countsOnly occupancy.View
		post("/private/meters", map[string]any{"inventorySHA256": pin, "spaceIds": []string{},
			"destination": trip.Destination, "radiusMeters": 200}, 200, &countsOnly)
		if countsOnly.Meters == nil || len(countsOnly.Meters) != 0 || countsOnly.Nearby.Vacant != 3 ||
			countsOnly.Nearby.Reported != (occupancy.StateCounts{Vacant: 4, Occupied: 1}) {
			t.Fatalf("counts-only refresh should preserve radius totals: %+v", countsOnly)
		}

		trip.Destination = &Point{3, 3}
		var empty Result
		post("/private/search", trip, 200, &empty)
		if empty.Candidates == nil || len(empty.Candidates) != 0 || empty.Truncated ||
			empty.StopReason != "RADIUS_LIMIT" || empty.Steps[len(empty.Steps)-1] != (Step{600, 0}) {
			t.Fatalf("vacancy search should return an empty list at the radius limit: %+v", empty)
		}
	})
}
