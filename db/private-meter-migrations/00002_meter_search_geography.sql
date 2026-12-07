-- +goose Up
CREATE INDEX meter_space_geography ON meter_feed.space USING gist ((geom::public.geography));

-- +goose Down
DROP INDEX meter_feed.meter_space_geography;
