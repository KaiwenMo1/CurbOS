package parkingsearch

import (
	"context"
	"math"
	"sync"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
)

type CandidateRouting struct {
	Anchor              routing.Point `json:"anchor"`
	CurbAccess          string        `json:"curbAccess"`
	Driving             routing.Leg   `json:"driving"`
	Walking             routing.Leg   `json:"walking"`
	EstimatedParkingAt  *time.Time    `json:"estimatedParkingAt,omitempty"`
	EstimatedParkingEnd *time.Time    `json:"estimatedParkingEnd,omitempty"`
}

type BatchTimings struct {
	DrivingMS []float64 `json:"drivingMs"`
	WalkingMS []float64 `json:"walkingMs"`
}

type routeRequest struct {
	Request
	CandidateID    string `json:"candidateId"`
	SnapshotSHA256 string `json:"snapshotSHA256"`
	RoutingGraphID string `json:"routingGraphId"`
}

type routeDetails struct {
	CandidateID    string           `json:"candidateId"`
	SnapshotSHA256 string           `json:"snapshotSHA256"`
	RoutingGraphID string           `json:"routingGraphId"`
	Routing        CandidateRouting `json:"routing"`
}

func anchor(candidate Candidate) routing.Point {
	points := make([]routing.Point, len(candidate.Geometry.Coordinates))
	for i, point := range candidate.Geometry.Coordinates {
		points[i] = routing.Point(point)
	}
	return routing.Midpoint(points)
}

func applyTiming(value *CandidateRouting, input Request) {
	sec := value.Driving.Seconds
	if input.DepartureAt == nil || value.Driving.Status != "STATIC_ESTIMATE" ||
		sec == nil || *sec < 0 || *sec > 86400 || math.IsNaN(*sec) {
		return
	}
	start := input.DepartureAt.UTC().Add(time.Duration(math.Round(*sec * float64(time.Second))))
	value.EstimatedParkingAt = &start
	if input.StayMinutes != nil {
		end := start.Add(time.Duration(*input.StayMinutes) * time.Minute)
		value.EstimatedParkingEnd = &end
	}
}

func enrich(ctx context.Context, router routing.Router, request Request, result *Result) {
	result.RoutingGraphID = router.GraphID()
	anchors := make([]routing.Point, len(result.Candidates))
	for i, candidate := range result.Candidates {
		anchors[i] = anchor(candidate)
	}
	var car routing.Table
	var wg sync.WaitGroup
	if request.Origin != nil {
		wg.Go(func() {
			car = router.Estimate(ctx, routing.Drive, routing.Point(*request.Origin), anchors)
		})
	}
	foot := router.Estimate(ctx, routing.Walk, routing.Point(*request.Destination), anchors)
	wg.Wait()
	result.BatchTimings = &BatchTimings{DrivingMS: car.BatchMS, WalkingMS: foot.BatchMS}
	for i := range result.Candidates {
		got := CandidateRouting{Anchor: anchors[i], CurbAccess: "UNVERIFIED",
			Driving: routing.Unknown("ORIGIN_REQUIRED"), Walking: routing.Unknown("ROUTING_UNAVAILABLE")}
		if request.Origin != nil {
			got.Driving = routing.Unknown("ROUTING_UNAVAILABLE")
			if len(car.Legs) == len(anchors) {
				got.Driving = car.Legs[i]
			}
		}
		if len(foot.Legs) == len(anchors) {
			got.Walking = foot.Legs[i]
		}
		applyTiming(&got, request)
		result.Candidates[i].Routing = &got
	}
}

func selectedPaths(ctx context.Context, router routing.Router, input Request, candidate Candidate) CandidateRouting {
	return pathsToAnchor(ctx, router, input, anchor(candidate))
}

func pathsToAnchor(ctx context.Context, router routing.Router, input Request, point routing.Point) CandidateRouting {
	got := CandidateRouting{Anchor: point, CurbAccess: "UNVERIFIED", Driving: routing.Unknown("ORIGIN_REQUIRED")}
	var wg sync.WaitGroup
	if input.Origin != nil {
		wg.Go(func() {
			got.Driving = router.Path(ctx, routing.Drive, routing.Point(*input.Origin), point)
		})
	}
	got.Walking = router.Path(ctx, routing.Walk, point, routing.Point(*input.Destination))
	wg.Wait()
	applyTiming(&got, input)
	return got
}
