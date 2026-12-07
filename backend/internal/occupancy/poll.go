package occupancy

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func NewPollClient() *http.Client {
	return &http.Client{
		Timeout: 10 * time.Second,
		Transport: &http.Transport{
			DialContext:         (&net.Dialer{Timeout: 3 * time.Second}).DialContext,
			MaxIdleConnsPerHost: 1, IdleConnTimeout: 90 * time.Second,
		},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

func fetch(ctx context.Context, client *http.Client, token string) ([]byte, time.Duration, error) {
	query := url.Values{"$select": {"spaceid,eventtime,occupancystate"},
		"$order": {"spaceid,:id"}, "$limit": {strconv.Itoa(pageSize)}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, LiveURI+"?"+query.Encode(), nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "CurbOS isolated LADOT meter pilot")
	if token != "" {
		req.Header.Set("X-App-Token", token)
	}
	response, err := client.Do(req)
	if err != nil {
		return nil, 0, errors.New("LADOT transport failed")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, retryAfter(response.Header.Get("Retry-After"), time.Now()), fmt.Errorf("LADOT HTTP %d", response.StatusCode)
	}
	if !strings.HasPrefix(response.Header.Get("Content-Type"), "application/json") {
		return nil, 0, errors.New("unexpected LADOT media type")
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, maxBody+1))
	if err != nil || len(body) > maxBody {
		return nil, 0, errors.New("incomplete LADOT response")
	}
	return body, 0, nil
}

func retryAfter(value string, now time.Time) time.Duration {
	if seconds, err := strconv.ParseInt(value, 10, 64); err == nil && seconds > 0 {
		return time.Duration(min(seconds, int64((1<<63-1)/int64(time.Second)))) * time.Second
	}
	if date, err := http.ParseTime(value); err == nil {
		return max(0, date.Sub(now))
	}
	return 0
}

// Retention is content-addressed. A database receipt is written only after
// the bytes are durable, and a retry can reuse an existing identical file.
func retainPoll(dir string, raw []byte) error {
	name := checksum(raw) + ".json"
	target := filepath.Join(dir, name)
	if _, err := os.Lstat(target); err == nil {
		_, err = readAsset(dir, name, checksum(raw))
		return err
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".poll-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(raw)
	if err == nil {
		err = tmp.Sync()
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Link(tmp.Name(), target); err != nil && !errors.Is(err, os.ErrExist) {
		return err
	}
	if _, err = readAsset(dir, name, checksum(raw)); err != nil {
		return err
	}
	fd, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer fd.Close()
	return fd.Sync()
}

var ErrProviderUnavailable = errors.New("LADOT provider unavailable")

func (s Store) Poll(ctx context.Context, client *http.Client, inventory Inventory, archive, token string) (time.Duration, error) {
	raw, retry, err := fetch(ctx, client, token)
	if err != nil {
		return retry, fmt.Errorf("%w: %v", ErrProviderUnavailable, err)
	}
	at := time.Now().UTC()
	if err = retainPoll(archive, raw); err != nil {
		return 0, errors.New("cannot retain LADOT poll in the approved archive")
	}
	if err = s.ApplyPoll(ctx, inventory, raw, at); err != nil {
		return 0, errors.New("LADOT poll did not pass staging or commit")
	}
	return 0, nil
}

func Backoff(interval time.Duration, consecutiveFailures int, retryAfter time.Duration) time.Duration {
	delay := interval
	for i := 0; i < consecutiveFailures && delay < 15*time.Minute; i++ {
		delay = min(delay*2, 15*time.Minute)
	}
	return max(delay, retryAfter)
}
