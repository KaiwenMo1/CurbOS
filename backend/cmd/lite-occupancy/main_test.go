package main

import (
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
)

func storedSample(t *testing.T, at time.Time, rows string) occupancy.Sample {
	t.Helper()
	path := filepath.Join(t.TempDir(), "synthetic-sample.json")
	if err := os.WriteFile(path, []byte(rows), 0o600); err != nil {
		t.Fatal(err)
	}
	sample, err := occupancy.ReplaySample(path, at)
	if err != nil {
		t.Fatal(err)
	}
	return sample
}

func TestCacheProjectsExactIDsAndPreservesLastGoodReportsDuringOutage(t *testing.T) {
	base := time.Date(2026, 1, 1, 0, 2, 0, 0, time.UTC)
	first := storedSample(t, base, `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:01:00","occupancystate":"VACANT"},
	  {"spaceid":"Synthetic-other","eventtime":"2026-01-01T00:01:30","occupancystate":"OCCUPIED"}
	]`)
	c := newCache(inventory{Pin: strings.Repeat("1", 64), IDs: map[string]struct{}{"Synthetic-A": {}}}, "https://example.test")
	if !c.apply(first, base, nil) || len(c.latest.Reports) != 1 || c.latest.Reports["Synthetic-A"].State != "VACANT" {
		t.Fatalf("bad first projection: %+v", c.latest)
	}
	if c.apply(occupancy.Sample{}, base.Add(time.Minute), fmt.Errorf("synthetic outage")) ||
		c.latest.Provider != "UNAVAILABLE" || len(c.latest.Reports) != 1 || c.latest.SourceSHA256 != first.SHA256 {
		t.Fatalf("outage lost the prior document: %+v", c.latest)
	}
	conflict := storedSample(t, base.Add(time.Minute), `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:01:00","occupancystate":"OCCUPIED"}
	]`)
	if !c.apply(conflict, base.Add(time.Minute), nil) || c.latest.Reports["Synthetic-A"].State != "UNKNOWN" {
		t.Fatalf("conflicting source state was used: %+v", c.latest)
	}
	recovered := storedSample(t, base.Add(2*time.Minute), `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:03:00","occupancystate":"OCCUPIED"}
	]`)
	if !c.apply(recovered, base.Add(2*time.Minute), nil) || c.latest.Reports["Synthetic-A"].State != "OCCUPIED" {
		t.Fatalf("did not recover: %+v", c.latest)
	}
	old := storedSample(t, base.Add(3*time.Minute), `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:02:00","occupancystate":"VACANT"}
	]`)
	if c.apply(old, base.Add(3*time.Minute), nil) || c.latest.Reports["Synthetic-A"].State != "OCCUPIED" {
		t.Fatalf("accepted a timestamp regression: %+v", c.latest)
	}
}

func TestInventoryPinAndCacheHTTP(t *testing.T) {
	path := filepath.Join(t.TempDir(), "synthetic-meters.json")
	raw := []byte(fmt.Sprintf(`{"version":1,"inventorySHA256":%q,"meters":[{"id":"Synthetic-A"}]}`, strings.Repeat("1", 64)))
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := readInventory(path, strings.Repeat("0", 64)); err == nil {
		t.Fatal("accepted the wrong snapshot checksum")
	}
	inv, err := readInventory(path, fmt.Sprintf("%x", sha256.Sum256(raw)))
	if err != nil {
		t.Fatal(err)
	}
	c := newCache(inv, "https://example.test")
	for _, scenario := range []struct {
		method, uri, origin string
		code                int
	}{
		{http.MethodGet, feedPath, "https://example.test", 200},
		{http.MethodHead, feedPath, "", 200},
		{http.MethodGet, feedPath, "https://other.test", 403},
		{http.MethodPost, feedPath, "", 405},
		{http.MethodGet, feedPath + "?target=unexpected", "", 404},
	} {
		request := httptest.NewRequest(scenario.method, scenario.uri, nil)
		request.Header.Set("Origin", scenario.origin)
		w := httptest.NewRecorder()
		c.serve(w, request)
		if w.Code != scenario.code {
			t.Fatalf("got %d, want %d for %+v", w.Code, scenario.code, scenario)
		}
		if w.Code == 200 && w.Header().Get("Access-Control-Allow-Origin") != scenario.origin {
			t.Fatal("wrong CORS reflection")
		}
	}
}

func TestPartialPollRetainsNewestReportsWithoutReconfirmingOmittedOrOlderRows(t *testing.T) {
	at := time.Date(2026, 1, 1, 0, 4, 0, 0, time.UTC)
	c := newCache(inventory{Pin: strings.Repeat("1", 64), IDs: map[string]struct{}{
		"Synthetic-A": {}, "Synthetic-B": {}, "Synthetic-C": {},
	}}, "https://example.test")
	c.apply(storedSample(t, at, `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:03:00","occupancystate":"VACANT"},
	  {"spaceid":"Synthetic-B","eventtime":"2026-01-01T00:03:10","occupancystate":"OCCUPIED"},
	  {"spaceid":"Synthetic-C","eventtime":"2026-01-01T00:03:20","occupancystate":"VACANT"}
	]`), at, nil)
	next := at.Add(30 * time.Second)
	if !c.apply(storedSample(t, next, `[
	  {"spaceid":"Synthetic-A","eventtime":"2026-01-01T00:02:00","occupancystate":"OCCUPIED"},
	  {"spaceid":"Synthetic-C","eventtime":"2026-01-01T00:04:10","occupancystate":"OCCUPIED"}
	]`), next, nil) {
		t.Fatal("partial poll should still update the usable source record")
	}
	a, b, changed := c.latest.Reports["Synthetic-A"], c.latest.Reports["Synthetic-B"], c.latest.Reports["Synthetic-C"]
	if len(c.latest.Reports) != 3 ||
		a.Confirmed || a.State != "VACANT" || a.ObservedAt.Format(time.RFC3339) != "2026-01-01T00:03:00Z" ||
		b.Confirmed || b.State != "OCCUPIED" || b.ObservedAt.Format(time.RFC3339) != "2026-01-01T00:03:10Z" ||
		!changed.Confirmed || changed.State != "OCCUPIED" || changed.ObservedAt.Format(time.RFC3339) != "2026-01-01T00:04:10Z" {
		t.Fatalf("partial poll altered historical knowledge: %+v", c.latest.Reports)
	}
}
