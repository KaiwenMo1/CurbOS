package parkingsearch

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	a = "00000000-0000-4000-8000-000000000001"
	b = "00000000-0000-4000-8000-000000000002"
	c = "00000000-0000-4000-8000-000000000003"
	d = "00000000-0000-4000-8000-000000000004"
)

func sample() Corpus {
	makeZone := func(id string, latitude float64) Zone {
		return Zone{ID: id, Geometry: &Line{"LineString", []Point{{-0.003, latitude}, {0.003, latitude}}},
			Side: "LEFT", Street: "Synthetic Line", PolicyStatus: "COMPLETE", PolicyParseStatus: "PASSED",
			PolicyIDs: []string{a}, QA: "ACCEPTED", OriginalQA: "REVIEW_REQUIRED", OriginalReasons: []string{"SOURCE_CRS_UNDECLARED"}}
	}
	unverified := makeZone(c, .0014)
	unverified.QA = "REVIEW_REQUIRED"
	unverified.Reasons = []string{"STREET_SIDE_UNKNOWN"}
	unverified.Side = "UNKNOWN"
	excluded := makeZone(d, .0001)
	excluded.Geometry = nil
	excluded.QA, excluded.OriginalQA = "EXCLUDED", "EXCLUDED"
	excluded.Reasons = []string{"POLICY_REFERENCE_NOT_FOUND"}
	excluded.OriginalReasons = []string{"POLICY_REFERENCE_NOT_FOUND", "SOURCE_CRS_UNDECLARED"}
	sha := strings.Repeat("b", 64)
	return Corpus{Version: 1, Provenance: Provenance{AreaID: a, BatchID: b, Title: "Synthetic area",
		Publisher: "Synthetic", Attribution: "Synthetic", Kind: "SYNTHETIC_FIXTURE", ReportSHA256: sha,
		Artifacts: []Artifact{
			{"zones", a, sha, "2026-01-01T00:00:00Z", "Synthetic"},
			{"policies", b, sha, "2026-01-01T00:00:00Z", "Synthetic"},
			{"areas", c, sha, "2026-01-01T00:00:00Z", "Synthetic"},
		}},
		Zones: []Zone{makeZone(b, .0005), unverified, makeZone(a, .0005), excluded}}
}

func TestPrivateCorpusPinAndDuplicateIDs(t *testing.T) {
	path := filepath.Join(t.TempDir(), "synthetic.json")
	corpus := sample()
	put := func() string {
		t.Helper()
		body, err := json.Marshal(corpus)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, body, 0o600); err != nil {
			t.Fatal(err)
		}
		sha := sha256.Sum256(body)
		return hex.EncodeToString(sha[:])
	}
	sha := put()
	if got, err := LoadCorpus(path, sha); err != nil || len(got.Zones) != len(corpus.Zones) {
		t.Fatalf("valid pinned corpus refused: %v", err)
	}
	if _, err := LoadCorpus(path, strings.Repeat("0", 64)); err == nil {
		t.Fatal("incorrect digest was accepted")
	}
	corpus.Zones = append(corpus.Zones, corpus.Zones[0])
	if _, err := LoadCorpus(path, put()); err == nil {
		t.Fatal("duplicate source Zone was accepted")
	}
}

func TestRequestRejectsInvalidInput(t *testing.T) {
	app := (&Engine{options: Defaults()}).Handler(nil)
	for _, body := range []string{
		`{"journey":"home"}`,
		`{"destination":[0],"journey":"home"}`,
		`{"destination":[0,0,0],"journey":"home"}`,
		`{"destination":[null,0],"journey":"home"}`,
		`{"destination":[180.0001,0],"journey":"home"}`,
		`{"destination":[0,86],"journey":"out"}`,
		`{"destination":[0,0],"journey":"other"}`,
		`{"destination":[0,0],"journey":"home","stayMinutes":0}`,
		`{"destination":[0,0],"journey":"home","stayMinutes":1.5}`,
		`{"destination":[0,0],"journey":"home","stayMinutes":10081}`,
		`{"destination":[0,0],"journey":"home","max":20}`,
		`{"destination":[0,0],"journey":"home","parkingType":"other"}`,
		`{"destination":[0,0],"journey":"home"}{}`,
		strings.Repeat(" ", 513),
	} {
		req := httptest.NewRequest(http.MethodPost, "/private/search", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		app.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%q: expected 400, got %d", body, rec.Code)
		}
	}
}

