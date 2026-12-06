package regulations

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
)

const MaxReviewManifestV1Bytes = 1 << 20

// DecodeReviewManifestV1 checks the typed fixture and its pins. Admission also
// requires the exact canonical Go encoding. A database read verifies the
// digest of that encoding because JSONB can reorder object keys.
func DecodeReviewManifestV1(body []byte) (ReviewManifest, error) {
	var manifest ReviewManifest
	invalid := errors.New("invalid reviewed rule manifest v1")
	if len(body) > MaxReviewManifestV1Bytes {
		return manifest, invalid
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&manifest); err != nil {
		return ReviewManifest{}, invalid
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return ReviewManifest{}, invalid
	}
	if _, ok := reviewBudget(manifest, true); !ok || !validateReviewManifest(manifest) ||
		!validPermitInventory(manifest.Permits) {
		return ReviewManifest{}, invalid
	}
	civilIDs := make(map[RuleID]bool)
	for _, rule := range manifest.Rules {
		if !validRulePermit(rule.Effect, rule.Permit) ||
			rule.Absolute != nil && !rule.Absolute.valid() ||
			rule.Civil != nil && !rule.Civil.valid() {
			return ReviewManifest{}, invalid
		}
		if rule.Civil != nil {
			civilIDs[rule.ID] = true
		}
	}
	if (manifest.Timezone == nil) != (manifest.TimezoneBinding == nil) ||
		(manifest.Calendar == nil) != (manifest.CalendarBinding == nil) {
		return ReviewManifest{}, invalid
	}
	if manifest.Timezone != nil {
		if _, reason := loadFixtureTimezone(manifest.Target.Jurisdiction, manifest.TimezoneBinding, manifest.Timezone); reason != "" {
			return ReviewManifest{}, invalid
		}
	}
	if manifest.Calendar != nil {
		if calendar, ok := indexCalendar(manifest.CalendarBinding, manifest.Calendar, civilIDs); !ok || !calendar.ready {
			return ReviewManifest{}, invalid
		}
	}
	return manifest, nil
}
