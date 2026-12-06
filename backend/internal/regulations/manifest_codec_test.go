package regulations

import (
	"bytes"
	"encoding/json"
	"testing"
)

func TestReviewManifestV1Pins(t *testing.T) {
	_, manifest := reviewedFixture()
	fixture := CivilSnapshot{Absolute: SyntheticSnapshot{Target: manifest.Target}}
	setZone(&fixture, fixtureTZif(0, 3600))
	attachCalendar(&fixture, SyntheticCalendar{
		Pin: CalendarPin{ID: "synthetic/calendar", Version: "v1"},
		Days: []CalendarDay{
			{Date: CivilDate{Year: 2026, Month: 1, Day: 2}, Membership: Holiday},
			{Date: CivilDate{Year: 2026, Month: 1, Day: 1}, Membership: OrdinaryDay},
		},
	})
	manifest.Rules[0].Absolute = nil
	schedule := CivilSchedule{Weekdays: 127, Clock: LocalWindow{AllDay: true}, CalendarRequired: true}
	manifest.Rules[0].Civil = &schedule
	manifest.Timezone, manifest.TimezoneBinding = fixture.Timezone, fixture.TimezoneBinding
	manifest.Calendar, manifest.CalendarBinding = fixture.Calendar, fixture.CalendarBinding
	encode := func(m ReviewManifest) []byte {
		t.Helper()
		body, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		return body
	}
	body := encode(manifest)
	decoded, err := DecodeReviewManifestV1(body)
	if err != nil || !bytes.Equal(body, encode(decoded)) {
		t.Fatalf("typed reconstruction lost a pin or ordered data: %v", err)
	}
	timezone := *manifest.Timezone
	timezone.Pin.SHA256[0] ^= 1
	manifest.Timezone = &timezone
	if _, err := DecodeReviewManifestV1(encode(manifest)); err == nil {
		t.Fatal("inconsistent timezone pin was accepted")
	}
	manifest.Timezone = fixture.Timezone
	calendar := *manifest.CalendarBinding
	calendar.SHA256[0] ^= 1
	manifest.CalendarBinding = &calendar
	if _, err := DecodeReviewManifestV1(encode(manifest)); err == nil {
		t.Fatal("inconsistent calendar pin was accepted")
	}
}
