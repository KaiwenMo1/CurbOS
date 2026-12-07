#!/usr/bin/env bash
set -euo pipefail
set +x
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
export COMPOSE_PROJECT_NAME="curbos-private-search-$(openssl rand -hex 8)"
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_DB_PORT=0 COMPOSE_DISABLE_ENV_FILE=1 CURBOS_TEST_METER_STORE=1
export CURBOS_SEARCH_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_METER_WRITER_PASSWORD="$(openssl rand -hex 24)"
unset COMPOSE_ENV_FILES PGSERVICE PGSERVICEFILE PGOPTIONS
compose=(docker compose -f compose.yaml)
cleanup() { "${compose[@]}" down --volumes; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"${compose[@]}" up -d --wait --wait-timeout 90 db
endpoint=$("${compose[@]}" port db 5432)
[[ "$endpoint" =~ ^127[.]0[.]0[.]1:([0-9]+)$ ]]
export CURBOS_SEARCH_PORT="${BASH_REMATCH[1]}"
sql() {
  "${compose[@]}" exec -T -e CURBOS_SEARCH_PASSWORD -e CURBOS_METER_WRITER_PASSWORD db sh -ec '
    PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -w -h 127.0.0.1 -U "$POSTGRES_USER" -v ON_ERROR_STOP=1 "$@"
  ' sh "$@"
}
sql -q -d curbos <<'SQL'
\getenv reader CURBOS_SEARCH_PASSWORD
\getenv writer CURBOS_METER_WRITER_PASSWORD
CREATE DATABASE curbos_private_search;
CREATE ROLE curbos_search LOGIN PASSWORD :'reader';
CREATE ROLE curbos_meter_writer LOGIN PASSWORD :'writer';
REVOKE CONNECT,TEMPORARY ON DATABASE curbos_private_search FROM PUBLIC;
GRANT CONNECT,TEMPORARY ON DATABASE curbos_private_search TO curbos_search;
GRANT CONNECT,TEMPORARY ON DATABASE curbos_private_search TO curbos_meter_writer;
SQL
awk '/-- \+goose Down/{exit} {print}' db/migrations/00001_enable_postgis.sql | sql -q -d curbos_private_search
bash db/goose.sh private-meter-up
bash db/goose.sh private-meter-up
sql -q -d curbos_private_search <<'SQL'
GRANT USAGE ON SCHEMA meter_feed TO curbos_meter_writer,curbos_search;
GRANT SELECT ON meter_feed.inventory,meter_feed.active_inventory,meter_feed.space,meter_feed.latest,meter_feed.provider_check TO curbos_search;
GRANT SELECT (inventory_sha256, joined_rows) ON meter_feed.poll TO curbos_search;
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA meter_feed TO curbos_meter_writer;
GRANT UPDATE ON meter_feed.active_inventory,meter_feed.latest,meter_feed.provider_check TO curbos_meter_writer;
SQL
(cd backend && go test -race -count=1 -v ./internal/occupancy && go test -race -count=1 -v ./internal/parkingsearch)

# A container and network can be removed while the isolated volume retains the
# evidence clocks and exact inventory joins. Final cleanup still drops the volume.
fingerprint() {
  sql -At -d curbos_private_search <<'SQL'
SELECT md5((SELECT sha256 FROM meter_feed.active_inventory) ||
  (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.inventory_sha256, p.sha256)::text FROM meter_feed.poll p) ||
  (SELECT jsonb_agg(to_jsonb(o) ORDER BY o.inventory_sha256, o.space_id)::text FROM meter_feed.latest o));
SQL
}
before=$(fingerprint)
[[ "$before" =~ ^[a-f0-9]{32}$ ]]
"${compose[@]}" down
"${compose[@]}" up -d --wait --wait-timeout 90 db
[[ "$(fingerprint)" == "$before" ]]
printf 'PASS private volume restart retains inventory, poll receipts and observation clocks\n'
