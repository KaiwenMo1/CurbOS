package parkingsearch

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"os"
	"regexp"
	"time"
)

const corpusLimit = 32 << 20

var (
	uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	shaPattern  = regexp.MustCompile(`^[0-9a-f]{64}$`)
	errCorpus   = errors.New("invalid private search corpus")
)

type Point [2]float64

func (p Point) valid() bool {
	return math.Abs(p[0]) <= 180 && math.Abs(p[1]) <= 85
}

// UnmarshalJSON requires all coordinates. JSON arrays otherwise silently pad
// or truncate when unmarshaled directly into Go arrays.
func (p *Point) UnmarshalJSON(data []byte) error {
	var coordinates []*float64
	if err := json.Unmarshal(data, &coordinates); err != nil || len(coordinates) != 2 ||
		coordinates[0] == nil || coordinates[1] == nil {
		return errCorpus
	}
	pt := Point{*coordinates[0], *coordinates[1]}
	if !pt.valid() {
		return errCorpus
	}
	*p = pt
	return nil
}

type Line struct {
	Type        string  `json:"type"`
	Coordinates []Point `json:"coordinates"`
}

type Zone struct {
	ID                string   `json:"id"`
	Geometry          *Line    `json:"geometry"`
	Street            string   `json:"street"`
	Side              string   `json:"side"`
	RoadReference     *string  `json:"roadReference"`
	SourceIndex       int      `json:"sourceIndex"`
	PolicyIDs         []string `json:"policyIds"`
	PolicyStatus      string   `json:"policyStatus"`
	PolicyParseStatus string   `json:"policyParseStatus"`
	QA                string   `json:"qa"`
	OriginalQA        string   `json:"originalQA"`
	Reasons           []string `json:"reasons"`
	OriginalReasons   []string `json:"originalReasons"`
}

type Artifact struct {
	Role       string `json:"role"`
	ID         string `json:"id"`
	SHA256     string `json:"sha256"`
	SourceAsOf string `json:"sourceAsOf"`
	Reference  string `json:"reference"`
}

type Provenance struct {
	AreaID       string     `json:"areaId,omitempty"`
	DatasetWide  bool       `json:"datasetWide,omitempty"`
	Title        string     `json:"title"`
	Publisher    string     `json:"publisher"`
	Attribution  string     `json:"attribution"`
	Kind         string     `json:"kind"`
	BatchID      string     `json:"batchId"`
	ReportSHA256 string     `json:"reportSHA256"`
	Artifacts    []Artifact `json:"artifacts"`
}

type Corpus struct {
	Provenance
	Version int    `json:"version"`
	Zones   []Zone `json:"zones"`
	osm     *osmOverlay
	ppd     *permitDistrictOverlay
}

