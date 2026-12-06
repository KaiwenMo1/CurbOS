package parkingsearch

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"
)

func (e *Engine) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /private/corpus", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, e.summary)
	})
	mux.HandleFunc("POST /private/search", func(w http.ResponseWriter, r *http.Request) {
		var input Request
		if r.Header.Get("Content-Type") != "application/json" ||
			decodeJSON(http.MaxBytesReader(w, r.Body, 512), &input) != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
			return
		}
		started := time.Now()
		out, err := e.Search(r.Context(), input)
		switch {
		case errors.Is(err, ErrRequest):
			writeJSON(w, http.StatusBadRequest, map[string]string{"code": "INVALID_REQUEST"})
		case err != nil:
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"code": "SEARCH_UNAVAILABLE"})
		default:
			w.Header().Set("Server-Timing", fmt.Sprintf("search;dur=%.3f", float64(time.Since(started))/float64(time.Millisecond)))
			writeJSON(w, http.StatusOK, out)
		}
	})
	return mux
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
