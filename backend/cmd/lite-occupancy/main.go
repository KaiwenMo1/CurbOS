// lite-occupancy serves an optional read-only cache over one approved Lite meter inventory.
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
)

const (
	pollInterval  = 2 * time.Minute
	snapshotLimit = 12 << 20
	feedPath      = "/v1/occupancy"
)

var validID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,32}$`)
var validSHA = regexp.MustCompile(`^[a-f0-9]{64}$`)

type inventory struct {
	Version int    `json:"version"`
	Pin     string `json:"inventorySHA256"`
	Rows    []struct {
		ID string `json:"id"`
	} `json:"meters"`
	IDs map[string]struct{} `json:"-"`
}

func readInventory(path, expected string) (inventory, error) {
	var inv inventory
	if !validSHA.MatchString(expected) {
		return inv, errors.New("set the exact Lite meters.json SHA-256")
	}
	f, err := os.Open(path)
	if err != nil {
		return inv, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > snapshotLimit {
		return inv, errors.New("invalid Lite meter snapshot file")
	}
	raw, err := io.ReadAll(io.LimitReader(f, snapshotLimit+1))
	sum := sha256.Sum256(raw)
	if err != nil || len(raw) > snapshotLimit || hex.EncodeToString(sum[:]) != expected ||
		json.Unmarshal(raw, &inv) != nil || inv.Version != 1 || !validSHA.MatchString(inv.Pin) ||
		len(inv.Rows) == 0 || len(inv.Rows) > 40_000 {
		return inventory{}, errors.New("Lite meter snapshot is incompatible with its checksum")
	}
	inv.IDs = make(map[string]struct{}, len(inv.Rows))
	for _, row := range inv.Rows {
		if _, duplicate := inv.IDs[row.ID]; duplicate || !validID.MatchString(row.ID) {
			return inventory{}, errors.New("invalid or duplicate Lite SpaceID")
		}
		inv.IDs[row.ID] = struct{}{}
	}
	return inv, nil
}

type cachedReport struct {
	occupancy.SpaceReport
	Confirmed bool `json:"confirmed"`
}

type projection struct {
	Version       int                     `json:"version"`
	InventoryPin  string                  `json:"inventorySHA256"`
	CheckedAt     *time.Time              `json:"checkedAt"`
	LastSuccessAt *time.Time              `json:"lastSuccessAt"`
	SourceSHA256  string                  `json:"responseSHA256,omitempty"`
	Provider      string                  `json:"provider"`
	Reports       map[string]cachedReport `json:"reports"`
}

type cache struct {
	inventory inventory
	origin    string
	body      atomic.Pointer[[]byte]
	// One poll loop owns this state. Handlers see only the completed encoding.
	latest projection
}

func newCache(inv inventory, origin string) *cache {
	c := &cache{inventory: inv, origin: origin, latest: projection{
		Version: 1, InventoryPin: inv.Pin, Provider: "WAITING", Reports: make(map[string]cachedReport),
	}}
	c.publish()
	return c
}

func (c *cache) publish() {
	data, err := json.Marshal(c.latest)
	if err != nil {
		log.Print("LADOT cache encoding failed")
		return
	}
	c.body.Store(&data)
}

func (c *cache) apply(sample occupancy.Sample, now time.Time, sourceErr error) bool {
	c.latest.CheckedAt = &now
	c.latest.Provider = "UNAVAILABLE"
	// Keep a report's historical value, but require this poll to confirm it again.
	for id, prior := range c.latest.Reports {
		prior.Confirmed = false
		c.latest.Reports[id] = prior
	}
	if sourceErr == nil {
		usable := false
		for id := range c.inventory.IDs {
			report := sample.SpaceReport(id)
			if report == nil {
				continue
			}
			prior, exists := c.latest.Reports[id]
			switch {
			case !exists || report.ObservedAt.After(prior.ObservedAt):
				c.latest.Reports[id] = cachedReport{SpaceReport: *report, Confirmed: true}
				usable = true
			case report.ObservedAt.Equal(prior.ObservedAt):
				if report.State == prior.State {
					prior.Confirmed = true
				} else {
					prior.State = "UNKNOWN"
				}
				c.latest.Reports[id] = prior
				usable = true
			}
		}
		if usable {
			c.latest.Provider = "REACHABLE"
			c.latest.LastSuccessAt = &sample.At
			c.latest.SourceSHA256 = sample.SHA256
		}
	}
	c.publish()
	return c.latest.Provider == "REACHABLE"
}

func (c *cache) serve(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != feedPath || r.URL.RawQuery != "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Vary", "Origin")
	if origin := r.Header.Get("Origin"); origin != "" {
		if origin != c.origin {
			http.Error(w, "origin not allowed", http.StatusForbidden)
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "public, max-age=15")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	data := *c.body.Load()
	w.Header().Set("Content-Length", fmt.Sprint(len(data)))
	if r.Method == http.MethodGet {
		_, _ = w.Write(data)
	}
}

func (c *cache) poll(ctx context.Context, directory string, token string) {
	client := occupancy.NewPollClient()
	lastCapture := ""
	for ctx.Err() == nil {
		sample, delay, err := occupancy.CaptureRetainedSample(ctx, client, token, directory)
		if ctx.Err() != nil {
			return
		}
		accepted := c.apply(sample, time.Now().UTC(), err)
		if sample.SHA256 != "" && sample.SHA256 != lastCapture {
			obsolete := sample.SHA256
			if accepted {
				obsolete, lastCapture = lastCapture, sample.SHA256
			}
			if obsolete != "" {
				// Both names came from the adapter in a process-owned directory.
				_ = os.Remove(filepath.Join(directory, obsolete+".json"))
			}
		}
		if err != nil {
			log.Printf("LADOT cache check failed: %v", err)
		}
		timer := time.NewTimer(max(pollInterval, delay))
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func validOrigin(value string) bool {
	u, err := url.Parse(value)
	return err == nil && u.User == nil && u.Hostname() != "" && u.Scheme+"://"+u.Host == value &&
		(u.Scheme == "https" || (u.Scheme == "http" && u.Hostname() == "127.0.0.1"))
}

func run(path, pin, origin, address string) error {
	if !validOrigin(origin) {
		return errors.New("configure one HTTPS site origin or an IPv4 loopback review origin")
	}
	inv, err := readInventory(path, pin)
	if err != nil {
		return err
	}
	directory, err := os.MkdirTemp("", "curbos-lite-occupancy-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(directory)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	c := newCache(inv, origin)
	done := make(chan struct{})
	go func() {
		defer close(done)
		c.poll(ctx, directory, os.Getenv("CURBOS_LADOT_APP_TOKEN"))
	}()
	server := &http.Server{Addr: address, Handler: http.HandlerFunc(c.serve), ReadHeaderTimeout: 3 * time.Second,
		ReadTimeout: 5 * time.Second, WriteTimeout: 5 * time.Second, MaxHeaderBytes: 16 << 10}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}()
	err = server.ListenAndServe()
	stop()
	<-done
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func main() {
	path := flag.String("meters", "", "exact approved meters.json projection")
	pin := flag.String("sha256", "", "exact projection SHA-256")
	origin := flag.String("origin", "", "allowed public site origin")
	address := flag.String("listen", "127.0.0.1:4188", "HTTP bind address")
	flag.Parse()
	if err := run(*path, *pin, *origin, *address); err != nil {
		log.Fatal(err)
	}
}
