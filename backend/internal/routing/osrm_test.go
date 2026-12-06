package routing

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

var graph = strings.Repeat("e", 64)

func pointsFromPath(t *testing.T, raw string) []Point {
	t.Helper()
	var out []Point
	for _, coordinate := range strings.Split(raw, ";") {
		fields := strings.Split(coordinate, ",")
		if len(fields) != 2 {
			t.Errorf("bad lon/lat coordinate %q", coordinate)
			return nil
		}
		x, xerr := strconv.ParseFloat(fields[0], 64)
		y, yerr := strconv.ParseFloat(fields[1], 64)
		if xerr != nil || yerr != nil || x > -118 || y < 34 {
			t.Errorf("coordinates not in lon,lat order: %v", fields)
		}
		out = append(out, Point{x, y})
	}
	return out
}

func fixture(t *testing.T, mode Mode, variant string, tableCalls, routeCalls *atomic.Int32) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.Split(r.URL.Path, "/")
		if len(path) != 5 || path[2] != "v1" || path[3] != string(mode) {
			t.Errorf("wrong profile or request: %s", r.URL.Path)
			http.Error(w, "bad profile", 400)
			return
		}
		type item struct {
			Location Point   `json:"location"`
			Distance float64 `json:"distance"`
			Hint     string  `json:"hint"`
		}
		points := pointsFromPath(t, path[4])
		out := map[string]any{"code": "Ok", "data_version": graph + "-" + string(mode)}
		if variant == "wrong graph" {
			out["data_version"] = graph + "-other"
		}
		switch path[1] {
		case "nearest":
			if r.URL.Query().Get("radiuses") != "35" {
				t.Error("unbounded nearest call")
			}
			if points[0][0] == -118.225 {
				p := Point{points[0][0] + .001, points[0][1]}
				out["waypoints"] = []item{{p, distance(p, points[0]), "far"}}
			} else {
				out["waypoints"] = []item{{points[0], 0, "synthetic_hint"}}
			}
		case "table":
			tableCalls.Add(1)
			q := r.URL.Query()
			if q.Has("fallback_speed") || len(points) > batchLimit+1 ||
				q.Get("annotations") != "duration,distance" || len(strings.Split(q.Get("hints"), ";")) != len(points) {
				t.Error("unexpected matrix options")
			}
			waypoints := func(indices string) []item {
				var items []item
				for _, raw := range strings.Split(indices, ";") {
					i, _ := strconv.Atoi(raw)
					items = append(items, item{points[i], 0, "synthetic_hint"})
				}
				return items
			}
			from, to := waypoints(q.Get("sources")), waypoints(q.Get("destinations"))
			if mode == Drive && (len(from) != 1 || from[0].Location != points[0]) ||
				mode == Walk && (len(to) != 1 || to[0].Location != points[0]) {
				t.Error("matrix source and destination reversed")
			}
			durations, distances := make([][]any, len(from)), make([][]any, len(from))
			for i, src := range from {
				for _, dest := range to {
					var secs, meters any = 61.25, 140.5
					if mode == Walk {
						secs, meters = 120.5, 110.25
					}
					if src.Location[0] == -118.245 || dest.Location[0] == -118.245 {
						secs, meters = nil, nil
					}
					durations[i] = append(durations[i], secs)
					distances[i] = append(distances[i], meters)
				}
			}
			if variant == "wrong shape" {
				durations = nil
			}
			if variant == "swapped" && len(to) > 1 {
				to[0], to[1] = to[1], to[0]
			}
			out["sources"], out["destinations"], out["durations"], out["distances"] = from, to, durations, distances
		case "route":
			routeCalls.Add(1)
			if len(points) != 2 || r.URL.Query().Get("overview") != "full" || r.URL.Query().Get("geometries") != "geojson" {
				t.Error("expected selected full route")
			}
			out["waypoints"] = []item{{points[0], 0, "fixture"}, {points[1], 0, "fixture"}}
			out["routes"] = []any{map[string]any{"duration": 61.25, "distance": 140.5,
				"geometry": map[string]any{"type": "LineString", "coordinates": points}}}
		default:
			t.Errorf("unexpected OSRM call %s", path[1])
		}
		_ = json.NewEncoder(w).Encode(out)
	}))
}

