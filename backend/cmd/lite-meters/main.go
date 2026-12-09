// lite-meters prepares a dated LADOT discovery snapshot for local release review.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
)

type row struct {
	occupancy.Space
	Report *occupancy.SpaceReport `json:"report,omitempty"`
}

type snapshot struct {
	Version         int       `json:"version"`
	CapturedAt      time.Time `json:"capturedAt"`
	InventoryAsOf   time.Time `json:"inventoryAsOf"`
	InventorySHA256 string    `json:"inventorySHA256"`
	ResponseSHA256  string    `json:"responseSHA256"`
	Meters          []row     `json:"meters"`
}

func project(inventory occupancy.Inventory, sample occupancy.Sample, bounds [4]float64) snapshot {
	m := snapshot{Version: 1, CapturedAt: sample.At, InventoryAsOf: inventory.SourceAsOf,
		InventorySHA256: inventory.Digest, ResponseSHA256: sample.SHA256}
	m.Meters = make([]row, 0, len(inventory.Spaces))
	for _, space := range inventory.Spaces {
		x, y := space.Point[0], space.Point[1]
		if x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3] {
			continue
		}
		m.Meters = append(m.Meters, row{Space: space, Report: sample.SpaceReport(space.ID)})
	}
	return m
}

func region(value string) ([4]float64, error) {
	var bounds [4]float64
	parts := strings.Split(value, ",")
	invalid := errors.New("set valid west,south,east,north bounds matching the Lite crop")
	if len(parts) != len(bounds) {
		return bounds, invalid
	}
	for i, part := range parts {
		value, err := strconv.ParseFloat(part, 64)
		if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
			return bounds, invalid
		}
		bounds[i] = value
	}
	if bounds[0] >= bounds[2] || bounds[1] >= bounds[3] || bounds[0] < -180 ||
		bounds[2] > 180 || bounds[1] < -85 || bounds[3] > 85 {
		return bounds, invalid
	}
	return bounds, nil
}

func run(source, pin, output, boundsInput string) error {
	bounds, err := region(boundsInput)
	if err != nil {
		return err
	}
	if output == "" {
		return errors.New("set a new review directory outside Git")
	}
	parent, err := filepath.EvalSymlinks(filepath.Dir(output))
	if err != nil {
		return err
	}
	info, err := os.Stat(parent)
	if err != nil || !info.IsDir() || info.Mode().Perm() != 0o700 ||
		exec.Command("git", "-C", parent, "rev-parse", "--is-inside-work-tree").Run() == nil {
		return errors.New("choose an owner-only parent outside Git")
	}
	output = filepath.Join(parent, filepath.Base(output))
	if _, err := os.Lstat(output); !errors.Is(err, os.ErrNotExist) {
		return errors.New("choose a new review directory")
	}
	inventory, err := occupancy.LoadInventory(source, pin, "LADOT")
	if err != nil {
		return err
	}
	stage, err := os.MkdirTemp(parent, ".meters-review-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	sample, _, err := occupancy.CaptureRetainedSample(context.Background(), occupancy.NewPollClient(), os.Getenv("CURBOS_LADOT_APP_TOKEN"), stage)
	if err != nil {
		return err
	}
	m := project(inventory, sample, bounds)
	if len(m.Meters) == 0 {
		return errors.New("no exact inventory coordinates in the Lite crop")
	}
	body, err := json.Marshal(m)
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(stage, "meters.json"), body, 0o600); err != nil {
		return err
	}
	if err := os.Rename(stage, output); err != nil {
		return err
	}
	var reported int
	states := map[string]int{}
	for _, meter := range m.Meters {
		if meter.Report != nil {
			reported++
			states[meter.Report.State]++
		}
	}
	fmt.Printf("Captured %s. Inventory %d. Feed rows %d. Exact reports %d (%d vacant, %d occupied, %d unknown). Rejected rows %d, duplicate IDs %d.\n",
		m.CapturedAt.Format(time.RFC3339), len(m.Meters), sample.Rows, reported,
		states["VACANT"], states["OCCUPIED"], states["UNKNOWN"], sample.RejectedRows, sample.DuplicateIDs)
	return nil
}

func main() {
	source := flag.String("inventory", "", "retained inventory directory")
	pin := flag.String("inventory-sha256", "", "exact inventory manifest SHA-256")
	bounds := flag.String("bounds", "", "west,south,east,north from the pinned Lite crop")
	output := flag.String("output", "", "new review directory under a private parent outside Git")
	flag.Parse()
	if err := run(*source, *pin, *output, *bounds); err != nil {
		log.Fatal(err)
	}
}