func TestPostGISSearch(t *testing.T) {
	if os.Getenv("CURBOS_API_INTEGRATION") != "1" || os.Getenv("CURBOS_TEST_DB_CONTAINER") == "" {
		t.Skip("run with the disposable database integration gate")
	}
	cfg, err := pgxpool.ParseConfig(os.Getenv("CURBOS_DATABASE_URL"))
	if err != nil || cfg.ConnConfig.Host != "127.0.0.1" {
		t.Fatal("expected a disposable loopback database")
	}
	ctx := t.Context()
	corpus := sample()
	options := Defaults()
	options.Target, options.Cap = 3, 2
	sha := strings.Repeat("a", 64)
	engine, err := Open(ctx, cfg, corpus, sha, options)
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close()
	t.Run("OSM beta isolates projection and allowlisted routes", func(t *testing.T) {
		overlay := osmOverlay{Version: 1, SourceSHA256: sha, SourceAsOf: "2026-01-01T00:00:00Z",
			Records: []OSMRecord{{Ref: "node/1", Street: "Synthetic garage", Point: &Point{0, 0.001},
				Tags: map[string]string{"access": "public"}}}}
		data, err := json.Marshal(overlay)
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(t.TempDir(), "overlay.json")
		if err := os.WriteFile(path, data, 0o600); err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256(data)
		digest := hex.EncodeToString(sum[:])
		if _, err := LoadOSMBeta(path, digest, strings.Repeat("b", 64)); err == nil {
			t.Fatal("overlay from the wrong map crop admitted to beta")
		}
		beta, err := LoadOSMBeta(path, digest, sha)
		if err != nil {
			t.Fatal(err)
		}
		betaEngine, err := Open(ctx, cfg, beta, digest, options)
		if err != nil {
			t.Fatal(err)
		}
		defer betaEngine.Close()
		handler := betaEngine.OSMBetaHandler(nil)
		for _, tc := range []struct {
			method string
			path   string
			status int
		}{
			{"GET", "/beta/ready", 200}, {"GET", "/beta/corpus", 200}, {"POST", "/beta/search", 200},
			{"GET", "/private/corpus", 404}, {"POST", "/private/search", 404}, {"POST", "/beta/meters", 404},
			{"POST", "/beta/meter-route", 404}, {"GET", "/beta/search", 405},
		} {
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{"destination":[0,0],"journey":"home"}`))
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != tc.status {
				t.Errorf("%s %s got %d want %d", tc.method, tc.path, w.Code, tc.status)
			}
			if tc.path == "/beta/corpus" && (strings.Contains(w.Body.String(), "Synthetic area") || !strings.Contains(w.Body.String(), "OSM_BETA")) {
				t.Fatal("beta returned a foreign provenance kind")
			}
			if tc.method == "POST" && tc.path == "/beta/search" {
				var result Result
				if json.Unmarshal(w.Body.Bytes(), &result) != nil || len(result.Candidates) != 1 ||
					result.Candidates[0].Kind != facility || result.Candidates[0].LegalEligibility != "UNKNOWN" ||
					result.Candidates[0].PredictedArrivalAvailability != "UNKNOWN" {
					t.Fatal("beta did not return an evidence-only OSM facility")
				}
			}
		}
		w := httptest.NewRecorder()
		engine.OSMBetaHandler(nil).ServeHTTP(w, httptest.NewRequest("GET", "/beta/corpus", nil))
		if w.Code != http.StatusNotFound {
			t.Fatal("private corpus was eligible for the beta handler")
		}
	})

	t.Run("regional map identity and parking type apply before shortlist", func(t *testing.T) {
		fixture := sample()
		fixture.osm = &osmOverlay{digest: sha, Records: []OSMRecord{
			{Ref: "node/1", Street: "Synthetic garage", Point: &Point{0, .002}, Tags: map[string]string{"access": "public"}},
		}}
		regional := options
		regional.MapBounds = &[4]float64{-.1, -.1, .1, .1}
		regional.Cap = 1
		e, err := Open(ctx, cfg, fixture, sha, regional)
		if err != nil {
			t.Fatal(err)
		}
		defer e.Close()
		response := httptest.NewRecorder()
		e.Handler(nil).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/private/corpus", nil))
		var mapped Summary
		if err := json.NewDecoder(response.Body).Decode(&mapped); err != nil || mapped.MapBounds == nil ||
			*mapped.MapBounds != *regional.MapBounds || mapped.Bounds == nil || *mapped.Bounds == *mapped.MapBounds {
			t.Fatalf("regional map must leave source bounds independent: %+v, %v", mapped, err)
		}
		in := Request{Destination: &Point{0, 0}, Journey: "home", ParkingType: "garage"}
		got, err := e.Search(ctx, in)
		if err != nil || got.Nearby.Facilities != 1 || got.Nearby.CurbSegments != 0 ||
			len(got.Candidates) != 1 || got.Candidates[0].Kind != facility || got.Steps[len(got.Steps)-1].RadiusMeters < 200 {
			t.Fatalf("garage search failed to expand past nearby curbs: %+v, %v", got, err)
		}
		in.ParkingType = "street"
		got, err = e.Search(ctx, in)
		if err != nil || got.Nearby.Facilities != 0 || len(got.Candidates) != 1 || got.Candidates[0].Kind != curbSegment {
			t.Fatalf("street search returned wrong candidates: %+v, %v", got, err)
		}
	})
	t.Run("historical district hints retain source uncertainty and skip invalid topology", func(t *testing.T) {
		fixture := sample()
		for _, zone := range fixture.Zones {
			if zone.Geometry == nil {
				continue
			}
			for i := range zone.Geometry.Coordinates {
				zone.Geometry.Coordinates[i][0] -= 118.25
				zone.Geometry.Coordinates[i][1] += 34.05
			}
		}
		part := json.RawMessage(`{"type":"MultiPolygon","coordinates":[[[[-118.254,34.05],[-118.254,34.051],[-118.246,34.051],[-118.246,34.05],[-118.254,34.05]]]]}`)
		invalid := json.RawMessage(`{"type":"MultiPolygon","coordinates":[[[[-118.254,34.05],[-118.246,34.051],[-118.254,34.051],[-118.246,34.05],[-118.254,34.05]]]]}`)
		file := filepath.Join(t.TempDir(), "fixture-districts.json")
		body, err := json.Marshal(permitDistrictOverlay{Version: 1, SourceSHA256: sha, SourceAsOf: "2015-08-13T13:17:55Z",
			Records: []permitDistrictRecord{{"38", part}, {"38", part}, {"84", invalid}}})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, body, 0o600); err != nil {
			t.Fatal(err)
		}
		pin := sha256.Sum256(body)
		if fixture.AttachPermitDistricts(file, hex.EncodeToString(pin[:])) == nil {
			t.Fatal("source overlay entered a synthetic launcher")
		}
		fixture.Kind = "REAL_SOURCE" // Exercise the private loader with synthetic geometry only.
		if fixture.AttachPermitDistricts(file, sha) == nil {
			t.Fatal("mismatched overlay pin was accepted")
		}
		if err := fixture.AttachPermitDistricts(file, hex.EncodeToString(pin[:])); err != nil {
			t.Fatal(err)
		}
		projection, err := Open(ctx, cfg, fixture, sha, Defaults())
		if err != nil {
			t.Fatal(err)
		}
		defer projection.Close()
		got, err := projection.Search(ctx, Request{Destination: &Point{-118.25, 34.05}, Journey: "home"})
		if err != nil || len(got.Candidates) != 3 || got.SnapshotSHA256 == sha || projection.summary.PermitDistrictFeatures != 2 ||
			projection.summary.PermitDistrictExcluded != 1 || projection.summary.PermitDistrictSourceAsOf != fixture.ppd.SourceAsOf {
			t.Fatalf("unexpected district projection: %+v %v", got, err)
		}
		var districts struct{ Features []json.RawMessage }
		if json.Unmarshal(projection.summary.PermitDistrictMap, &districts) != nil || len(districts.Features) != 2 ||
			!strings.Contains(string(districts.Features[0]), "PPD 38") {
			t.Fatalf("district map did not preserve validated geometry and identity: %s", projection.summary.PermitDistrictMap)
		}
		for _, candidate := range got.Candidates {
			want := "PPD 38"
			if candidate.ID == c {
				want = ""
			}
			if candidate.PermitDistrict != want || candidate.LegalEligibility != "UNKNOWN" {
				t.Fatalf("unexpected permit evidence: %+v", candidate)
			}
		}
	})
	t.Run("mapped curb discovery extends the home radius and preserves source identities", func(t *testing.T) {
		withOSM := sample()
		withOSM.osm = &osmOverlay{digest: strings.Repeat("f", 64), Records: []OSMRecord{
			{Ref: "way/101", Street: "Synthetic side", Side: "RIGHT",
				Geometry: &Line{"LineString", []Point{{0.002, 0}, {0.003, 0}}}},
			{Ref: "way/102", Street: "Synthetic facility", Point: &Point{0.001, 0}},
		}}
		osmOptions := Defaults()
		osmOptions.Target, osmOptions.Cap = 2, 3
		projection, err := Open(ctx, cfg, withOSM, sha, osmOptions)
		if err != nil {
			t.Fatal(err)
		}
		defer projection.Close()
		resp := httptest.NewRecorder()
		projection.Handler(nil).ServeHTTP(resp, httptest.NewRequest(http.MethodGet, "/private/corpus", nil))
		var overview Summary
		if resp.Code != http.StatusOK || json.Unmarshal(resp.Body.Bytes(), &overview) != nil ||
			len(overview.MapCurbs) != 1 || len(overview.MapFacilities) != 1 ||
			overview.MapCurbs[0].ID != "osm:way/101:RIGHT" || overview.MapCurbs[0].OSM.Geometry.Coordinates[0] != (Point{0.002, 0}) ||
			overview.MapFacilities[0].Kind != facility || overview.MapFacilities[0].OSM.Point == nil {
			t.Fatalf("unexpected private map features: %s", resp.Body.String())
		}
		got, err := projection.Search(ctx, Request{Destination: &Point{0, 0}, Journey: "home"})
		if err != nil || len(got.Steps) != 3 || got.Steps[2].RadiusMeters != 400 ||
			got.Nearby.OSMCurbs != 1 || got.Nearby.Facilities != 1 || got.SnapshotSHA256 == sha ||
			len(got.Candidates) != 3 || got.Candidates[0].Kind != osmCurb || got.Candidates[1].Kind != facility ||
			got.Candidates[0].ID != "osm:way/101:RIGHT" || got.Candidates[0].LegalEligibility != "UNKNOWN" ||
			got.Candidates[1].Occupancy != "UNKNOWN" || got.Candidates[1].OSM.Point[0] != 0.001 {
			t.Fatalf("unexpected mapped candidates: %+v %v", got, err)
		}
	})
	for _, tc := range []struct {
		mode  string
		steps []Step
	}{
		{"home", []Step{{100, 2}, {200, 3}}},
		{"out", []Step{{200, 3}}},
	} {
		got, err := engine.Search(ctx, Request{Destination: &Point{0, 0}, Journey: tc.mode})
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(got.Steps, tc.steps) || got.StopReason != "CANDIDATE_TARGET" ||
			!got.Truncated || len(got.Candidates) != 2 || got.SnapshotSHA256 != sha ||
			got.Candidates[0].ID != a || got.Candidates[1].ID != b ||
			got.Candidates[0].DistanceMeters < 55 || got.Candidates[0].DistanceMeters > 56 ||
			got.Candidates[0].DistanceMeters != got.Candidates[1].DistanceMeters {
			t.Fatalf("unexpected geography, tie, cap or stops: %+v", got)
		}
	}

	t.Run("sparse and empty at maximum, incomplete group, snapshot isolation", func(t *testing.T) {
		options.Target, options.Cap = 20, 50
		newData := sample()
		newData.Zones = newData.Zones[1:2]
		replacement, err := Open(ctx, cfg, newData, strings.Repeat("c", 64), options)
		if err != nil {
			t.Fatal(err)
		}
		defer replacement.Close()
		response := make(chan Result, 1)
		errs := make(chan error, 1)
		go func() {
			got, err := engine.Search(ctx, Request{Destination: &Point{0, 0}, Journey: "home"})
			response <- got
			errs <- err
		}()
		exact, err := replacement.Search(ctx, Request{Destination: &Point{0, 0}, Journey: "home"})
		if err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(exact.Steps, []Step{{100, 0}, {200, 1}, {400, 1}, {600, 1}}) ||
			exact.StopReason != "RADIUS_LIMIT" || len(exact.Candidates) != 1 ||
			exact.Candidates[0].ID != c || exact.Candidates[0].Group != "INCOMPLETE_DISCOVERY" ||
			exact.Candidates[0].LegalEligibility != "UNKNOWN" {
			t.Fatalf("unexpected sparse result: %+v", exact)
		}
		if prior := <-response; prior.SnapshotSHA256 != sha || len(prior.Candidates) != 2 {
			t.Fatalf("temporary snapshots mixed: %+v", prior)
		}
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
		empty, err := replacement.Search(ctx, Request{Destination: &Point{1, 1}, Journey: "out"})
		if err != nil || len(empty.Candidates) != 0 || !reflect.DeepEqual(empty.Steps, []Step{{200, 0}, {400, 0}, {800, 0}, {1000, 0}}) {
			t.Fatalf("unexpected empty result: %+v %v", empty, err)
		}
	})

	t.Run("spatial predicate has a GiST index plan", func(t *testing.T) {
		conn, err := engine.pool.Acquire(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Release()
		tx, err := conn.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer rollback(tx)
		if _, err := tx.Exec(ctx, "SET LOCAL enable_seqscan = off"); err != nil {
			t.Fatal(err)
		}
		for _, kind := range []string{"", "street", "garage"} {
			var plan json.RawMessage
			if err := tx.QueryRow(ctx, "EXPLAIN (FORMAT JSON) "+radiusSQL, 0, 0, 100, 20, kind).Scan(&plan); err != nil ||
				!strings.Contains(string(plan), "private_search_zones_line_idx") {
				t.Fatalf("missing GiST plan for %q: %s, %v", kind, plan, err)
			}
		}
	})

	t.Run("cancel blocks proof and partial results", func(t *testing.T) {
		canceled, cancel := context.WithCancel(ctx)
		cancel()
		result, err := engine.Search(canceled, Request{Destination: &Point{0, 0}, Journey: "out"})
		if err == nil || len(result.Candidates) != 0 || result.SnapshotSHA256 != "" {
			t.Fatalf("unexpected canceled search: %+v %v", result, err)
		}
	})
}
