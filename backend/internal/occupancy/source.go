// Package occupancy reads and stages the private, last-known LADOT meter feed.
package occupancy

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"time"
)

const (
	InventoryURI = "https://data.lacity.org/resource/s49e-q6j2.json"
	LiveURI      = "https://data.lacity.org/resource/e7h6-4a3e.json"
	Attribution  = "LADOT Parking Meters Division · LA Express Park"
	License      = "Public Domain"
	pageSize     = 5000
	maxPages     = 8
	maxBody      = 2 << 20
)

var (
	spaceID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,32}$`)
	digest  = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

type Point [2]float64

type InventoryPage struct {
	Offset int    `json:"offset"`
	Count  int    `json:"count"`
	SHA256 string `json:"sha256"`
}

type Manifest struct {
	Version     int             `json:"version"`
	Kind        string          `json:"kind"`
	RetrievedAt time.Time       `json:"retrievedAt"`
	SourceAsOf  time.Time       `json:"sourceAsOf"`
	Pages       []InventoryPage `json:"pages"`
}

type inventoryRow struct {
	ID        string `json:"spaceid"`
	Blockface string `json:"blockface"`
	MeterType string `json:"metertype"`
	RateType  string `json:"ratetype"`
	RateRange string `json:"raterange"`
	TimeLimit string `json:"timelimit"`
	Location  struct {
		Lng string `json:"longitude"`
		Lat string `json:"latitude"`
	} `json:"latlng"`
}

type Space struct {
	ID        string `json:"id"`
	Point     Point  `json:"point"`
	Blockface string `json:"blockface"`
	MeterType string `json:"meterType"`
	RateType  string `json:"rateType"`
	RateRange string `json:"rateRange"`
	TimeLimit string `json:"timeLimit"`
}

type Inventory struct {
	Digest string
	Manifest
	Rows   int
	Spaces []Space
}

func checksum(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

func readAsset(dir, name, expected string) ([]byte, error) {
	path := filepath.Join(dir, name)
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0o077 != 0 || info.Size() < 1 || info.Size() > maxBody {
		return nil, errors.New("invalid private source file")
	}
	data, err := os.ReadFile(path)
	if err != nil || !digest.MatchString(expected) || checksum(data) != expected {
		return nil, errors.New("private source checksum mismatch")
	}
	return data, nil
}

func LoadInventory(dir, expected, kind string) (Inventory, error) {
	var result Inventory
	raw, err := readAsset(dir, "inventory.json", expected)
	if err != nil {
		return result, err
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if dec.Decode(&result.Manifest) != nil || !json.Valid(raw) || result.Version != 1 || result.Kind != kind ||
		(result.Kind != "LADOT" && result.Kind != "SYNTHETIC") || result.SourceAsOf.IsZero() ||
		result.RetrievedAt.Before(result.SourceAsOf) || len(result.Pages) == 0 || len(result.Pages) > maxPages {
		return result, errors.New("invalid meter inventory receipt")
	}
	result.Digest = expected
	var rows []inventoryRow
	seen := map[string]int{}
	for i, page := range result.Pages {
		if page.Offset != i*pageSize || page.Count <= 0 || page.Count > pageSize ||
			(i < len(result.Pages)-1 && page.Count != pageSize) {
			return result, errors.New("invalid inventory pagination")
		}
		body, err := readAsset(dir, fmt.Sprintf("inventory-page-%d.json", page.Offset), page.SHA256)
		var parsed []inventoryRow
		if err != nil || json.Unmarshal(body, &parsed) != nil || len(parsed) != page.Count {
			return result, errors.New("invalid meter inventory page")
		}
		for _, row := range parsed {
			seen[row.ID]++
		}
		rows = append(rows, parsed...)
	}
	result.Rows = len(rows)
	for _, r := range rows {
		lng, err1 := strconv.ParseFloat(r.Location.Lng, 64)
		lat, err2 := strconv.ParseFloat(r.Location.Lat, 64)
		if seen[r.ID] != 1 || !spaceID.MatchString(r.ID) || err1 != nil || err2 != nil ||
			!validPoint(Point{lng, lat}) ||
			(kind == "LADOT" && (lng < -119 || lng > -117 || lat < 33 || lat > 35)) ||
			len(r.Blockface) > 256 || len(r.MeterType) > 128 || len(r.RateType) > 128 ||
			len(r.RateRange) > 256 || len(r.TimeLimit) > 128 {
			continue
		}
		result.Spaces = append(result.Spaces, Space{r.ID, Point{lng, lat}, r.Blockface, r.MeterType, r.RateType, r.RateRange, r.TimeLimit})
	}
	if len(result.Spaces) == 0 {
		return result, errors.New("no usable inventory points")
	}
	return result, nil
}

func validPoint(p Point) bool {
	return math.Abs(p[0]) <= 180 && math.Abs(p[1]) <= 85
}

type Observation struct {
	ID    string
	Time  time.Time
	State string
}

// The publisher explicitly documents UTC, though its calendar_date wire
// strings omit a zone. Never infer a local timezone from the meter location.
var errInvalidPoll = errors.New("incomplete or invalid occupancy poll")

func parsePoll(raw []byte, retrievedAt time.Time) ([]Observation, int, error) {
	var rows []struct {
		ID    string `json:"spaceid"`
		Time  string `json:"eventtime"`
		State string `json:"occupancystate"`
	}
	if len(raw) == 0 || len(raw) > maxBody || json.Unmarshal(raw, &rows) != nil || rows == nil || len(rows) >= pageSize {
		return nil, 0, errInvalidPoll
	}
	parsed := make([]Observation, 0, len(rows))
	for _, r := range rows {
		if !spaceID.MatchString(r.ID) {
			continue
		}
		stamp, err := time.Parse("2006-01-02T15:04:05", r.Time)
		if err != nil || stamp.IsZero() || stamp.After(retrievedAt) {
			continue
		}
		switch r.State {
		case "VACANT", "OCCUPIED":
		default:
			r.State = "UNKNOWN"
		}
		parsed = append(parsed, Observation{r.ID, stamp, r.State})
	}
	if len(rows) > 0 && len(parsed) == 0 {
		return nil, 0, errInvalidPoll
	}
	return parsed, len(rows), nil
}
