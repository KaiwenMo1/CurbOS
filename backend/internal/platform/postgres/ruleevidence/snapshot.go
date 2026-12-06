package ruleevidence

import (
	"encoding/hex"
	"encoding/json"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/regulations"
)

type storedReview struct {
	ID         string `json:"id"`
	Reviewer   string `json:"reviewer"`
	Authority  string `json:"authority"`
	ValidFrom  string `json:"valid_from"`
	ValidUntil string `json:"valid_until"`
}

type artifactBinding struct {
	Ref      regulations.EvidenceRef `json:"ref"`
	Locator  string                  `json:"locator"`
	Batch    string                  `json:"batch"`
	Role     string                  `json:"role"`
	Artifact string                  `json:"artifact"`
	Dataset  string                  `json:"dataset"`
	SHA256   string                  `json:"sha256"`
}

type snapshotBinding struct {
	Target          regulations.SyntheticTarget `json:"target"`
	ManifestVersion string                      `json:"manifest_version"`
	Digest          string                      `json:"manifest_sha256"`
	Review          storedReview                `json:"review"`
	Evidence        []artifactBinding           `json:"evidence"`
}

func (pin evaluationPin) validate(request EvaluationRequest) (regulations.ReviewManifest, regulations.ReviewRecord, bool) {
	var binding snapshotBinding
	if err := json.Unmarshal(pin.Binding, &binding); err != nil {
		return regulations.ReviewManifest{}, regulations.ReviewRecord{}, false
	}
	manifest, err := decodeManifestPin(pin.Manifest, binding.Digest, request.ManifestSHA256)
	review := binding.Review
	if err != nil || binding.Target != request.Input.Target || binding.Target != manifest.Target ||
		binding.ManifestVersion != manifest.Version || review.ID != request.ReviewID ||
		review.Reviewer == "" || review.Authority != manifest.ReviewAuthority ||
		!matchingEvidence(manifest, request.Batch, binding.Evidence) {
		return regulations.ReviewManifest{}, regulations.ReviewRecord{}, false
	}

	from, fromErr := time.Parse(exactUTC, review.ValidFrom)
	until, untilErr := time.Parse(exactUTC, review.ValidUntil)
	if fromErr != nil || untilErr != nil || !from.Before(until) ||
		request.Input.AssessAt.Before(from) || !request.Input.AssessAt.Before(until) ||
		pin.ObservedAt.Before(from) || !pin.ObservedAt.Before(until) {
		return regulations.ReviewManifest{}, regulations.ReviewRecord{}, false
	}
	return manifest, regulations.ReviewRecord{
		ID: regulations.EvidenceRef(review.ID), Reviewer: review.Reviewer, Authority: review.Authority,
		ManifestVersion: manifest.Version, ManifestSHA256: request.ManifestSHA256, Target: binding.Target,
		ValidAt: regulations.Stay{Start: from, End: until},
	}, true
}

func matchingEvidence(manifest regulations.ReviewManifest, batch string, links []artifactBinding) bool {
	expected := make(map[regulations.EvidenceRef]regulations.ReviewedEvidence)
	for _, rule := range manifest.Rules {
		expected[rule.Evidence.Ref] = rule.Evidence
	}
	for _, coverage := range manifest.Coverage {
		expected[coverage.Evidence.Ref] = coverage.Evidence
	}
	for _, exclusion := range manifest.Exclusions {
		expected[exclusion.Source.Ref] = exclusion.Source
		if exclusion.Disposition != nil {
			expected[exclusion.Disposition.Ref] = *exclusion.Disposition
		}
	}
	for _, exemption := range manifest.Exemptions {
		expected[exemption.Evidence.Ref] = exemption.Evidence
	}
	for _, edge := range manifest.Precedence {
		expected[edge.Evidence.Ref] = edge.Evidence
	}
	for _, link := range links {
		source, found := expected[link.Ref]
		if !found || link.Batch != batch || source.Batch != link.Batch ||
			source.Locator != link.Locator || source.Dataset != link.Dataset ||
			link.Role == "" || link.Artifact == "" || hex.EncodeToString(source.ArtifactSHA256[:]) != link.SHA256 {
			return false
		}
		delete(expected, link.Ref)
	}
	return len(expected) == 0
}