func TestOSRMBatchedDirectionsAndPartialFailures(t *testing.T) {
	for _, variant := range []string{"working", "wrong graph", "wrong shape", "swapped"} {
		t.Run(variant, func(t *testing.T) {
			var tables, paths atomic.Int32
			car, foot := fixture(t, Drive, variant, &tables, &paths), fixture(t, Walk, variant, &tables, &paths)
			defer car.Close()
			defer foot.Close()
			router, err := NewOSRM(car.URL, foot.URL, graph)
			if err != nil {
				t.Fatal(err)
			}
			base := Point{-118.252, 34.05}
			anchors := []Point{{-118.248, 34.05}, {-118.245, 34.05}, {-118.225, 34.05}}
			for i := range 17 {
				anchors = append(anchors, Point{-118.251 + .00005*float64(i), 34.051})
			}
			drive := router.Estimate(t.Context(), Drive, base, anchors)
			if len(drive.Legs) != len(anchors) {
				t.Fatal("matrix lost candidate indexes")
			}
			if variant != "working" {
				if drive.Legs[0].Reason != "ROUTING_INVALID_RESPONSE" {
					t.Fatalf("accepted invalid graph/matrix: %+v", drive.Legs[0])
				}
				return
			}
			walk := router.Estimate(t.Context(), Walk, base, anchors)
			if tables.Load() != 4 || paths.Load() != 0 {
				t.Fatalf("unexpected table/route count: %d/%d", tables.Load(), paths.Load())
			}
			for _, batch := range []Table{drive, walk} {
				if batch.Legs[0].Status != "STATIC_ESTIMATE" || batch.Legs[1].Reason != "UNREACHABLE" ||
					batch.Legs[2].Reason != "NO_SNAP_WITHIN_LIMIT" || batch.Legs[3].Status != "STATIC_ESTIMATE" {
					t.Fatalf("partial failure lost slot bindings: %+v", batch.Legs[:4])
				}
			}
			if *drive.Legs[0].Seconds != 61.25 || *drive.Legs[0].Meters != 140.5 || *walk.Legs[0].Meters != 110.25 ||
				drive.Legs[0].To.Point != anchors[0] || walk.Legs[0].From.Point != anchors[0] {
				t.Fatal("wrong units or endpoint mapping")
			}
			path := router.Path(t.Context(), Drive, base, anchors[0])
			if paths.Load() != 1 || len(path.Geometry) != 2 || path.Geometry[0] != base ||
				path.Geometry[1] != anchors[0] || path.Status != "STATIC_ESTIMATE" {
				t.Fatalf("unexpected selected route: %+v", path)
			}
		})
	}
}

func TestOSRMDeadlineAndLocalOrigins(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(3 * time.Second):
			fmt.Fprintln(w, "{}")
		}
	}))
	defer server.Close()
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "disabled", 503)
	}))
	defer other.Close()
	for _, bad := range []string{"https://map.invalid", "http://localhost:5001", "http://127.0.0.1:5001/extra", "http://user@127.0.0.1:5001"} {
		if _, err := NewOSRM(bad, server.URL, graph); err == nil {
			t.Errorf("accepted invalid origin %s", bad)
		}
	}
	router, err := NewOSRM(server.URL, other.URL, graph)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Millisecond)
	defer cancel()
	got := router.Path(ctx, Drive, Point{}, Point{})
	if got.Reason != "ROUTING_DEADLINE" || got.Status != "UNKNOWN" || len(got.Geometry) > 0 {
		t.Fatalf("unexpected canceled route: %+v", got)
	}
	got = router.Path(t.Context(), Walk, Point{}, Point{})
	if got.Reason != "ROUTING_UNAVAILABLE" {
		t.Fatalf("unexpected upstream failure: %+v", got)
	}
}

func TestAlongLineMidpoint(t *testing.T) {
	line := []Point{{0, 0}, {0, 0}, {0, .01}, {.03, .01}}
	p := Midpoint(line)
	if p[0] < .0099 || p[0] > .0101 || p[1] != .01 {
		t.Fatalf("expected midpoint along second segment: %v", p)
	}
}
