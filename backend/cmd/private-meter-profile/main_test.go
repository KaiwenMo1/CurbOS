package main

import (
	"testing"

	"github.com/KaiwenMo1/CurbOS/backend/internal/occupancy"
)

func TestValidateTrackedSpaces(t *testing.T) {
	inventory := occupancy.Inventory{Spaces: []occupancy.Space{{ID: "first"}, {ID: "second"}}}
	for _, tc := range []struct {
		name string
		ids  []string
		ok   bool
	}{
		{name: "disabled", ok: true},
		{name: "exact", ids: []string{"second", "first"}, ok: true},
		{name: "case mismatch", ids: []string{"First"}},
		{name: "duplicate", ids: []string{"first", "first"}},
		{name: "budget", ids: make([]string, 65)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := validateTrackedSpaces(inventory, tc.ids); (err == nil) != tc.ok {
				t.Fatalf("validate tracked spaces: %v", err)
			}
		})
	}
}
