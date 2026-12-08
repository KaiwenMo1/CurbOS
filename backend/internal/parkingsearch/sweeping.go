package parkingsearch

import (
	"regexp"
	"strings"
	"time"
)

type SweepingInfo struct {
	Source       string     `json:"source"`
	Condition    string     `json:"condition,omitempty"`
	NextStart    *time.Time `json:"nextStart,omitempty"`
	NextEnd      *time.Time `json:"nextEnd,omitempty"`
	OverlapsStay bool       `json:"overlapsStay,omitempty"`
}

var (
	laClock, _  = time.LoadLocation("America/Los_Angeles")
	weeklyHours = regexp.MustCompile(`^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))? ([0-2][0-9]:[0-5][0-9])-([0-2][0-9]:[0-5][0-9])$`)
)

var weekday = map[string]time.Weekday{
	"Mo": time.Monday, "Tu": time.Tuesday, "We": time.Wednesday, "Th": time.Thursday,
	"Fr": time.Friday, "Sa": time.Saturday, "Su": time.Sunday,
}

// Sweeping annotations display a source report. They do not evaluate legal eligibility.
func (r OSMRecord) sweeping(at, until time.Time) *SweepingInfo {
	if r.Side == "" || r.Geometry == nil {
		return nil
	}
	side := strings.ToLower(r.Side)
	field := func(prefix, suffix string) string {
		if value, found := r.Tags[prefix+side+suffix]; found {
			return value
		}
		return r.Tags[prefix+"both"+suffix]
	}
	var condition string
	switch {
	case field("parking:", ":restriction:reason") == "street_cleaning":
		condition = field("parking:", ":restriction:conditional")
	case strings.HasPrefix(field("parking:condition:", ":reason:conditional"), "street_cleaning @ ("):
		condition = field("parking:condition:", ":conditional")
		if condition != "no_parking"+strings.TrimPrefix(field("parking:condition:", ":reason:conditional"), "street_cleaning") {
			// Exception clauses and several different conditions need an independent review.
			return &SweepingInfo{Source: "OSM", Condition: condition}
		}
	default:
		return nil
	}
	info := &SweepingInfo{Source: "OSM", Condition: condition}
	when, matched := strings.CutPrefix(condition, "no_parking @ (")
	when, closed := strings.CutSuffix(when, ")")
	parts := weeklyHours.FindStringSubmatch(when)
	if !matched || !closed || parts == nil || laClock == nil || at.IsZero() {
		return info
	}
	from, startErr := time.Parse("15:04", parts[3])
	to, endErr := time.Parse("15:04", parts[4])
	// This subset covers the daytime windows in the retained OSM crop. Keep
	// overnight and potentially ambiguous DST wall-clock hours as raw evidence.
	if startErr != nil || endErr != nil || from.Hour() < 3 || !from.Before(to) {
		return info
	}
	first, last := weekday[parts[1]], weekday[parts[1]]
	if parts[2] != "" {
		last = weekday[parts[2]]
	}
	local := at.In(laClock)
	for day := 0; day <= 7; day++ {
		date := local.AddDate(0, 0, day)
		if (date.Weekday()-first+7)%7 > (last-first+7)%7 {
			continue
		}
		start := time.Date(date.Year(), date.Month(), date.Day(), from.Hour(), from.Minute(), 0, 0, laClock)
		end := time.Date(date.Year(), date.Month(), date.Day(), to.Hour(), to.Minute(), 0, 0, laClock)
		if start.Year() > 9999 {
			break
		}
		if info.NextStart == nil && !start.Before(at) {
			info.NextStart, info.NextEnd = &start, &end
		}
		if until.After(at) && start.Before(until) && end.After(at) {
			info.OverlapsStay = true
		}
	}
	return info
}