func LoadCorpus(path, expected string) (Corpus, error) {
	var corpus Corpus
	file, err := os.Open(path)
	if err != nil {
		return corpus, errCorpus
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0o077 != 0 ||
		info.Size() == 0 || info.Size() > corpusLimit {
		return corpus, errCorpus
	}
	body, err := io.ReadAll(io.LimitReader(file, corpusLimit+1))
	if err != nil || len(body) > corpusLimit {
		return corpus, errCorpus
	}
	actual := sha256.Sum256(body)
	if hex.EncodeToString(actual[:]) != expected {
		return corpus, errCorpus
	}
	if err := decodeJSON(bytes.NewReader(body), &corpus); err != nil {
		return corpus, errCorpus
	}
	return corpus, corpus.validate()
}

func decodeJSON(r io.Reader, target any) error {
	jsonReader := json.NewDecoder(r)
	jsonReader.DisallowUnknownFields()
	if err := jsonReader.Decode(target); err != nil {
		return err
	}
	if err := jsonReader.Decode(new(any)); err != io.EOF {
		return errors.New("unexpected trailing JSON")
	}
	return nil
}

func (c Corpus) validate() error {
	if c.Kind == "OSM_BETA" {
		if c.Version != 1 || c.osm == nil || c.ppd != nil || len(c.Zones) != 0 {
			return errCorpus
		}
		return nil
	}
	if c.Version != 1 || (c.Kind != "REAL_SOURCE" && c.Kind != "SYNTHETIC_FIXTURE") ||
		(c.DatasetWide && (c.AreaID != "" || c.Kind != "REAL_SOURCE")) ||
		(!c.DatasetWide && !uuidPattern.MatchString(c.AreaID)) || !uuidPattern.MatchString(c.BatchID) ||
		!shaPattern.MatchString(c.ReportSHA256) || !label(c.Title, 200) || !label(c.Publisher, 200) ||
		!label(c.Attribution, 800) || len(c.Artifacts) != 3 || len(c.Zones) > 25_000 {
		return errCorpus
	}
	roles := map[string]bool{}
	for _, a := range c.Artifacts {
		_, err := time.Parse(time.RFC3339, a.SourceAsOf)
		if (a.Role != "zones" && a.Role != "policies" && a.Role != "areas") || roles[a.Role] ||
			!uuidPattern.MatchString(a.ID) || !shaPattern.MatchString(a.SHA256) || !label(a.Reference, 512) || err != nil {
			return errCorpus
		}
		roles[a.Role] = true
	}
	ids := map[string]bool{}
	for _, zone := range c.Zones {
		if ids[zone.ID] || !zone.valid() {
			return errCorpus
		}
		ids[zone.ID] = true
	}
	return nil
}

func label(s string, limit int) bool {
	if len(s) == 0 || len(s) > limit {
		return false
	}
	for _, r := range s {
		if r < 32 || r == 127 {
			return false
		}
	}
	return true
}

func (z Zone) valid() bool {
	if !uuidPattern.MatchString(z.ID) || !label(z.Street, 200) ||
		(z.Side != "LEFT" && z.Side != "RIGHT" && z.Side != "UNKNOWN") ||
		z.SourceIndex < 0 || (z.RoadReference != nil && !label(*z.RoadReference, 200)) ||
		len(z.PolicyIDs) > 64 || len(z.Reasons) > 32 || len(z.OriginalReasons) > 32 ||
		(z.PolicyStatus != "COMPLETE" && z.PolicyStatus != "INCOMPLETE" && z.PolicyStatus != "UNASSESSED") ||
		(z.PolicyParseStatus != "PASSED" && z.PolicyParseStatus != "FAILED" && z.PolicyParseStatus != "UNASSESSED") {
		return false
	}
	for _, id := range z.PolicyIDs {
		if !uuidPattern.MatchString(id) {
			return false
		}
	}
	for _, reasons := range [][]string{z.Reasons, z.OriginalReasons} {
		for _, reason := range reasons {
			if !label(reason, 100) {
				return false
			}
		}
	}
	if z.QA == "EXCLUDED" {
		return z.Geometry == nil && z.OriginalQA == "EXCLUDED" && len(z.Reasons) > 0
	}
	if (z.QA != "ACCEPTED" && z.QA != "REVIEW_REQUIRED") || z.OriginalQA != "REVIEW_REQUIRED" ||
		(z.QA == "REVIEW_REQUIRED" && len(z.Reasons) == 0) ||
		(z.QA == "ACCEPTED" && (z.Side == "UNKNOWN" || z.PolicyStatus != "COMPLETE" || z.PolicyParseStatus != "PASSED")) ||
		z.Geometry == nil || z.Geometry.Type != "LineString" ||
		len(z.Geometry.Coordinates) < 2 || len(z.Geometry.Coordinates) > 512 {
		return false
	}
	distinct := false
	for _, p := range z.Geometry.Coordinates {
		if !p.valid() {
			return false
		}
		distinct = distinct || p != z.Geometry.Coordinates[0]
	}
	return distinct
}
