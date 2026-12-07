package routing

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	snapLimit  = 35 // meters from the originally requested coordinate
	matchLimit = 1  // meters between snapped points from the same pinned graph
	batchLimit = 16
	budget     = 1800 * time.Millisecond
)

type OSRM struct {
	graphID string
	origins map[Mode]string
	client  *http.Client
}

func NewOSRM(car, foot, graph string) (*OSRM, error) {
	if !regexp.MustCompile(`^[a-f0-9]{64}$`).MatchString(graph) || car == foot {
		return nil, errors.New("routing requires separate profile origins and a pinned graph digest")
	}
	for _, origin := range []string{car, foot} {
		u, err := url.Parse(origin)
		if err != nil || u.Scheme != "http" || u.User != nil || u.Hostname() != "127.0.0.1" ||
			u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery {
			return nil, errors.New("routing requires an HTTP IPv4 loopback origin")
		}
		port, err := strconv.Atoi(u.Port())
		if err != nil || port < 1 || port > 65535 || u.Host != net.JoinHostPort("127.0.0.1", u.Port()) {
			return nil, errors.New("routing requires an explicit loopback port")
		}
	}
	transport := &http.Transport{
		DialContext:     (&net.Dialer{Timeout: 500 * time.Millisecond}).DialContext,
		MaxConnsPerHost: 12, MaxIdleConnsPerHost: 8, IdleConnTimeout: 20 * time.Second,
	}
	return &OSRM{graphID: graph, origins: map[Mode]string{Drive: car, Walk: foot},
		client: &http.Client{Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		}}}, nil
}

func (o *OSRM) GraphID() string { return o.graphID }

type location []*float64

func (v location) point() (Point, bool) {
	if len(v) != 2 || v[0] == nil || v[1] == nil {
		return Point{}, false
	}
	p := Point{*v[0], *v[1]}
	return p, valid(p)
}

type waypoint struct {
	Location location `json:"location"`
	Distance *float64 `json:"distance"`
	Hint     string   `json:"hint"`
}

type snapped struct {
	input Point
	snap  Snap
	hint  string
}

type response struct {
	Code         string       `json:"code"`
	Version      string       `json:"data_version"`
	Waypoints    []waypoint   `json:"waypoints"`
	Sources      []waypoint   `json:"sources"`
	Destinations []waypoint   `json:"destinations"`
	Durations    [][]*float64 `json:"durations"`
	Distances    [][]*float64 `json:"distances"`
	Routes       []struct {
		Duration *float64 `json:"duration"`
		Distance *float64 `json:"distance"`
		Geometry struct {
			Type        string     `json:"type"`
			Coordinates []location `json:"coordinates"`
		} `json:"geometry"`
	} `json:"routes"`
}

func coordinate(p Point) string {
	return strconv.FormatFloat(p[0], 'f', 7, 64) + "," + strconv.FormatFloat(p[1], 'f', 7, 64)
}

func (o *OSRM) get(ctx context.Context, mode Mode, service string, path []string, q url.Values) (response, string) {
	var result response
	if o.origins[mode] == "" {
		return result, "ROUTING_UNAVAILABLE"
	}
	// Only validated fixed origins and typed coordinates enter the URL.
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		o.origins[mode]+"/"+service+"/v1/"+string(mode)+"/"+strings.Join(path, ";")+"?"+q.Encode(), nil)
	if err != nil {
		return result, "ROUTING_UNAVAILABLE"
	}
	res, err := o.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return result, "ROUTING_DEADLINE"
		}
		return result, "ROUTING_UNAVAILABLE"
	}
	defer res.Body.Close()
	if res.StatusCode != 200 && res.StatusCode != 400 {
		return result, "ROUTING_UNAVAILABLE"
	}
	const maxBody = 2 << 20
	payload, err := io.ReadAll(io.LimitReader(res.Body, maxBody+1))
	if err != nil || len(payload) > maxBody || json.Unmarshal(payload, &result) != nil {
		if ctx.Err() != nil {
			return result, "ROUTING_DEADLINE"
		}
		return result, "ROUTING_INVALID_RESPONSE"
	}
	switch result.Code {
	case "NoSegment":
		return result, "NO_SNAP_WITHIN_LIMIT"
	case "NoRoute", "NoTable":
		return result, "UNREACHABLE"
	case "Ok":
		if res.StatusCode == 200 && result.Version == o.graphID+"-"+string(mode) {
			return result, ""
		}
	}
	return result, "ROUTING_INVALID_RESPONSE"
}

