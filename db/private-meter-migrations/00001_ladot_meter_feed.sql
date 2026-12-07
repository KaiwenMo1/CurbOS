-- +goose Up
CREATE SCHEMA meter_feed;

CREATE TABLE meter_feed.inventory (
    sha256 text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    source_uri text NOT NULL,
    license text NOT NULL,
    attribution text NOT NULL,
    retrieved_at timestamptz NOT NULL,
    source_as_of timestamptz NOT NULL,
    parser_version integer NOT NULL CHECK (parser_version = 1),
    evidence_kind text NOT NULL CHECK (evidence_kind IN ('LADOT', 'SYNTHETIC'))
);

CREATE TABLE meter_feed.active_inventory (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    sha256 text NOT NULL REFERENCES meter_feed.inventory
);

CREATE TABLE meter_feed.space (
    inventory_sha256 text NOT NULL REFERENCES meter_feed.inventory,
    space_id text NOT NULL CHECK (space_id ~ '^[A-Za-z0-9_-]{1,32}$'),
    geom public.geometry(Point, 4326) NOT NULL,
    blockface text NOT NULL,
    meter_type text NOT NULL,
    rate_type text NOT NULL,
    rate_range text NOT NULL,
    time_limit text NOT NULL,
    PRIMARY KEY (inventory_sha256, space_id)
);
CREATE INDEX meter_space_location ON meter_feed.space USING gist (geom);

-- The poll row is the durable receipt for retained, checksum-pinned raw bytes.
CREATE TABLE meter_feed.poll (
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    byte_count integer NOT NULL CHECK (byte_count > 0),
    retrieved_at timestamptz NOT NULL,
    source_uri text NOT NULL,
    inventory_sha256 text NOT NULL REFERENCES meter_feed.inventory,
    received_rows integer NOT NULL CHECK (received_rows >= 0),
    joined_rows integer NOT NULL CHECK (joined_rows BETWEEN 0 AND received_rows),
    PRIMARY KEY (inventory_sha256, sha256)
);

CREATE TABLE meter_feed.observation (
    inventory_sha256 text NOT NULL,
    space_id text NOT NULL,
    observed_at timestamptz NOT NULL,
    ingested_at timestamptz NOT NULL,
    state text NOT NULL CHECK (state IN ('OCCUPIED', 'VACANT', 'UNKNOWN')),
    poll_sha256 text NOT NULL,
    PRIMARY KEY (inventory_sha256, space_id, observed_at, state),
    FOREIGN KEY (inventory_sha256, space_id) REFERENCES meter_feed.space,
    FOREIGN KEY (inventory_sha256, poll_sha256) REFERENCES meter_feed.poll(inventory_sha256, sha256)
);

CREATE TABLE meter_feed.latest (
    inventory_sha256 text NOT NULL,
    space_id text NOT NULL,
    observed_at timestamptz NOT NULL,
    ingested_at timestamptz NOT NULL,
    state text NOT NULL CHECK (state IN ('OCCUPIED', 'VACANT', 'UNKNOWN')),
    conflict boolean NOT NULL DEFAULT false CHECK (NOT conflict OR state = 'UNKNOWN'),
    poll_sha256 text NOT NULL,
    PRIMARY KEY (inventory_sha256, space_id),
    FOREIGN KEY (inventory_sha256, space_id) REFERENCES meter_feed.space,
    FOREIGN KEY (inventory_sha256, poll_sha256) REFERENCES meter_feed.poll(inventory_sha256, sha256)
);

-- +goose Down
DROP TABLE meter_feed.latest;
DROP TABLE meter_feed.observation;
DROP TABLE meter_feed.poll;
DROP TABLE meter_feed.space;
DROP TABLE meter_feed.active_inventory;
DROP TABLE meter_feed.inventory;
DROP SCHEMA meter_feed;
