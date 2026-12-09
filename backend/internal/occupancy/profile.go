package occupancy

import (
	"context"
	"errors"
	"io"
	"math"
	"net/http"
	"os"
	"time"
)

// Sample preserves the retrieval clock separately from the provider's event clocks.
type Sample struct {
	At           time.Time
	SHA256       string
	Rows         int
	RejectedRows int
	DuplicateIDs int
	observations map[string]Observation
}

// SpaceReport describes the provider row in this sample, or its absence.
type SpaceReport struct {
	ObservedAt time.Time `json:"observedAt"`
	State      string    `json:"state"`
}

func (s Sample) SpaceReport(id string) *SpaceReport {
	row, ok := s.observations[id]
	if !ok {
		return nil
	}
	return &SpaceReport{ObservedAt: row.Time, State: row.State}
}

func CaptureSample(ctx context.Context, client *http.Client, token string) (Sample, error) {
	sample, _, err := captureSample(ctx, client, token, "")
	return sample, err
}

// CaptureRetainedSample preserves the original publisher response before returning its projection.
func CaptureRetainedSample(ctx context.Context, client *http.Client, token, directory string) (Sample, time.Duration, error) {
	return captureSample(ctx, client, token, directory)
}

func captureSample(ctx context.Context, client *http.Client, token, directory string) (Sample, time.Duration, error) {
	raw, delay, err := fetch(ctx, client, token)
	if err != nil {
		return Sample{}, delay, err
	}
	sample, err := measureSample(raw, time.Now().UTC())
	if err != nil {
		return Sample{}, 0, err
	}
	if directory != "" {
		if err := retainPoll(directory, raw); err != nil {
			return Sample{}, 0, err
		}
	}
	return sample, 0, nil
}

func ReplaySample(path string, at time.Time) (Sample, error) {
	file, err := os.Open(path)
	if err != nil {
		return Sample{}, err
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxBody+1))
	if err != nil {
		return Sample{}, err
	}
	return measureSample(raw, at.UTC())
}

func measureSample(raw []byte, at time.Time) (Sample, error) {
	parsed, received, err := parsePoll(raw, at)
	if err != nil {
		return Sample{}, err
	}
	out := Sample{At: at, SHA256: checksum(raw), Rows: received, RejectedRows: received - len(parsed),
		observations: make(map[string]Observation, len(parsed))}
	counts := make(map[string]int, len(parsed))
	for _, row := range parsed {
		counts[row.ID]++
		out.observations[row.ID] = row
	}
	for id, count := range counts {
		if count > 1 {
			delete(out.observations, id)
			out.DuplicateIDs++
		}
	}
	return out, nil
}

type StateCounts struct {
	Vacant   int `json:"vacant"`
	Occupied int `json:"occupied"`
	Unknown  int `json:"unknown"`
}

func (s *StateCounts) add(state string) {
	switch state {
	case "VACANT":
		s.Vacant++
	case "OCCUPIED":
		s.Occupied++
	default:
		s.Unknown++
	}
}

type Activity struct {
	Compared         int     `json:"comparableSpaces"`
	Advanced         int     `json:"advanced"`
	UnchangedTime    int     `json:"unchangedEventTime"`
	Regressed        int     `json:"regressed"`
	SameTimeConflict int     `json:"sameTimeStateChanges"`
	KnownTransitions int     `json:"knownStateTransitions"`
	KnownCompared    int     `json:"knownStatePairs"`
	ElapsedSeconds   float64 `json:"elapsedSeconds"`
}

type Coverage struct {
	Inventory    int            `json:"usableInventory"`
	Reported     int            `json:"reportedSpaces"`
	LastReported StateCounts    `json:"lastReported"`
	Fresh        StateCounts    `json:"freshUnderFiveMinutes"`
	Age          map[string]int `json:"ageBins"`
	Activity     *Activity      `json:"changeSincePrevious,omitempty"`
}

type Profile struct {
	Source           string              `json:"source"`
	At               time.Time           `json:"retrievedAt"`
	LosAngeles       string              `json:"retrievedAtLosAngeles"`
	NewestEvent      *time.Time          `json:"newestEventTime,omitempty"`
	ResponseSHA256   string              `json:"responseSHA256"`
	InventorySHA256  string              `json:"inventorySHA256"`
	InventoryRows    int                 `json:"inventoryRows"`
	Rows             int                 `json:"responseRows"`
	RejectedRows     int                 `json:"invalidRows"`
	DuplicateIDs     int                 `json:"excludedDuplicateEventIDs"`
	Joined           int                 `json:"exactUsableInventoryJoins"`
	WithoutJoin      int                 `json:"withoutExactUsableInventoryJoin"`
	Feed             Coverage            `json:"entireFeed"`
	Neighborhoods    map[string]Coverage `json:"neighborhoods"`
	CandidateCircles map[string]Coverage `json:"candidateCircles"`
	JoinedVacant     map[string][5]int   `json:"joinedVacantUnder5_10_15_30_60Minutes"`
}

var bins = [...]struct {
	end   time.Duration
	label string
}{
	{time.Minute, "under1m"}, {5 * time.Minute, "1to5m"}, {15 * time.Minute, "5to15m"},
	{30 * time.Minute, "15to30m"}, {time.Hour, "30to60m"}, {24 * time.Hour, "1to24h"},
}

func newCoverage(previous *Sample, current Sample) Coverage {
	c := Coverage{Age: map[string]int{"24hOrOlder": 0}}
	for _, bin := range bins {
		c.Age[bin.label] = 0
	}
	if previous != nil {
		c.Activity = &Activity{ElapsedSeconds: current.At.Sub(previous.At).Seconds()}
	}
	return c
}

