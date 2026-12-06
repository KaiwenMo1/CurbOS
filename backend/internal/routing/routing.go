// Package routing estimates travel on a pinned local graph.
package routing

import (
	"context"
	"math"
)

type Mode string

const (
	Drive Mode = "car"
	Walk  Mode = "foot"
)

type Point [2]float64 // Longitude, latitude.

type Snap struct {
	Point  Point   `json:"point"`
	Meters float64 `json:"meters"`
}

type Leg struct {
	Status   string   `json:"status"`
	Reason   string   `json:"reason,omitempty"`
	From     *Snap    `json:"from,omitempty"`
	To       *Snap    `json:"to,omitempty"`
	Seconds  *float64 `json:"seconds,omitempty"`
	Meters   *float64 `json:"meters,omitempty"`
	Geometry []Point  `json:"geometry,omitempty"`
}

func Unknown(reason string) Leg { return Leg{Status: "UNKNOWN", Reason: reason} }

type Table struct {
	Legs    []Leg
	BatchMS []float64
}

// Router's batch slots correspond exactly to the supplied anchors. For Drive
// the endpoint is the origin. For Walk it is the final destination.
type Router interface {
	GraphID() string
	Estimate(ctx context.Context, mode Mode, endpoint Point, anchors []Point) Table
	Path(ctx context.Context, mode Mode, from, to Point) Leg
}

func valid(p Point) bool { return math.Abs(p[0]) <= 180 && math.Abs(p[1]) <= 90 }

func distance(a, b Point) float64 {
	const toRad = math.Pi / 180
	dx, dy := (b[0]-a[0])*toRad/2, (b[1]-a[1])*toRad/2
	h := math.Sin(dy)*math.Sin(dy) + math.Cos(a[1]*toRad)*math.Cos(b[1]*toRad)*math.Sin(dx)*math.Sin(dx)
	return 2 * 6_371_008.8 * math.Asin(math.Sqrt(min(1, max(0, h))))
}

// Midpoint interpolates along the existing line using cumulative segment
// lengths. This is a routing anchor only. It leaves the source line intact.
func Midpoint(line []Point) Point {
	var total float64
	for i := 1; i < len(line); i++ {
		total += distance(line[i-1], line[i])
	}
	left := total / 2
	for i := 1; i < len(line); i++ {
		a, b := line[i-1], line[i]
		length := distance(a, b)
		if length > 0 && left <= length {
			fraction := left / length
			return Point{a[0] + (b[0]-a[0])*fraction, a[1] + (b[1]-a[1])*fraction}
		}
		left -= length
	}
	return line[len(line)-1]
}
