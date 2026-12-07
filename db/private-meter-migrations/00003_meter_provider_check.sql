-- +goose Up
CREATE TABLE meter_feed.provider_check (
    inventory_sha256 text PRIMARY KEY REFERENCES meter_feed.inventory,
    status text NOT NULL CHECK (status IN ('REACHABLE', 'PROVIDER_UNAVAILABLE', 'IMPORT_UNAVAILABLE')),
    checked_at timestamptz NOT NULL,
    next_check_at timestamptz NOT NULL CHECK (next_check_at > checked_at),
    last_success_at timestamptz CHECK (last_success_at <= checked_at)
);

-- +goose Down
DROP TABLE meter_feed.provider_check;