func (o *OSRM) nearest(ctx context.Context, mode Mode, point Point) (*snapped, string) {
	if !valid(point) {
		return nil, "INVALID_COORDINATE"
	}
	result, reason := o.get(ctx, mode, "nearest", []string{coordinate(point)}, url.Values{
		"number": {"1"}, "radiuses": {strconv.Itoa(snapLimit)},
	})
	if reason != "" {
		return nil, reason
	}
	if len(result.Waypoints) != 1 {
		return nil, "ROUTING_INVALID_RESPONSE"
	}
	w := result.Waypoints[0]
	p, ok := w.Location.point()
	if !ok || w.Distance == nil || !metric(w.Distance, 1000) || w.Hint == "" || len(w.Hint) > 512 ||
		math.Abs(distance(point, p)-*w.Distance) > matchLimit {
		return nil, "ROUTING_INVALID_RESPONSE"
	}
	if *w.Distance > snapLimit || distance(point, p) > snapLimit+0.25 {
		return nil, "NO_SNAP_WITHIN_LIMIT"
	}
	return &snapped{point, Snap{p, *w.Distance}, w.Hint}, ""
}

func parameters(points []*snapped) ([]string, url.Values) {
	coords, hints, radii := make([]string, len(points)), make([]string, len(points)), make([]string, len(points))
	for i, p := range points {
		coords[i], hints[i], radii[i] = coordinate(p.input), p.hint, strconv.Itoa(snapLimit)
	}
	return coords, url.Values{"hints": {strings.Join(hints, ";")}, "radiuses": {strings.Join(radii, ";")}}
}

func matches(actual waypoint, expected *snapped) bool {
	p, ok := actual.Location.point()
	return ok && distance(p, expected.snap.Point) <= matchLimit &&
		metric(actual.Distance, snapLimit) && distance(expected.input, p) <= snapLimit+0.25
}

func metric(p *float64, maximum float64) bool {
	return p != nil && *p >= 0 && *p <= maximum
}

func attach(from, to *snapped, reason string) Leg {
	leg := Unknown(reason)
	if from != nil {
		leg.From = &from.snap
	}
	if to != nil {
		leg.To = &to.snap
	}
	return leg
}

func (o *OSRM) Estimate(ctx context.Context, mode Mode, endpoint Point, anchors []Point) Table {
	result := Table{Legs: make([]Leg, len(anchors)), BatchMS: []float64{}}
	if len(anchors) == 0 {
		return result
	}
	ctx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()
	base, baseReason := o.nearest(ctx, mode, endpoint)
	if base == nil || len(anchors) > 100 {
		if baseReason == "" {
			baseReason = "ROUTING_BATCH_LIMIT"
		}
		for i := range anchors {
			result.Legs[i] = Unknown(baseReason)
		}
		return result
	}

	points := make([]*snapped, len(anchors))
	var wg sync.WaitGroup
	// Stride each worker through a disjoint slice of indexes.
	workers := min(8, len(anchors))
	for worker := range workers {
		wg.Go(func() {
			for i := worker; i < len(anchors); i += workers {
				p, reason := o.nearest(ctx, mode, anchors[i])
				points[i] = p
				if mode == Walk {
					result.Legs[i] = attach(p, base, reason)
				} else {
					result.Legs[i] = attach(base, p, reason)
				}
			}
		})
	}
	wg.Wait()

	slots := make([]int, 0, batchLimit)
	for i := range points {
		if points[i] == nil {
			continue
		}
		slots = append(slots, i)
		if len(slots) == batchLimit {
			o.batch(ctx, mode, base, points, slots, &result)
			slots = slots[:0]
		}
	}
	if len(slots) > 0 {
		o.batch(ctx, mode, base, points, slots, &result)
	}
	return result
}

