package parkingsearch

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
	"github.com/jackc/pgx/v5"
)

func (e *Engine) EnableMeters(freshSeconds int) error {
	if freshSeconds < 60 || freshSeconds > 900 {
		return errors.New("meter freshness must be between 60 and 900 seconds")
	}
	e.meterFreshSeconds = freshSeconds
	return nil
}

func (e *Engine) meterView(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Bounds []float64 `json:"bounds"`
	}
	if r.Header.Get("Content-Type") != "application/json" ||
		decodeJSON(http.MaxBytesReader(w, r.Body, 256), &input) != nil || len(input.Bounds) != 4 ||
		!occupancy.Bounds(input.Bounds).Valid() {
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_VIEW"})
		return
	}
	ctx, done := context.WithTimeout(r.Context(), 3*time.Second)
	defer done()
	result, err := (occupancy.Store{Pool: e.pool}).View(ctx, occupancy.Bounds(input.Bounds), e.meterFreshSeconds, "", "")
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "METER_VIEW_UNAVAILABLE"})
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (e *Engine) meterRoutes(router routing.Router, w http.ResponseWriter, r *http.Request) {
	var input struct {
		SpaceID         string `json:"spaceId"`
		InventorySHA256 string `json:"inventorySHA256"`
		RoutingGraphID  string `json:"routingGraphId"`
		Request
	}
	if r.Header.Get("Content-Type") != "application/json" ||
		decodeJSON(http.MaxBytesReader(w, r.Body, 768), &input) != nil ||
		input.SpaceID == "" || len(input.SpaceID) > 32 || !shaPattern.MatchString(input.InventorySHA256) ||
		input.Destination == nil || !input.Destination.valid() || (input.Origin != nil && !input.Origin.valid()) ||
		(input.DepartureAt != nil && (input.DepartureAt.IsZero() || input.DepartureAt.Year() < 1 || input.DepartureAt.Year() >= 9999)) ||
		(input.StayMinutes != nil && (*input.StayMinutes < 1 || *input.StayMinutes > 10080)) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_ROUTE"})
		return
	}
	if router == nil || input.RoutingGraphID != router.GraphID() {
		writeJSON(w, http.StatusConflict, map[string]string{"code": "ROUTING_SNAPSHOT_MISMATCH"})
		return
	}
	ctx, done := context.WithTimeout(r.Context(), 4*time.Second)
	defer done()
	out, err := (occupancy.Store{Pool: e.pool}).View(ctx, occupancy.Bounds{}, e.meterFreshSeconds,
		input.SpaceID, input.InventorySHA256)
	switch {
	case errors.Is(err, pgx.ErrNoRows), err == nil && len(out.Meters) == 0:
		writeJSON(w, http.StatusNotFound, map[string]string{"code": "METER_UNAVAILABLE"})
	case err != nil:
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "METER_VIEW_UNAVAILABLE"})
	default:
		routes := pathsToAnchor(ctx, router, input.Request, routing.Point(out.Meters[0].Point))
		writeJSON(w, http.StatusOK, struct {
			SpaceID         string           `json:"spaceId"`
			InventorySHA256 string           `json:"inventorySHA256"`
			RoutingGraphID  string           `json:"routingGraphId"`
			Routing         CandidateRouting `json:"routing"`
		}{input.SpaceID, out.InventorySHA256, router.GraphID(), routes})
	}
}
