#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
for tool in go node npm docker; do
  command -v "$tool" >/dev/null || { printf 'Install %s using the developer prerequisites in README.md.\n' "$tool" >&2; exit 2; }
done
docker compose version >/dev/null
docker info >/dev/null 2>&1 || { printf 'Start your local Docker engine.\n' >&2; exit 2; }
[[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" == unix://* && -z "${DOCKER_HOST:-}" ]] ||
  { printf 'Select a local Docker Unix socket with a Docker context.\n' >&2; exit 2; }
if [[ ! -x apps/web/node_modules/.bin/vite ]]; then
  npm --prefix apps/web ci
fi

umask 077
scratch=$(mktemp -d)
trap 'unlink "$scratch/corpus.json" 2>/dev/null || true; rmdir "$scratch"' EXIT
install -m 600 tests/fixtures/parking-demo.json "$scratch/corpus.json"
read -r digest _ < <(sha256sum "$scratch/corpus.json")
unset CURBOS_PRIVATE_CORPUS CURBOS_PRIVATE_MAP_DIR CURBOS_PRIVATE_BASEMAP CURBOS_PRIVATE_GEOCODER CURBOS_GEOCODER_ORIGIN
unset CURBOS_PRIVATE_WORKSPACE_DIR CURBOS_PRIVATE_METER_INVENTORY CURBOS_PRIVATE_METER_SHA256
unset CURBOS_PRIVATE_OSM CURBOS_PRIVATE_OSM_SHA256 CURBOS_PRIVATE_METER_DISPLAY_MINUTES CURBOS_LADOT_APP_TOKEN
unset CURBOS_PRIVATE_PPD CURBOS_PRIVATE_PPD_SHA256
unset CURBOS_OSRM_GRAPH_ID CURBOS_OSRM_GRAPHS_DIR CURBOS_OSRM_CAR_ORIGIN CURBOS_OSRM_FOOT_ORIGIN
export CURBOS_SYNTHETIC_DEMO=1
unset CURBOS_PRIVATE_WEB_PORT
bash tools/private-search.sh "$scratch/corpus.json" "$digest"
