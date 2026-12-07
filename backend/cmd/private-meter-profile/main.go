// Command private-meter-profile measures the approved LADOT feed without a database.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
)

func main() {
	dir := flag.String("inventory-dir", "", "private LADOT inventory directory")
	sha := flag.String("inventory-sha256", "", "verified SHA-256 of inventory.json")
	count := flag.Int("count", 2, "live requests, between 1 and 12")
	interval := flag.Duration("interval", time.Minute, "time between live requests, at least one minute")
	var files []string
	flag.Func("snapshot", "replay a retained observation as RFC3339=PATH, repeat in retrieval order", func(value string) error {
		files = append(files, value)
		return nil
	})
	flag.Parse()
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx, *dir, *sha, *count, *interval, files); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, dir, sha string, count int, interval time.Duration, files []string) error {
	if count < 1 || count > 12 || interval < time.Minute || interval > 15*time.Minute || len(files) > 12 {
		return fmt.Errorf("choose at most 12 samples and an interval from 1 to 15 minutes")
	}
	inventory, err := occupancy.LoadInventory(dir, sha, "LADOT")
	if err != nil {
		return err
	}
	client := occupancy.NewPollClient()
	defer client.CloseIdleConnections()
	enc := json.NewEncoder(os.Stdout)
	var previous *occupancy.Sample
	if len(files) > 0 {
		count = len(files)
	}
	for i := range count {
		var sample occupancy.Sample
		if len(files) > 0 {
			stamp, path, ok := strings.Cut(files[i], "=")
			at, parseErr := time.Parse(time.RFC3339, stamp)
			if !ok || parseErr != nil || path == "" {
				return fmt.Errorf("snapshot requires a retrieval timestamp and file")
			}
			sample, err = occupancy.ReplaySample(path, at)
		} else {
			if i > 0 {
				timer := time.NewTimer(interval)
				select {
				case <-ctx.Done():
					timer.Stop()
					return ctx.Err()
				case <-timer.C:
				}
			}
			sample, err = occupancy.CaptureSample(ctx, client, os.Getenv("CURBOS_LADOT_APP_TOKEN"))
		}
		if err != nil {
			return err
		}
		report, err := occupancy.ProfileSample(inventory, sample, previous)
		if err != nil {
			return err
		}
		if err := enc.Encode(report); err != nil {
			return err
		}
		previous = &sample
	}
	return nil
}
