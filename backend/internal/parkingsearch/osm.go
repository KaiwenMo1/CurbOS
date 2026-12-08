package parkingsearch

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"regexp"
	"time"
)

var osmIdentity = regexp.MustCompile(`^(node|way|relation)/[1-9][0-9]{0,18}$`)

type OSMRecord struct {
	Ref         string            `json:"ref"`
	Street      string            `json:"street"`
	Side        string            `json:"side,omitempty"`
	Geometry    *Line             `json:"geometry,omitempty"`
	Point       *Point            `json:"point,omitempty"`
	Tags        map[string]string `json:"tags"`
	Fee         string            `json:"fee,omitempty"`
	Access      string            `json:"access,omitempty"`
	MaxStay     string            `json:"maxStay,omitempty"`
	Orientation string            `json:"orientation,omitempty"`
}

func (r OSMRecord) identity() string {
	return "osm:" + r.Ref + ":" + r.Side
}

type osmOverlay struct {
	Version      int         `json:"version"`
	SourceSHA256 string      `json:"sourceSHA256"`
	SourceAsOf   string      `json:"sourceAsOf"`
	Records      []OSMRecord `json:"records"`
	digest       string
}

// LoadOSMBeta loads a standalone OSM projection without the private CDS corpus.
func LoadOSMBeta(path, digest, crop string) (Corpus, error) {
	c := Corpus{Version: 1, Provenance: Provenance{Kind: "REAL_SOURCE"}}
	if err := c.AttachOSM(path, digest); err != nil || c.osm.SourceSHA256 != crop || len(c.osm.Records) == 0 {
		return Corpus{}, errCorpus
	}
	c.Provenance = Provenance{
		Kind: "OSM_BETA", Title: "Greater LA parking discovery", Publisher: "OpenStreetMap contributors",
		Attribution: "© OpenStreetMap contributors · ODbL", Artifacts: []Artifact{},
	}
	return c, nil
}

func (c *Corpus) AttachOSM(path, digest string) error {
	if c.Kind != "REAL_SOURCE" || !shaPattern.MatchString(digest) {
		return errCorpus
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0o077 != 0 || info.Size() > corpusLimit {
		return errCorpus
	}
	file, err := os.Open(path)
	if err != nil {
		return errCorpus
	}
	defer file.Close()
	body, err := io.ReadAll(io.LimitReader(file, corpusLimit+1))
	sum := sha256.Sum256(body)
	if err != nil || len(body) > corpusLimit || hex.EncodeToString(sum[:]) != digest {
		return errCorpus
	}
	overlay := osmOverlay{digest: digest}
	if decodeJSON(bytes.NewReader(body), &overlay) != nil || overlay.Version != 1 ||
		!shaPattern.MatchString(overlay.SourceSHA256) || len(overlay.Records) > 15_000 {
		return errCorpus
	}
	if _, err := time.Parse(time.RFC3339, overlay.SourceAsOf); err != nil {
		return errCorpus
	}
	ids := map[string]bool{}
	for _, row := range overlay.Records {
		if !row.valid() || ids[row.identity()] {
			return errCorpus
		}
		ids[row.identity()] = true
	}
	c.osm = &overlay
	return nil
}

func (r OSMRecord) valid() bool {
	if !osmIdentity.MatchString(r.Ref) || !label(r.Street, 700) || len(r.Tags) > 64 ||
		(r.Fee != "" && r.Fee != "yes" && r.Fee != "no") {
		return false
	}
	for key, value := range r.Tags {
		if !label(key, 160) || (value != "" && !label(value, 1200)) {
			return false
		}
	}
	if r.Point != nil {
		return r.Side == "" && r.Geometry == nil && r.Point.valid()
	}
	if (r.Side != "LEFT" && r.Side != "RIGHT") || r.Geometry == nil || r.Geometry.Type != "LineString" ||
		len(r.Geometry.Coordinates) < 2 || len(r.Geometry.Coordinates) > 512 {
		return false
	}
	distinct := false
	for _, point := range r.Geometry.Coordinates {
		if !point.valid() {
			return false
		}
		distinct = distinct || point != r.Geometry.Coordinates[0]
	}
	return distinct
}