func (o *OSRM) batch(ctx context.Context, mode Mode, base *snapped, points []*snapped, slots []int, result *Table) {
	requested := []*snapped{base}
	indices := make([]string, 0, len(slots))
	for i, slot := range slots {
		requested = append(requested, points[slot])
		indices = append(indices, strconv.Itoa(i+1))
	}
	coords, q := parameters(requested)
	q.Set("annotations", "duration,distance")
	q.Set("sources", "0")
	q.Set("destinations", strings.Join(indices, ";"))
	rows, cols := 1, len(slots)
	if mode == Walk {
		q.Set("sources", q.Get("destinations"))
		q.Set("destinations", "0")
		rows, cols = cols, rows
	}
	start := time.Now()
	raw, reason := o.get(ctx, mode, "table", coords, q)
	result.BatchMS = append(result.BatchMS, float64(time.Since(start))/float64(time.Millisecond))
	if reason == "" && (len(raw.Sources) != rows || len(raw.Destinations) != cols ||
		!dimensions(raw.Durations, rows, cols) || !dimensions(raw.Distances, rows, cols)) {
		reason = "ROUTING_INVALID_RESPONSE"
	}
	if reason == "" && ((mode == Drive && !matches(raw.Sources[0], base)) ||
		(mode == Walk && !matches(raw.Destinations[0], base))) {
		reason = "ROUTING_INVALID_RESPONSE"
	}
	for i, slot := range slots {
		leg := &result.Legs[slot]
		leg.Reason = reason
		if reason != "" {
			continue
		}
		var row, col int
		var candidate waypoint
		if mode == Walk {
			row, candidate = i, raw.Sources[i]
		} else {
			col, candidate = i, raw.Destinations[i]
		}
		dur, dist := raw.Durations[row][col], raw.Distances[row][col]
		switch {
		case !matches(candidate, points[slot]):
			leg.Reason = "ROUTING_INVALID_RESPONSE"
		case dur == nil && dist == nil:
			leg.Reason = "UNREACHABLE"
		case !metric(dur, 86400) || !metric(dist, 200_000):
			leg.Reason = "ROUTING_INVALID_RESPONSE"
		default:
			leg.Status, leg.Seconds, leg.Meters = "STATIC_ESTIMATE", dur, dist
		}
	}
}

func dimensions(a [][]*float64, rows, cols int) bool {
	if len(a) != rows {
		return false
	}
	for _, row := range a {
		if len(row) != cols {
			return false
		}
	}
	return true
}

func (o *OSRM) Path(ctx context.Context, mode Mode, from, to Point) Leg {
	ctx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()
	a, reason := o.nearest(ctx, mode, from)
	if a == nil {
		return Unknown(reason)
	}
	b, reason := o.nearest(ctx, mode, to)
	if b == nil {
		return attach(a, nil, reason)
	}
	coords, q := parameters([]*snapped{a, b})
	q.Set("overview", "full")
	q.Set("geometries", "geojson")
	q.Set("steps", "false")
	raw, reason := o.get(ctx, mode, "route", coords, q)
	if reason != "" {
		return attach(a, b, reason)
	}
	if len(raw.Waypoints) != 2 || !matches(raw.Waypoints[0], a) || !matches(raw.Waypoints[1], b) || len(raw.Routes) != 1 {
		return attach(a, b, "ROUTING_INVALID_RESPONSE")
	}
	r := raw.Routes[0]
	if !metric(r.Duration, 86400) || !metric(r.Distance, 200_000) || r.Geometry.Type != "LineString" ||
		len(r.Geometry.Coordinates) < 2 || len(r.Geometry.Coordinates) > 8192 {
		return attach(a, b, "ROUTING_INVALID_RESPONSE")
	}
	geometry := make([]Point, 0, len(r.Geometry.Coordinates))
	for _, position := range r.Geometry.Coordinates {
		p, ok := position.point()
		if !ok {
			return attach(a, b, "ROUTING_INVALID_RESPONSE")
		}
		geometry = append(geometry, p)
	}
	if distance(geometry[0], a.snap.Point) > matchLimit || distance(geometry[len(geometry)-1], b.snap.Point) > matchLimit {
		return attach(a, b, "ROUTING_INVALID_RESPONSE")
	}
	return Leg{Status: "STATIC_ESTIMATE", From: &a.snap, To: &b.snap, Seconds: r.Duration, Meters: r.Distance, Geometry: geometry}
}
