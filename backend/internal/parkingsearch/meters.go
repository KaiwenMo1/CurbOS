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

func (e *Engine) meterExplorer(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Content-Type") != "application/json" ||
		decodeJSON(http.MaxBytesReader(w, r.Body, 128), &struct{}{}) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_VIEW"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	out, err := (occupancy.Store{Pool: e.pool}).Explore(ctx, e.meterFreshSeconds)
	if err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "METER_VIEW_UNAVAILABLE"})
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (e *Engine) meterView(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Bounds          []float64 `json:"bounds"`
		InventorySHA256 string    `json:"inventorySHA256"`
		SpaceIDs        []string  `json:"spaceIds"`
		Destination     *Point    `json:"destination"`
		Radius          int       `json:"radiusMeters"`
		Display         string    `json:"display"`
	}
	if r.Header.Get("Content-Type") != "application/json" ||
		decodeJSON(http.MaxBytesReader(w, r.Body, 4096), &input) != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_VIEW"})
		return
	}
	ctx, done := context.WithTimeout(r.Context(), 3*time.Second)
	defer done()
	store := occupancy.Store{Pool: e.pool}
	var result occupancy.View
	var err error
	switch {
	case len(input.Bounds) == 4 && input.InventorySHA256 == "" && len(input.SpaceIDs) == 0 &&
		input.Destination == nil && input.Radius == 0 && occupancy.Bounds(input.Bounds).Valid() &&
		(input.Display == "" || input.Display == "fresh" || input.Display == "recent"):
		if input.Display == "" {
			result, err = store.View(ctx, occupancy.Bounds(input.Bounds), e.meterFreshSeconds, "", "")
		} else {
			result, err = store.Browse(ctx, occupancy.Bounds(input.Bounds), e.meterFreshSeconds, input.Display == "recent")
		}
	case len(input.Bounds) == 0 && input.Display == "" && shaPattern.MatchString(input.InventorySHA256) && len(input.SpaceIDs) <= e.options.Cap &&
		input.Destination != nil && input.Destination.valid() && input.Radius >= 1 && input.Radius <= max(e.options.Home.Maximum, e.options.Out.Maximum):
		for _, id := range input.SpaceIDs {
			if len(id) == 0 || len(id) > 32 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_VIEW"})
				return
			}
		}
		result, err = store.Observe(ctx, e.meterFreshSeconds, input.InventorySHA256, input.SpaceIDs, occupancy.Point(*input.Destination), input.Radius)
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_METER_VIEW"})
		return
	}
	if errors.Is(err, pgx.ErrNoRows) && input.InventorySHA256 != "" {
		writeJSON(w, http.StatusConflict, map[string]string{"code": "METER_INVENTORY_CHANGED"})
		return
	}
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
		if input.DepartureAt == nil {
			now := time.Now().UTC()
			input.DepartureAt = &now
		}
		routes := pathsToAnchor(ctx, router, input.Request, routing.Point(out.Meters[0].Point))
		writeJSON(w, http.StatusOK, struct {
			SpaceID         string           `json:"spaceId"`
			InventorySHA256 string           `json:"inventorySHA256"`
			RoutingGraphID  string           `json:"routingGraphId"`
			DepartureAt     time.Time        `json:"departureAt"`
			Routing         CandidateRouting `json:"routing"`
		}{input.SpaceID, out.InventorySHA256, router.GraphID(), input.DepartureAt.UTC(), routes})
	}
}
