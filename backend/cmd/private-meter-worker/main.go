package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	dir := flag.String("inventory-dir", "", "private checksum-pinned LADOT inventory directory")
	sha := flag.String("inventory-sha256", "", "SHA-256 of inventory.json")
	interval := flag.Duration("poll-interval", time.Minute, "download interval, at least 60 seconds")
	flag.Parse()
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx, *dir, *sha, *interval); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, dir, sha string, interval time.Duration) error {
	if interval < time.Minute || interval > 15*time.Minute {
		return errors.New("LADOT poll interval must be between 60 seconds and 15 minutes")
	}
	if info, err := os.Lstat(dir); err != nil || !info.IsDir() || info.Mode().Perm() != 0o700 {
		return errors.New("LADOT inventory requires a private directory")
	}
	inventory, err := occupancy.LoadInventory(dir, sha, "LADOT")
	if err != nil {
		return err
	}
	archive := filepath.Join(dir, "polls")
	if err := os.Mkdir(archive, 0o700); err != nil && !errors.Is(err, os.ErrExist) {
		return errors.New("cannot create private poll archive")
	}
	if info, err := os.Lstat(archive); err != nil || !info.IsDir() || info.Mode().Perm() != 0o700 {
		return errors.New("invalid private poll archive")
	}
	port, err := strconv.Atoi(os.Getenv("CURBOS_SEARCH_PORT"))
	password := os.Getenv("CURBOS_METER_WRITER_PASSWORD")
	if err != nil || port < 1 || port > 65535 || password == "" {
		return errors.New("missing disposable meter writer configuration")
	}
	config, err := pgxpool.ParseConfig(fmt.Sprintf(
		"host=127.0.0.1 port=%d user=curbos_meter_writer dbname=curbos_private_search sslmode=disable", port))
	if err != nil {
		return errors.New("invalid disposable meter writer configuration")
	}
	config.ConnConfig.Password = password
	config.ConnConfig.ConnectTimeout = 4 * time.Second
	config.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return errors.New("cannot open private meter store")
	}
	defer pool.Close()
	store := occupancy.Store{Pool: pool}
	init, finish := context.WithTimeout(ctx, 30*time.Second)
	err = store.ActivateInventory(init, inventory)
	finish()
	if err != nil {
		return errors.New("private meter inventory did not activate")
	}
	fmt.Printf("Private LADOT inventory activated with %d/%d usable records\n", len(inventory.Spaces), inventory.Rows)
	client := occupancy.NewPollClient()
	defer client.CloseIdleConnections()
	token := os.Getenv("CURBOS_LADOT_APP_TOKEN")
	failures := 0
	lastStatus := ""
	for ctx.Err() == nil {
		poll, done := context.WithTimeout(ctx, 20*time.Second)
		retry, err := store.Poll(poll, client, inventory, archive, token)
		done()
		if ctx.Err() != nil {
			break
		}
		status := occupancy.Reachable
		if err != nil {
			status = occupancy.ImportUnavailable
			if errors.Is(err, occupancy.ErrProviderUnavailable) {
				status = occupancy.ProviderUnavailable
			}
			failures++
			fmt.Fprintln(os.Stderr, err)
		} else {
			failures = 0
		}
		delay := occupancy.Backoff(interval, failures, retry)
		checked := time.Now().UTC()
		health, finish := context.WithTimeout(ctx, 2*time.Second)
		checkErr := store.RecordProviderCheck(health, inventory.Digest, status, checked, checked.Add(delay))
		finish()
		if checkErr != nil && ctx.Err() == nil {
			fmt.Fprintln(os.Stderr, "could not record LADOT provider check")
		} else if checkErr == nil && status != lastStatus {
			fmt.Printf("LADOT provider %s at %s\n", status, checked.Format(time.RFC3339))
			lastStatus = status
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
		case <-timer.C:
		}
	}
	return nil
}
