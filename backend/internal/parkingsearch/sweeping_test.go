package parkingsearch

import (
	"testing"
	"time"
)

func TestOSMSweepingUsesSideAndPlannedStay(t *testing.T) {
	curb := OSMRecord{Side: "LEFT", Geometry: &Line{}, Tags: map[string]string{
		"parking:both:restriction:reason":      "street_cleaning",
		"parking:both:restriction:conditional": "no_parking @ (Mo-Fr 04:00-06:00)",
		"parking:left:restriction:conditional": "no_parking @ (We 08:00-10:00)",
	}}
	// Los Angeles uses PST on this date. Parking starts before sweeping and ends during it.
	arrival := time.Date(2026, 12, 9, 15, 30, 0, 0, time.UTC)
	proof := curb.sweeping(arrival, arrival.Add(time.Hour))
	if proof == nil || proof.NextStart == nil || !proof.NextStart.Equal(arrival.Add(30*time.Minute)) || !proof.OverlapsStay {
		t.Fatalf("unexpected planned stay annotation: %+v", proof)
	}
	if proof := curb.sweeping(arrival, arrival.Add(30*time.Minute)); proof == nil || proof.OverlapsStay {
		t.Fatalf("exclusive stay endpoint overlapped: %+v", proof)
	}
	if proof := curb.sweeping(arrival, time.Time{}); proof == nil || proof.OverlapsStay {
		t.Fatalf("invented overlap without a planned duration: %+v", proof)
	}
	curb.Tags["parking:left:restriction:reason"] = "loading"
	if got := curb.sweeping(arrival, arrival.Add(time.Hour)); got != nil {
		t.Fatalf("ignored a side-specific reason: %+v", got)
	}
}

func TestOSMSweepingLeavesComplexAndUnknownArrivalAsEvidence(t *testing.T) {
	curb := OSMRecord{Side: "RIGHT", Geometry: &Line{}, Tags: map[string]string{
		"parking:condition:right:reason:conditional": "street_cleaning @ (Mo-Fr 04:00-06:00)",
		"parking:condition:right:conditional":        "no_parking @ (Mo-Fr 04:00-06:00; PH off)",
	}}
	arrival := time.Date(2026, 7, 6, 12, 0, 0, 0, time.UTC)
	if got := curb.sweeping(arrival, arrival.Add(time.Hour)); got == nil || got.Condition == "" || got.NextStart != nil || got.OverlapsStay {
		t.Fatalf("interpreted unsupported condition: %+v", got)
	}
	curb.Tags["parking:condition:right:conditional"] = "no_parking @ (Mo-Fr 04:00-06:00)"
	if got := curb.sweeping(time.Time{}, time.Time{}); got == nil || got.NextStart != nil || got.OverlapsStay {
		t.Fatalf("invented a check time with unknown arrival: %+v", got)
	}
	if got := curb.sweeping(arrival, arrival.Add(time.Hour)); got == nil || !got.OverlapsStay {
		t.Fatalf("recognized rule missed a summer-time overlap: %+v", got)
	}
}
