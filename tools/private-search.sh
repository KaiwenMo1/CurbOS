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
scratch=$(mktemp -d /tmp/curbos-search.XXXXXXXX)
project="curbos-private-search-$(openssl rand -hex 8)"
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_SEARCH_PASSWORD="$(openssl rand -hex 24)"
export CURBOS_DB_PORT=0 COMPOSE_DISABLE_ENV_FILE=1
unset COMPOSE_ENV_FILES PGSERVICE PGSERVICEFILE PGOPTIONS
compose=(docker compose -f compose.yaml --project-name "$project")
backend_pid=
frontend_pid=
started=
cleanup() {
  trap '' INT TERM
  for pid in "$frontend_pid" "$backend_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
  done
  if [[ "$started" == 1 ]]; then "${compose[@]}" down --volumes >&2; fi
  if [[ -f "$scratch/private-search" ]]; then unlink "$scratch/private-search"; fi
  if [[ -S "$scratch/api.sock" ]]; then unlink "$scratch/api.sock"; fi
  rmdir -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
(cd backend && go build -trimpath -o "$scratch/private-search" ./cmd/private-search)

started=1
"${compose[@]}" up -d --wait --wait-timeout 90 db >&2
endpoint=$("${compose[@]}" port db 5432)
[[ "$endpoint" =~ ^127[.]0[.]0[.]1:([0-9]+)$ ]]
export CURBOS_SEARCH_PORT="${BASH_REMATCH[1]}"
# The newly generated project owns this database and volume. The runtime
# login can stage temporary rows only. Existing private and operational
# databases are never used by this launcher.
psql_private() {
  "${compose[@]}" exec -T -e CURBOS_SEARCH_PASSWORD db sh -ec '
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
"$scratch/private-search" -corpus "$corpus" -snapshot "$digest" -socket "$scratch/api.sock" "$@" &
backend_pid=$!
for _ in {1..150}; do
  [[ ! -S "$scratch/api.sock" ]] || break
  kill -0 "$backend_pid" 2>/dev/null || break
  sleep 0.1
done
test -S "$scratch/api.sock"
CURBOS_PRIVATE_SEARCH_SOCKET="$scratch/api.sock" env -u POSTGRES_PASSWORD -u CURBOS_SEARCH_PASSWORD -u CURBOS_SEARCH_PORT node apps/web/tools/private-preview.mjs &
frontend_pid=$!
wait -n "$frontend_pid" "$backend_pid"
