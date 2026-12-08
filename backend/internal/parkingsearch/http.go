package parkingsearch

import (
	"context"
	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"

	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

// OSMBetaHandler has its own public allowlist and accepts only an isolated OSM projection.
func (e *Engine) OSMBetaHandler(router routing.Router) http.Handler {
	mux := http.NewServeMux()
	if e.summary.Kind != "OSM_BETA" || e.meterFreshSeconds != 0 || len(e.zones) != 0 {
		return mux
	}
	mux.HandleFunc("GET /beta/ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if err := e.pool.Ping(ctx); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	})
	private := e.Handler(router)
	for _, endpoint := range []struct{ method, name string }{
		{"GET", "corpus"}, {"POST", "search"}, {"POST", "route"}, {"POST", "walk-back"},
	} {
		mux.HandleFunc(endpoint.method+" /beta/"+endpoint.name, func(w http.ResponseWriter, r *http.Request) {
			q := r.Clone(r.Context())
			q.URL.Path = "/private/" + endpoint.name
			private.ServeHTTP(w, q)
		})
	}
	return mux
}

func (e *Engine) Handler(router routing.Router) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /private/corpus", func(w http.ResponseWriter, _ *http.Request) {
		summary := e.summary
		summary.MeterFeed = e.meterFreshSeconds > 0
		if summary.MeterFeed {
			bounds := occupancy.RegionalBrowseBounds()
			summary.MeterBrowseBounds = &bounds
		}
		if router != nil {
			summary.RoutingGraphID = router.GraphID()
		}
		now := time.Now()
		summary.MapCurbs = slices.Clone(summary.MapCurbs)
		for i := range summary.MapCurbs {
			feature := &summary.MapCurbs[i]
			feature.Sweeping = feature.OSM.sweeping(now, time.Time{})
		}
		writeJSON(w, http.StatusOK, summary)
	})
	mux.HandleFunc("POST /private/search", func(w http.ResponseWriter, r *http.Request) {
		var input Request
		if r.Header.Get("Content-Type") != "application/json" ||
			decodeJSON(http.MaxBytesReader(w, r.Body, 512), &input) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
			return
		}
		started := time.Now()
		out, err := e.Search(r.Context(), input)
		switch {
		case errors.Is(err, ErrRequest):
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
		case err != nil:
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "SEARCH_UNAVAILABLE"})
		default:
			timing := elapsed("search", started)
			input.DepartureAt = &out.DepartureAt
			began := time.Now()
			enrich(r.Context(), router, input, &out)
			timing += ", " + elapsed("routing", began)
			beginRanking := time.Now()
			rankCandidates(rankPolicy(input, e.options), &out)
			w.Header().Set("Server-Timing", timing+", "+elapsed("ranking", beginRanking))
			writeJSON(w, http.StatusOK, out)
		}
	})
	mux.HandleFunc("POST /private/route", func(w http.ResponseWriter, r *http.Request) {
		var input routeRequest
		if r.Header.Get("Content-Type") != "application/json" ||
			decodeJSON(http.MaxBytesReader(w, r.Body, 768), &input) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
			return
		}
		if router == nil || input.RoutingGraphID != router.GraphID() || input.SnapshotSHA256 != e.summary.SnapshotSHA256 {
			writeJSON(w, http.StatusConflict, map[string]string{"code": "ROUTING_SNAPSHOT_MISMATCH"})
			return
		}
		out, err := e.Search(r.Context(), input.Request)
		if err != nil {
			if errors.Is(err, ErrRequest) {
				writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
			} else {
				writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "SEARCH_UNAVAILABLE"})
			}
			return
		}
		for _, candidate := range out.Candidates {
			if candidate.Kind != meterSpace && candidate.ID == input.CandidateID {
				input.DepartureAt = &out.DepartureAt
				writeJSON(w, http.StatusOK, routeDetails{candidate.ID, out.SnapshotSHA256, router.GraphID(), out.DepartureAt,
					selectedPaths(r.Context(), router, input.Request, candidate)})
				return
			}
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"code": "CANDIDATE_UNAVAILABLE"})
	})
	if e.meterFreshSeconds > 0 {
		mux.HandleFunc("POST /private/meters", e.meterView)
		mux.HandleFunc("POST /private/meter-route", func(w http.ResponseWriter, r *http.Request) {
			e.meterRoutes(router, w, r)
		})
	}
	if router != nil {
		mux.HandleFunc("POST /private/walk-back", func(w http.ResponseWriter, r *http.Request) {
			var points struct {
				From *Point `json:"from"`
				To   *Point `json:"to"`
			}
			if r.Header.Get("Content-Type") != "application/json" ||
				decodeJSON(http.MaxBytesReader(w, r.Body, 256), &points) != nil || points.From == nil || points.To == nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_WALK_POINTS"})
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
			defer cancel()
			writeJSON(w, http.StatusOK, router.Path(ctx, routing.Walk, routing.Point(*points.From), routing.Point(*points.To)))
		})
	}
	return mux
}

func elapsed(name string, start time.Time) string {
	return fmt.Sprintf("%s;dur=%.3f", name, float64(time.Since(start))/float64(time.Millisecond))
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
