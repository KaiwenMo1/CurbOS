#!/usr/bin/env bash
set -euo pipefail
set +x
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
config=${CURBOS_PRIVATE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/curbos/private-dev.env}
if [[ ! -f "$config" || -L "$config" || ! -O "$config" || "$(stat -c '%a' "$config")" != 600 ]] ||
   git -C "$(dirname -- "$config")" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  printf 'Create the owner-only private launcher configuration outside Git. See apps/web/PRIVATE_PREVIEW.md.\n' >&2
  exit 2
fi
set -a
source "$config"
if [[ -z "${CURBOS_PRIVATE_OSM:-}" && -e "$config.osm" ]]; then
  [[ -f "$config.osm" && ! -L "$config.osm" && -O "$config.osm" && "$(stat -c '%a' "$config.osm")" == 600 ]]
  source "$config.osm"
fi
if [[ -z "${CURBOS_PRIVATE_PPD:-}" && -e "$config.ppd" ]]; then
  [[ -f "$config.ppd" && ! -L "$config.ppd" && -O "$config.ppd" && "$(stat -c '%a' "$config.ppd")" == 600 ]]
  source "$config.ppd"
fi
set +a
if [[ -n "${CURBOS_BETA_ORIGIN:-}" ]]; then
  [[ -z "${CURBOS_PRIVATE_CORPUS:-}${CURBOS_PRIVATE_WORKSPACE_DIR:-}${CURBOS_PRIVATE_METER_INVENTORY:-}${CURBOS_PRIVATE_PPD:-}" ]]
  : "${CURBOS_PRIVATE_OSM:?Configure a pinned OSM overlay}"
  : "${CURBOS_PRIVATE_MAP_DIR:?Configure the verified map}"
  : "${CURBOS_OSRM_GRAPHS_DIR:?Configure both verified graphs}"
  export CURBOS_GEOCODER_ORIGIN="${CURBOS_GEOCODER_ORIGIN:-http://127.0.0.1:2327}"
  export CURBOS_PRIVATE_WEB_PORT="${CURBOS_PRIVATE_WEB_PORT:-4177}"
  exec bash tools/private-search.sh --osm-beta "${CURBOS_PRIVATE_OSM_SHA256:?Supply its recorded digest}"
fi
: "${CURBOS_PRIVATE_WORKSPACE_DIR:?Select your existing persistent workspace}"
: "${CURBOS_PRIVATE_METER_INVENTORY:?Select your approved inventory}"
export CURBOS_GEOCODER_ORIGIN="${CURBOS_GEOCODER_ORIGIN:-http://127.0.0.1:2322}"
export CURBOS_PRIVATE_WEB_PORT="${CURBOS_PRIVATE_WEB_PORT:-4174}"
exec bash tools/private-search.sh "${CURBOS_PRIVATE_CORPUS:?Select your approved corpus}" "${CURBOS_PRIVATE_CORPUS_SHA256:?Supply its recorded digest}"
