package occupancy

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptrace"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestPollResponseAndBackoff(t *testing.T) {
	client := &http.Client{Transport: transportFunc(func(req *http.Request) (*http.Response, error) {
		if req.URL.Host != "data.lacity.org" || req.URL.Path != "/resource/e7h6-4a3e.json" ||
			req.URL.Query().Get("$limit") != "5000" || req.Header.Get("X-App-Token") != "test-token" {
			t.Fatal("unexpected request contract")
		}
		return &http.Response{StatusCode: 429, Header: http.Header{"Retry-After": {"1200"}},
			Body: io.NopCloser(strings.NewReader(""))}, nil
	})}
	if _, delay, err := fetch(context.Background(), client, "test-token"); delay != 20*time.Minute || err == nil {
		t.Fatalf("rate limit delay %s, error %v", delay, err)
	}
	if retry := Backoff(time.Minute, 10, 20*time.Minute); retry != 20*time.Minute {
		t.Fatalf("retry %s", retry)
	}
	if retry := Backoff(time.Minute, 10, 0); retry != 15*time.Minute {
		t.Fatalf("retry %s", retry)
	}
	if retry := Backoff(time.Minute, 0, 0); retry != time.Minute {
		t.Fatalf("retry %s", retry)
	}
}

func TestFetchSanitizesTransportFailures(t *testing.T) {
	const private = "unprintable-test-marker"
	for _, tc := range []struct {
		name string
		err  error
		want string
		tls  bool
	}{
		{"dns", &net.DNSError{Err: private, Name: private}, "LADOT DNS resolution failed", false},
		{"dns timeout", &net.DNSError{Err: private, IsTimeout: true}, "LADOT DNS resolution timed out", false},
		{"tcp", &net.OpError{Op: "dial", Err: errors.New(private)}, "LADOT TCP connection failed", false},
		{"tcp timeout", &net.OpError{Op: "dial", Err: context.DeadlineExceeded}, "LADOT TCP connection timed out", false},
		{"tls", errors.New(private), "LADOT TLS handshake or certificate verification failed", true},
		{"tls timeout", context.DeadlineExceeded, "LADOT TLS handshake timed out", true},
		{"http timeout", context.DeadlineExceeded, "LADOT HTTP request timed out", false},
		{"opaque", errors.New(private), "LADOT network request failed", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: transportFunc(func(req *http.Request) (*http.Response, error) {
				if tc.tls {
					httptrace.ContextClientTrace(req.Context()).TLSHandshakeStart()
				}
				return nil, tc.err
			})}
			_, _, got := fetch(t.Context(), client, private)
			if got == nil || got.Error() != tc.want {
				t.Fatalf("got %v, want %q", got, tc.want)
			}
		})
	}
}

func TestUTCStatusAndRetainedPoll(t *testing.T) {
	body := []byte(`[
		{"spaceid":"V","eventtime":"2026-12-07T04:45:31.123","occupancystate":"VACANT"},
		{"spaceid":"X","eventtime":"2026-12-07T04:45:31.000","occupancystate":"Unrecognized"},
		{"spaceid":"F","eventtime":"2026-12-07T04:46:01.000","occupancystate":"VACANT"},
		{"spaceid":"Z","eventtime":"bad","occupancystate":"VACANT"}
	]`)
	now := time.Date(2026, 12, 7, 4, 46, 0, 0, time.UTC)
	got, all, err := parsePoll(body, now)
	if err != nil || all != 4 || len(got) != 2 ||
		got[0].Time.Format(time.RFC3339Nano) != "2026-12-07T04:45:31.123Z" ||
		got[1].State != "UNKNOWN" {
		t.Fatalf("decoded %+v, %d, %v", got, all, err)
	}
	if _, _, err := parsePoll([]byte("null"), now); err == nil {
		t.Fatal("null is not a snapshot")
	}
	if _, _, err := parsePoll([]byte(`[{"spaceid":"bad clock","eventtime":"invalid"}]`), now); !errors.Is(err, errInvalidPoll) {
		t.Fatal("snapshot with only invalid rows was accepted")
	}
	dir := t.TempDir()
	for range 2 {
		if err := retainPoll(dir, body); err != nil {
			t.Fatal(err)
		}
	}
	if items, err := os.ReadDir(dir); err != nil || len(items) != 1 {
		t.Fatalf("retained %v %v", items, err)
	}
}