func recordCoverage(c *Coverage, id string, current Sample, previous *Sample) {
	row, ok := current.observations[id]
	if !ok {
		return
	}
	c.Reported++
	c.LastReported.add(row.State)
	age := current.At.Sub(row.Time)
	if age < 5*time.Minute {
		c.Fresh.add(row.State)
	}
	label := "24hOrOlder"
	for _, bin := range bins {
		if age < bin.end {
			label = bin.label
			break
		}
	}
	c.Age[label]++
	if previous == nil {
		return
	}
	old, ok := previous.observations[id]
	if !ok {
		return
	}
	a := c.Activity
	a.Compared++
	known := old.State != "UNKNOWN" && row.State != "UNKNOWN"
	if known {
		a.KnownCompared++
	}
	switch {
	case row.Time.After(old.Time):
		a.Advanced++
		if known && row.State != old.State {
			a.KnownTransitions++
		}
	case row.Time.Before(old.Time):
		a.Regressed++
	default:
		a.UnchangedTime++
		if row.State != old.State {
			a.SameTimeConflict++
		}
	}
}

// Candidate circles approximate geographic search using spherical distance.
// They cover LADOT inventory points only and are independent of route caps.
func profileDistance(a, b Point) float64 {
	const radians = math.Pi / 180
	lat := math.Sin((a[1] - b[1]) * radians / 2)
	lng := math.Sin((a[0] - b[0]) * radians / 2)
	fraction := lat*lat + math.Cos(a[1]*radians)*math.Cos(b[1]*radians)*lng*lng
	return 2 * 6_371_009 * math.Asin(math.Sqrt(min(1, fraction)))
}

func ProfileSample(inventory Inventory, current Sample, previous *Sample) (Profile, error) {
	if previous != nil && !current.At.After(previous.At) {
		return Profile{}, errors.New("samples must be in increasing retrieval-time order")
	}
	zone, err := time.LoadLocation("America/Los_Angeles")
	if err != nil {
		return Profile{}, err
	}
	out := Profile{Source: LiveURI, At: current.At, LosAngeles: current.At.In(zone).Format(time.RFC3339),
		ResponseSHA256: current.SHA256, InventorySHA256: inventory.Digest, InventoryRows: inventory.Rows,
		Rows: current.Rows, RejectedRows: current.RejectedRows, DuplicateIDs: current.DuplicateIDs,
		Feed: newCoverage(previous, current), Neighborhoods: map[string]Coverage{}, CandidateCircles: map[string]Coverage{},
		JoinedVacant: map[string][5]int{"citywide": {}, "centralLA": {}, "westwood": {}, "downtown": {}, "hollywood": {}}}
	out.Feed.Inventory = len(inventory.Spaces)
	for id, row := range current.observations {
		if out.NewestEvent == nil || row.Time.After(*out.NewestEvent) {
			stamp := row.Time
			out.NewestEvent = &stamp
		}
		recordCoverage(&out.Feed, id, current, previous)
	}
	for _, meter := range inventory.Spaces {
		if row, ok := current.observations[meter.ID]; ok {
			out.Joined++
			if row.State == "VACANT" {
				out.recordVacancy("citywide", current.At.Sub(row.Time))
				if withinBounds(meter.Point, RegionalBrowseBounds()) {
					out.recordVacancy("centralLA", current.At.Sub(row.Time))
				}
			}
		}
	}
	out.WithoutJoin = out.Feed.Reported - out.Joined
	for _, region := range []struct {
		name   string
		bounds Bounds
		center Point
	}{
		{"westwood", Bounds{-118.457, 34.044, -118.428, 34.080}, Point{-118.447978, 34.0619965}},
		{"downtown", Bounds{-118.2875, 34.025, -118.2125, 34.078}, Point{-118.2497228, 34.0476682}},
		{"hollywood", Bounds{-118.360, 34.087, -118.305, 34.110}, Point{-118.326293, 34.0978984}},
	} {
		neighborhood := newCoverage(previous, current)
		circles := [4]Coverage{}
		for i := range circles {
			circles[i] = newCoverage(previous, current)
		}
		for _, meter := range inventory.Spaces {
			if withinBounds(meter.Point, region.bounds) {
				neighborhood.Inventory++
				recordCoverage(&neighborhood, meter.ID, current, previous)
				if row := current.observations[meter.ID]; row.State == "VACANT" {
					out.recordVacancy(region.name, current.At.Sub(row.Time))
				}
			}
			distance := profileDistance(meter.Point, region.center)
			for i, radius := range [...]float64{100, 200, 400, 600} {
				if distance <= radius {
					circles[i].Inventory++
					recordCoverage(&circles[i], meter.ID, current, previous)
				}
			}
		}
		out.Neighborhoods[region.name] = neighborhood
		for i, label := range [...]string{"100m", "200m", "400m", "600m"} {
			out.CandidateCircles[region.name+"_"+label] = circles[i]
		}
	}
	return out, nil
}

func withinBounds(point Point, bounds Bounds) bool {
	return point[0] >= bounds[0] && point[0] <= bounds[2] &&
		point[1] >= bounds[1] && point[1] <= bounds[3]
}

func (p Profile) recordVacancy(region string, age time.Duration) {
	if age < 0 {
		return
	}
	counts := p.JoinedVacant[region]
	for i, minutes := range [...]time.Duration{5, 10, 15, 30, 60} {
		if age < minutes*time.Minute {
			counts[i]++
		}
	}
	p.JoinedVacant[region] = counts
}
