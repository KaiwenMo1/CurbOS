#!/usr/bin/env bash
set -euo pipefail
set +x

if [[ $# -lt 2 || ! "$2" =~ ^[a-f0-9]{64}$ ]]; then
  printf 'Usage: bash tools/private-search.sh <private corpus.json> <SHA-256> [search flags]\n' >&2
  exit 2
fi
corpus=$(realpath -e -- "$1")
digest=$2
shift 2
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

# Build the private command independently of the operational API.
umask 077
project="curbos-private-search-$(openssl rand -hex 8)"
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_SEARCH_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_DB_PORT=0 COMPOSE_DISABLE_ENV_FILE=1
unset COMPOSE_ENV_FILES PGSERVICE PGSERVICEFILE PGOPTIONS
compose=(docker compose -f compose.yaml --project-name "$project")
if [[ -n "${CURBOS_PRIVATE_MAP_DIR:-}" ]]; then
  map_dir=$(realpath -e -- "$CURBOS_PRIVATE_MAP_DIR")
  [[ -O "$map_dir" && "$(stat -c '%a' "$map_dir")" == 700 && ! -L "$map_dir/basemap.pmtiles" ]]
  if git -C "$map_dir" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf 'Keep the local map outside Git.\n' >&2
    exit 1
  fi
  read -r map_sha map_file < "$map_dir/BASEMAP_SHA256SUMS"
  [[ "$map_sha" =~ ^[a-f0-9]{64}$ && "$map_file" == basemap.pmtiles ]]
  (cd "$map_dir" && printf '%s  basemap.pmtiles\n' "$map_sha" | sha256sum --quiet --strict -c)
  export CURBOS_PRIVATE_BASEMAP="$map_dir/basemap.pmtiles"
fi
if [[ -n "${CURBOS_OSRM_GRAPHS_DIR:-}" ]]; then
  graph_dir=$(realpath -e -- "$CURBOS_OSRM_GRAPHS_DIR")
  [[ -O "$graph_dir" && "$(stat -c '%a' "$graph_dir")" == 700 ]]
  if git -C "$graph_dir" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf 'Keep the local OSRM graphs outside Git.\n' >&2
    exit 1
  fi
  (cd "$graph_dir" && sha256sum --quiet --strict -c SHA256SUMS)
  export CURBOS_OSRM_GRAPH_ID=$(<"$graph_dir/graph.id")
  [[ "$CURBOS_OSRM_GRAPH_ID" =~ ^[a-f0-9]{64}$ ]]
  export CURBOS_OSRM_GRAPHS_DIR="$graph_dir"
  export CURBOS_OSRM_UID="$(id -u)" CURBOS_OSRM_GID="$(id -g)"
  compose+=(-f infra/private-osrm.compose.yaml)
fi
meter_dir=
unset CURBOS_METER_FRESH_SECONDS
if [[ -n "${CURBOS_PRIVATE_METER_INVENTORY:-}" ]]; then
  meter_dir=$(realpath -e -- "$CURBOS_PRIVATE_METER_INVENTORY")
  [[ -O "$meter_dir" && "$(stat -c '%a' "$meter_dir")" == 700 &&
    "${CURBOS_PRIVATE_METER_SHA256:-}" =~ ^[a-f0-9]{64}$ ]]
  if git -C "$meter_dir" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf 'Keep the meter source archive outside Git.\n' >&2
    exit 1
  fi
  export CURBOS_METER_WRITER_PASSWORD="$(openssl rand -hex 24)"
  export CURBOS_METER_FRESH_SECONDS="${CURBOS_PRIVATE_METER_FRESH_SECONDS:-300}"
  [[ "$CURBOS_METER_FRESH_SECONDS" =~ ^[1-9][0-9]{0,2}$ &&
     "$CURBOS_METER_FRESH_SECONDS" -ge 60 && "$CURBOS_METER_FRESH_SECONDS" -le 900 ]]
fi
scratch=$(mktemp -d /tmp/curbos-search.XXXXXXXX)
backend_pid=
frontend_pid=
meter_pid=
started=
cleanup() {
  trap '' INT TERM
  for pid in "$frontend_pid" "$backend_pid" "$meter_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
  done
  if [[ "$started" == 1 ]]; then "${compose[@]}" down --volumes >&2; fi
  if [[ -f "$scratch/private-search" ]]; then unlink "$scratch/private-search"; fi
  if [[ -f "$scratch/private-meter-worker" ]]; then unlink "$scratch/private-meter-worker"; fi
  if [[ -S "$scratch/api.sock" ]]; then unlink "$scratch/api.sock"; fi
  rmdir -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
(cd backend && go build -trimpath -o "$scratch/private-search" ./cmd/private-search)

if [[ -n "$meter_dir" ]]; then
  (cd backend && go build -trimpath -o "$scratch/private-meter-worker" ./cmd/private-meter-worker)
fi
started=1
"${compose[@]}" up -d --wait --wait-timeout 90 db >&2
endpoint=$("${compose[@]}" port db 5432)
[[ "$endpoint" =~ ^127[.]0[.]0[.]1:([0-9]+)$ ]]
export CURBOS_SEARCH_PORT="${BASH_REMATCH[1]}"
if [[ -n "${CURBOS_OSRM_GRAPHS_DIR:-}" ]]; then
  routing_origin() {
    local endpoint
    endpoint=$("${compose[@]}" port "$1" 5000)
    [[ "$endpoint" =~ ^127[.]0[.]0[.]1:[0-9]+$ ]] || return 1
    printf 'http://%s' "$endpoint"
  }
  if "${compose[@]}" up -d --wait --wait-timeout 60 osrm-car osrm-foot >&2 &&
    CURBOS_OSRM_CAR_ORIGIN=$(routing_origin osrm-car) &&
    CURBOS_OSRM_FOOT_ORIGIN=$(routing_origin osrm-foot); then
    export CURBOS_OSRM_CAR_ORIGIN CURBOS_OSRM_FOOT_ORIGIN
  else
    unset CURBOS_OSRM_GRAPH_ID CURBOS_OSRM_CAR_ORIGIN CURBOS_OSRM_FOOT_ORIGIN
    printf 'Local routing unavailable. Geographic search is available.\n' >&2
  fi
fi
# The newly generated project owns this database and volume. The runtime
# login can stage temporary rows only. Existing private and operational
# databases are never used by this launcher.
psql_private() {
  local env_args=(-e CURBOS_SEARCH_PASSWORD)
  if [[ -n "$meter_dir" ]]; then env_args+=(-e CURBOS_METER_WRITER_PASSWORD); fi
  "${compose[@]}" exec -T "${env_args[@]}" db sh -ec '
    PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -w -h 127.0.0.1 -U "$POSTGRES_USER" -v ON_ERROR_STOP=1 "$@"
  ' sh "$@"
}
psql_private -q -d curbos <<'SQL'
\getenv search_password CURBOS_SEARCH_PASSWORD
CREATE DATABASE curbos_private_search;
CREATE ROLE curbos_search LOGIN PASSWORD :'search_password';
REVOKE CONNECT, TEMPORARY ON DATABASE curbos_private_search FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE curbos_private_search TO curbos_search;
SQL
awk '/-- \+goose Down/{exit} {print}' db/migrations/00001_enable_postgis.sql |
  psql_private -q -d curbos_private_search
if [[ -n "$meter_dir" ]]; then
  COMPOSE_PROJECT_NAME="$project" bash db/goose.sh private-meter-up
  psql_private -q -d curbos_private_search <<'SQL'
\getenv meter_password CURBOS_METER_WRITER_PASSWORD
CREATE ROLE curbos_meter_writer LOGIN PASSWORD :'meter_password';
GRANT CONNECT, TEMPORARY ON DATABASE curbos_private_search TO curbos_meter_writer;
GRANT USAGE ON SCHEMA meter_feed TO curbos_meter_writer, curbos_search;
GRANT SELECT ON meter_feed.inventory, meter_feed.active_inventory, meter_feed.space, meter_feed.latest, meter_feed.provider_check TO curbos_search;
GRANT SELECT (inventory_sha256, joined_rows) ON meter_feed.poll TO curbos_search;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA meter_feed TO curbos_meter_writer;
GRANT UPDATE ON meter_feed.active_inventory, meter_feed.latest, meter_feed.provider_check TO curbos_meter_writer;
SQL
  env -u POSTGRES_PASSWORD -u CURBOS_SEARCH_PASSWORD "$scratch/private-meter-worker" \
    -inventory-dir "$meter_dir" -inventory-sha256 "$CURBOS_PRIVATE_METER_SHA256" \
    -poll-interval "${CURBOS_PRIVATE_METER_POLL_INTERVAL:-60s}" &
  meter_pid=$!
fi
env -u POSTGRES_PASSWORD -u CURBOS_METER_WRITER_PASSWORD -u CURBOS_LADOT_APP_TOKEN \
"$scratch/private-search" -corpus "$corpus" -snapshot "$digest" -socket "$scratch/api.sock" "$@" &
backend_pid=$!
for _ in {1..150}; do
  [[ ! -S "$scratch/api.sock" ]] || break
  kill -0 "$backend_pid" 2>/dev/null || break
  sleep 0.1
done
test -S "$scratch/api.sock"
CURBOS_PRIVATE_SEARCH_SOCKET="$scratch/api.sock" env -u POSTGRES_PASSWORD -u CURBOS_SEARCH_PASSWORD -u CURBOS_SEARCH_PORT \
  -u CURBOS_METER_WRITER_PASSWORD -u CURBOS_LADOT_APP_TOKEN -u CURBOS_OSRM_CAR_ORIGIN -u CURBOS_OSRM_FOOT_ORIGIN node apps/web/tools/private-preview.mjs &
frontend_pid=$!
wait -n "$frontend_pid" "$backend_pid"