func TestPrivateMeterIntegration(t *testing.T) {
	if os.Getenv("CURBOS_TEST_METER_STORE") != "1" {
		t.Skip("requires make meter-test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	writer := testPool(t, ctx, "curbos_meter_writer", "CURBOS_METER_WRITER_PASSWORD")
	reader := testPool(t, ctx, "curbos_search", "CURBOS_SEARCH_PASSWORD")
	s, read := Store{Pool: writer}, Store{Pool: reader}
	at := time.Now().UTC().Truncate(time.Second)
	inventory := Inventory{
		Digest:   strings.Repeat("a", 64),
		Manifest: Manifest{Version: 1, Kind: "SYNTHETIC", RetrievedAt: at, SourceAsOf: at},
		Spaces: []Space{
			{ID: "v", Point: Point{-118.25, 34.04}},
			{ID: "o", Point: Point{-118.251, 34.04}},
			{ID: "s", Point: Point{-118.252, 34.04}},
			{ID: "n", Point: Point{-118.253, 34.04}},
			{ID: "u", Point: Point{-118.254, 34.04}},
			{ID: "far", Point: Point{-118.40, 34.06}},
		},
	}
	if err := s.ActivateInventory(ctx, inventory); err != nil {
		t.Fatal(err)
	}
	ev := func(id string, observed time.Time, state string) string {
		return fmt.Sprintf(`{"spaceid":%q,"eventtime":%q,"occupancystate":%q}`, id, observed.Format("2006-01-02T15:04:05.000"), state)
	}
	poll := func(records ...string) {
		t.Helper()
		if err := s.ApplyPoll(ctx, inventory, []byte("["+strings.Join(records, ",")+"]"), at); err != nil {
			t.Fatal(err)
		}
	}
	body := []string{ev("v", at.Add(-2*time.Minute), "VACANT"), ev("o", at, "OCCUPIED"), ev("s", at.Add(-5*time.Minute), "VACANT"), ev("u", at, "UNKNOWN"),
		ev("orphan", at, "VACANT"), ev("far", at.Add(time.Minute), "VACANT")}
	poll(body...)
	poll(body...) // same raw digest and observations
	poll(ev("v", at.Add(-3*time.Minute), "OCCUPIED"))
	var total, receipts int
	if err := writer.QueryRow(ctx, `SELECT (SELECT count(*) FROM meter_feed.observation), (SELECT count(*) FROM meter_feed.poll)`).Scan(&total, &receipts); err != nil || total != 5 || receipts != 2 {
		t.Fatalf("history %d receipts %d error %v", total, receipts, err)
	}
	viewport := Bounds{-118.26, 34.03, -118.24, 34.05}
	expect := func(fresh int, want map[string]string) {
		t.Helper()
		out, err := read.View(ctx, viewport, fresh, "", "")
		if err != nil || len(out.Meters) != len(want) || out.EvidenceKind != "SYNTHETIC" {
			t.Fatalf("viewport %+v %v", out, err)
		}
		for _, row := range out.Meters {
			if row.Status != want[row.ID] {
				t.Errorf("%s: %s want %s", row.ID, row.Status, want[row.ID])
			}
			if row.Reported != "" && (row.ObservedAt == nil || row.IngestedAt == nil || row.ExpiresAt == nil) {
				t.Errorf("missing clocks: %+v", row)
			}
		}
	}
	expect(300, map[string]string{"v": "VACANT", "o": "OCCUPIED", "s": "STALE", "n": "NO_COVERAGE", "u": "UNKNOWN"})
	t.Run("radius totals include fresh unknown and spaces outside the limit", func(t *testing.T) {
		out, err := read.Observe(ctx, 300, inventory.Digest, []string{"v"}, Point{-118.252, 34.04}, 500)
		if err != nil || out.Nearby == nil || len(out.Meters) != 1 {
			t.Fatalf("radius totals: %+v, %v", out, err)
		}
		got := out.Nearby
		if got.Total != 5 || got.Vacant != 1 || got.Occupied != 1 || got.FreshUnknown != 1 ||
			got.Stale != 1 || got.Missing != 1 || got.Reported != (StateCounts{Vacant: 2, Occupied: 1, Unknown: 1}) {
			t.Fatalf("radius totals: %+v", got)
		}
	})
	t.Run("regional viewport separates fresh and older reports", func(t *testing.T) {
		world := Bounds{-180, -85, 180, 85}
		fresh, err := read.Browse(ctx, world, 300, "fresh", 30*time.Minute)
		if err != nil || fresh.Nearby == nil || fresh.Nearby.Total != 6 ||
			len(fresh.Meters) != 1 || fresh.Meters[0].ID != "v" || fresh.Meters[0].Status != "VACANT" {
			t.Fatalf("fresh browse: %+v, %v", fresh, err)
		}
		recent, err := read.Browse(ctx, viewport, 300, "recent", 30*time.Minute)
		if err != nil || recent.Nearby == nil || recent.Nearby.Total != 5 ||
			len(recent.Meters) != 1 || recent.Meters[0].ID != "s" || recent.Meters[0].Status != "STALE" {
			t.Fatalf("older browse: %+v, %v", recent, err)
		}
		other, err := read.Browse(ctx, Bounds{0, 0, 1, 1}, 300, "fresh", 30*time.Minute)
		if err != nil || other.Nearby == nil || other.Nearby.Total != 0 || len(other.Meters) != 0 {
			t.Fatalf("outside region: %+v, %v", other, err)
		}
	})
	t.Run("provider checks distinguish identical replies from sensor freshness and outages", func(t *testing.T) {
		check := func(status string, checked, next, expectedSuccess time.Time) {
			t.Helper()
			if err := s.RecordProviderCheck(ctx, inventory.Digest, status, checked, next); err != nil {
				t.Fatal(err)
			}
			got, err := read.View(ctx, viewport, 60, "", "")
			expected := status
			if next.Before(at.Add(-30 * time.Second)) {
				expected = "CHECK_DELAYED"
			}
			if err != nil || got.Provider.Status != expected || got.Provider.LastSuccessAt == nil ||
				!got.Provider.LastSuccessAt.Equal(expectedSuccess) {
				t.Fatalf("provider check: %+v, %v", got.Provider, err)
			}
			for _, meter := range got.Meters {
				if meter.ID == "v" && (meter.Status != "STALE" || meter.Reported != "VACANT") {
					t.Fatalf("provider check changed observation: %+v", meter)
				}
			}
		}
		check(Reachable, at.Add(-100*time.Second), at.Add(-50*time.Second), at.Add(-100*time.Second))
		check(Reachable, at.Add(-30*time.Second), at.Add(30*time.Second), at.Add(-30*time.Second))
		check(ProviderUnavailable, at, at.Add(time.Minute), at.Add(-30*time.Second))
		if err := read.RecordProviderCheck(ctx, inventory.Digest, Reachable, at, at.Add(time.Minute)); err == nil {
			t.Fatal("search role can change the provider health signal")
		}
	})
	// Freshness is checked when reading, so a stalled feed cannot keep old colors.
	expect(60, map[string]string{"v": "STALE", "o": "OCCUPIED", "s": "STALE", "n": "NO_COVERAGE", "u": "UNKNOWN"})
	poll(ev("o", at, "VACANT"))
	expect(300, map[string]string{"v": "VACANT", "o": "UNKNOWN", "s": "STALE", "n": "NO_COVERAGE", "u": "UNKNOWN"})
	poll(ev("o", at.Add(-time.Second), "OCCUPIED"))
	var conflict bool
	if err := writer.QueryRow(ctx, `SELECT conflict FROM meter_feed.latest WHERE space_id='o'`).Scan(&conflict); err != nil || !conflict {
		t.Fatalf("sticky conflict %v %v", conflict, err)
	}
	if _, err := read.View(ctx, viewport, 300, "v", strings.Repeat("b", 64)); err == nil {
		t.Fatal("wrong inventory pin accepted")
	}
	if _, err := reader.Exec(ctx, `DELETE FROM meter_feed.latest`); err == nil {
		t.Fatal("browser reader can mutate")
	}
	next := inventory
	next.Digest = strings.Repeat("c", 64)
	if err := s.ActivateInventory(ctx, next); err != nil {
		t.Fatal(err)
	}
	expect(300, map[string]string{"v": "UNKNOWN", "o": "UNKNOWN", "s": "UNKNOWN", "n": "UNKNOWN", "u": "UNKNOWN"})
	if err := s.ApplyPoll(ctx, inventory, []byte("["+body[0]+"]"), at); err == nil {
		t.Fatal("old inventory accepted poll")
	}
	t.Run("known reports fill the region beyond the old viewport limit", func(t *testing.T) {
		point := Point{-118.25, 34.04}
		large := Inventory{Digest: strings.Repeat("e", 64), Manifest: inventory.Manifest}
		old := at.Add(-24 * time.Hour)
		reports := make([]string, 0, viewLimit+8)
		add := func(id string, point Point, observed time.Time, state string) {
			large.Spaces = append(large.Spaces, Space{ID: id, Point: point})
			if !observed.IsZero() {
				reports = append(reports, ev(id, observed, state))
			}
		}
		for i := range viewLimit + 1 {
			state := "VACANT"
			if i%2 != 0 {
				state = "OCCUPIED"
			}
			add(fmt.Sprintf("old-%03d", i), point, old, state)
		}
		add("fresh-vacant", point, at, "VACANT")
		add("fresh-occupied", point, at, "OCCUPIED")
		add("outside", Point{0, 0}, at, "VACANT")
		add("future", point, at.Add(time.Minute), "VACANT")
		add("missing", point, time.Time{}, "")
		add("unknown", point, at, "UNKNOWN")
		add("conflict", point, at, "VACANT")
		reports = append(reports, ev("conflict", at, "OCCUPIED"))
		if err := s.ActivateInventory(ctx, large); err != nil {
			t.Fatal(err)
		}
		if err := s.ApplyPoll(ctx, large, []byte("["+strings.Join(reports, ",")+"]"), at); err != nil {
			t.Fatal(err)
		}
		out, err := read.Browse(ctx, Bounds{-180, -85, 180, 85}, 300, "known", 30*time.Minute)
		if err != nil || len(out.Meters) != viewLimit+3 || out.Truncated || out.DisplayWindowSeconds != 0 || out.InventorySHA256 != large.Digest {
			t.Fatalf("known report snapshot has %d meters, truncated %v, error %v", len(out.Meters), out.Truncated, err)
		}
		if out.Nearby.Vacant != 1 || out.Nearby.Occupied != 1 || out.Nearby.Reported != (StateCounts{Vacant: 252, Occupied: 251, Unknown: 2}) {
			t.Fatalf("unexpected regional totals: %+v", out.Nearby)
		}
		seen := make(map[string]bool, len(out.Meters))
		for _, meter := range out.Meters {
			if seen[meter.ID] || meter.ObservedAt == nil || meter.ExpiresAt == nil {
				t.Fatalf("invalid known report: %+v", meter)
			}
			seen[meter.ID] = true
			switch meter.ID {
			case "fresh-vacant", "fresh-occupied":
				if meter.Reported != strings.ToUpper(strings.TrimPrefix(meter.ID, "fresh-")) || meter.Status != meter.Reported || !meter.ObservedAt.Equal(at) {
					t.Errorf("fresh report lost state or original clock: %+v", meter)
				}
			default:
				if !strings.HasPrefix(meter.ID, "old-") || meter.Status != "STALE" || !meter.ObservedAt.Equal(old) ||
					(meter.Reported != "VACANT" && meter.Reported != "OCCUPIED") {
					t.Errorf("older report has lost its source state or clock: %+v", meter)
				}
			}
		}
	})
}

func testPool(t *testing.T, ctx context.Context, user, credential string) *pgxpool.Pool {
	t.Helper()
	cfg, err := pgxpool.ParseConfig("host=127.0.0.1 sslmode=disable dbname=curbos_private_search user=" + user + " port=" + os.Getenv("CURBOS_SEARCH_PORT"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.Password = os.Getenv(credential)
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}
