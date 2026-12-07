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
workspace=${CURBOS_PRIVATE_WORKSPACE_DIR:-}
if [[ -n "$workspace" ]]; then
  [[ -n "${CURBOS_PRIVATE_METER_INVENTORY:-}" ]]
  docker_host=${DOCKER_HOST:-}
  if [[ -n "${DOCKER_CONTEXT:-}" || -z "$docker_host" ]]; then
    docker_host=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
  fi
  [[ "$docker_host" == unix://* ]]
  if [[ ! -e "$workspace" ]]; then mkdir -m 700 -- "$workspace"; fi
  [[ ! -L "$workspace" && -d "$workspace" && -O "$workspace" && "$(stat -c '%a' "$workspace")" == 700 ]]
  workspace=$(realpath -e -- "$workspace")
  if git -C "$workspace" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf 'Keep the persistent private workspace outside Git.\n' >&2
    exit 1
  fi
  [[ ! -L "$workspace" && ! -L "$workspace/launcher.lock" ]]
  exec {workspace_lock}>>"$workspace/launcher.lock"
  if ! flock -n "$workspace_lock"; then
    printf 'This private workspace is already running.\n' >&2
    exit 1
  fi
  identity="$workspace/database-identity"
  if [[ ! -e "$identity" && ! -L "$identity" ]]; then
    identity_tmp=$(mktemp "$workspace/.identity.XXXXXXXX")
    printf '%s\n' "$project" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" >"$identity_tmp"
    mv -- "$identity_tmp" "$identity"
  fi
  [[ ! -L "$identity" && -f "$identity" && -O "$identity" && "$(stat -c '%a' "$identity")" == 600 ]]
  mapfile -t db_identity < "$identity"
  [[ "${#db_identity[@]}" == 4 && "${db_identity[0]}" =~ ^curbos-private-search-[0-9a-f]{16}$ &&
     "${db_identity[1]}" =~ ^[0-9a-f]{48}$ && "${db_identity[2]}" =~ ^[0-9a-f]{48}$ &&
     "${db_identity[3]}" =~ ^[0-9a-f]{48}$ ]]
  project=${db_identity[0]}
  export POSTGRES_PASSWORD="${db_identity[1]}" CURBOS_SEARCH_PASSWORD="${db_identity[2]}"
  export CURBOS_METER_WRITER_PASSWORD="${db_identity[3]}"
  unset db_identity
else
  export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
  export CURBOS_SEARCH_PASSWORD="$(openssl rand -hex 24)"
  if [[ -n "${CURBOS_PRIVATE_METER_INVENTORY:-}" ]]; then
    export CURBOS_METER_WRITER_PASSWORD="$(openssl rand -hex 24)"
  fi
fi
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
  if [[ "$started" == 1 ]]; then
    if [[ -n "$workspace" ]]; then
      "${compose[@]}" down >&2
    else
      "${compose[@]}" down --volumes >&2
    fi
  fi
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
# The isolated private project owns this database and volume. The runtime
# login can stage temporary rows only. The ordinary operational database is
# outside this Compose project.
psql_private() {
  local env_args=(-e CURBOS_SEARCH_PASSWORD)
  if [[ -n "$meter_dir" ]]; then env_args+=(-e CURBOS_METER_WRITER_PASSWORD); fi
  "${compose[@]}" exec -T "${env_args[@]}" db sh -ec '
    PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -w -h 127.0.0.1 -U "$POSTGRES_USER" -v ON_ERROR_STOP=1 "$@"
  ' sh "$@"
}
psql_private -q -d curbos <<'SQL'
\getenv search_password CURBOS_SEARCH_PASSWORD
SELECT 'CREATE DATABASE curbos_private_search'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'curbos_private_search') \gexec
SELECT format('CREATE ROLE curbos_search LOGIN PASSWORD %L', :'search_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'curbos_search') \gexec
REVOKE CONNECT, TEMPORARY ON DATABASE curbos_private_search FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE curbos_private_search TO curbos_search;
SQL
psql_private -q -d curbos_private_search -c 'CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public'
if [[ -n "$meter_dir" ]]; then
  COMPOSE_PROJECT_NAME="$project" bash db/goose.sh private-meter-up
  psql_private -q -d curbos_private_search <<'SQL'
\getenv meter_password CURBOS_METER_WRITER_PASSWORD
SELECT format('CREATE ROLE curbos_meter_writer LOGIN PASSWORD %L', :'meter_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'curbos_meter_writer') \gexec
GRANT CONNECT, TEMPORARY ON DATABASE curbos_private_search TO curbos_meter_writer;
GRANT USAGE ON SCHEMA meter_feed TO curbos_meter_writer, curbos_search;
GRANT SELECT ON meter_feed.inventory, meter_feed.active_inventory, meter_feed.space, meter_feed.latest, meter_feed.provider_check TO curbos_search;
GRANT SELECT (inventory_sha256, joined_rows) ON meter_feed.poll TO curbos_search;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA meter_feed TO curbos_meter_writer;
GRANT UPDATE ON meter_feed.active_inventory, meter_feed.latest, meter_feed.provider_check TO curbos_meter_writer;
SQL
  if [[ -n "$workspace" ]]; then
    # A new worker must validate and activate the pinned inventory. Its first
    # live check supplies provider status. Previously imported observations stay.
    psql_private -q -d curbos_private_search <<'SQL'
BEGIN;
DELETE FROM meter_feed.provider_check;
DELETE FROM meter_feed.active_inventory;
COMMIT;
SQL
  fi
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
