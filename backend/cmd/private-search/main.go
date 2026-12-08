// Command private-search runs the development search handler on an owner-only
// Unix socket. The ordinary API command has no dependency on this handler.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/KaiwenMo1/CurbOS/backend/internal/parkingsearch"
	"github.com/KaiwenMo1/CurbOS/backend/internal/routing"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	corpusPath := flag.String("corpus", "", "private corpus file")
	digest := flag.String("snapshot", "", "expected corpus SHA-256")
	socket := flag.String("socket", "", "owner-only Unix socket path")
	options := parkingsearch.Defaults()
	if extent := os.Getenv("CURBOS_PRIVATE_MAP_BOUNDS"); extent != "" {
		pieces := strings.Split(extent, ",")
		var bounds [4]float64
		if len(pieces) != len(bounds) {
			fmt.Fprintln(os.Stderr, "Invalid private map extent.")
			os.Exit(2)
		}
		for i, piece := range pieces {
			value, err := strconv.ParseFloat(piece, 64)
			if err != nil {
				fmt.Fprintln(os.Stderr, "Invalid private map extent.")
				os.Exit(2)
			}
			bounds[i] = value
		}
		options.MapBounds = &bounds
	}
	if display := os.Getenv("CURBOS_PRIVATE_METER_DISPLAY_MINUTES"); display != "" {
		value, err := strconv.Atoi(display)
		if err != nil || value < 15 || value > 120 {
			fmt.Fprintln(os.Stderr, "Choose a report display window from 15 to 120 minutes.")
			os.Exit(2)
		}
		options.MeterDisplayMinutes = value
	}
	flag.IntVar(&options.Home.Initial, "home-initial", options.Home.Initial, "Going Home initial radius in meters")
	flag.IntVar(&options.Home.Maximum, "home-max", options.Home.Maximum, "Going Home maximum radius in meters")
	flag.IntVar(&options.Out.Initial, "out-initial", options.Out.Initial, "Going Out initial radius in meters")
	flag.IntVar(&options.Out.Maximum, "out-max", options.Out.Maximum, "Going Out maximum radius in meters")
	flag.IntVar(&options.Factor, "factor", options.Factor, "adaptive radius expansion factor")
	flag.IntVar(&options.Target, "target", options.Target, "candidate count to stop expansion")
	flag.IntVar(&options.Cap, "cap", options.Cap, "maximum returned candidates")
	flag.IntVar(&options.HomeDrivePct, "home-drive-weight", options.HomeDrivePct, "Going Home Balanced driving weight (percent, 1–99)")
	flag.IntVar(&options.OutDrivePct, "out-drive-weight", options.OutDrivePct, "Going Out Balanced driving weight (percent, 1–99)")
	flag.Parse()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, *corpusPath, *digest, *socket, options); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, path, digest, socket string, options parkingsearch.Options) error {
	folder, err := os.Lstat(filepath.Dir(socket))
	if err != nil || !filepath.IsAbs(socket) || !folder.IsDir() || folder.Mode().Perm() != 0o700 ||
		folder.Sys().(*syscall.Stat_t).Uid != uint32(os.Geteuid()) {
		return errors.New("private search requires an owner-only socket directory")
	}
	port, err := strconv.Atoi(os.Getenv("CURBOS_SEARCH_PORT"))
	password := os.Getenv("CURBOS_SEARCH_PASSWORD")
	if err != nil || port < 1 || port > 65535 || password == "" {
		return errors.New("private search requires the disposable database configuration")
	}
	cfg, err := pgxpool.ParseConfig(fmt.Sprintf("host=127.0.0.1 port=%d user=curbos_search dbname=curbos_private_search sslmode=disable", port))
	if err != nil {
		return errors.New("private search database configuration rejected")
	}
	cfg.ConnConfig.Password = password
	cfg.ConnConfig.RuntimeParams = map[string]string{"search_path": "pg_catalog,public"}
	cfg.ConnConfig.ConnectTimeout = 4 * time.Second
	beta := os.Getenv("CURBOS_BETA_ORIGIN") != ""
	var corpus parkingsearch.Corpus
	if beta {
		if path != "--osm-beta" || options.MapBounds == nil || os.Getenv("CURBOS_METER_FRESH_SECONDS") != "" ||
			os.Getenv("CURBOS_PRIVATE_PPD") != "" || os.Getenv("CURBOS_PRIVATE_PPD_SHA256") != "" {
			return errors.New("OSM beta requires an isolated search configuration")
		}
		corpus, err = parkingsearch.LoadOSMBeta(os.Getenv("CURBOS_PRIVATE_OSM"), digest, os.Getenv("CURBOS_BETA_CROP_SHA256"))
	} else {
		corpus, err = parkingsearch.LoadCorpus(path, digest)
	}
	if err != nil {
		return err
	}
	if overlay, pin := os.Getenv("CURBOS_PRIVATE_OSM"), os.Getenv("CURBOS_PRIVATE_OSM_SHA256"); !beta && (overlay != "" || pin != "") {
		if err := corpus.AttachOSM(overlay, pin); err != nil {
			return errors.New("private OSM snapshot validation failed")
		}
	}
	if overlay, pin := os.Getenv("CURBOS_PRIVATE_PPD"), os.Getenv("CURBOS_PRIVATE_PPD_SHA256"); overlay != "" || pin != "" {
		if err := corpus.AttachPermitDistricts(overlay, pin); err != nil {
			return errors.New("private LADOT permit district snapshot validation failed")
		}
	}
	startup, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	engine, err := parkingsearch.Open(startup, cfg, corpus, digest, options)
	if err != nil {
		return errors.New("private search initialization failed")
	}
	defer engine.Close()
	if fresh := os.Getenv("CURBOS_METER_FRESH_SECONDS"); fresh != "" {
		seconds, err := strconv.Atoi(fresh)
		if err != nil {
			return errors.New("invalid private meter freshness")
		}
		if err := engine.EnableMeters(seconds); err != nil {
			return err
		}
	}
	var router routing.Router
	if id := os.Getenv("CURBOS_OSRM_GRAPH_ID"); id != "" {
		adapter, err := routing.NewOSRM(os.Getenv("CURBOS_OSRM_CAR_ORIGIN"), os.Getenv("CURBOS_OSRM_FOOT_ORIGIN"), id)
		if err != nil {
			return err
		}
		router = adapter
	}
	handler := engine.Handler(router)
	if beta {
		handler = engine.OSMBetaHandler(router)
	}
	listener, err := net.Listen("unix", socket)
	if err != nil {
		return errors.New("private search socket unavailable")
	}
	defer listener.Close()
	server := &http.Server{
		Handler: handler, ReadHeaderTimeout: 2 * time.Second,
		ReadTimeout: 3 * time.Second, WriteTimeout: 8 * time.Second, IdleTimeout: 10 * time.Second,
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	select {
	case <-ctx.Done():
		return server.Close()
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return errors.New("private search server failed")
		}
		return nil
	}
}
