#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
config=${CURBOS_PRIVATE_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/curbos/private-dev.env}
if [[ ! -f "$config" || -L "$config" || ! -O "$config" || "$(stat -c '%a' "$config")" != 600 ]] ||
   git -C "$(dirname -- "$config")" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  printf 'Configure the authorized private data workspace first. See apps/web/PRIVATE_PREVIEW.md. For a clean-checkout trial, run make demo.\n' >&2
  exit 2
fi
source "$config"
osmium=${CURBOS_OSMIUM:-osmium}
command -v "$osmium" >/dev/null || { printf 'Install osmium-tool or point CURBOS_OSMIUM to a local executable.\n' >&2; exit 2; }
graph=${CURBOS_OSRM_GRAPHS_DIR:?Select your approved graph and its retained OSM extract}
read -r pin _ < <(awk '$2=="area.osm.pbf" { print }' "$graph/SHA256SUMS")
[[ "$pin" =~ ^[a-f0-9]{64}$ ]]
as_of=${CURBOS_OSM_SOURCE_AS_OF:-}
if [[ -z "$as_of" ]] && grep -qx 'source_sha256=e469db294144fa8bfd039a49cd0cff36d39e85b081b280ff806f91721af27e85' "$graph/recipe.txt"; then
  as_of=2026-12-05T00:00:00Z
fi
if [[ -z "$as_of" ]]; then
  as_of=$("$osmium" fileinfo -g header.option.osmosis_replication_timestamp "$graph/area.osm.pbf")
fi
: "${as_of:?Supply the recorded replication time once as CURBOS_OSM_SOURCE_AS_OF}"
root="$config.osm-data"
[[ ! -L "$root" && ! -L "$config.osm" ]]
mkdir -p -m 700 "$root"
[[ -O "$root" && "$(stat -c '%a' "$root")" == 700 ]]
next=$(mktemp -d "$root/.build.XXXXXXXX")
trap 'if [[ -f "$next/overlay.json" ]]; then unlink "$next/overlay.json"; fi; if [[ -f "$next/env" ]]; then unlink "$next/env"; fi; rmdir "$next"' EXIT
python3 tools/prepare-private-osm.py "$graph/area.osm.pbf" "$pin" "$as_of" "$next/overlay.json"
read -r digest _ < <(sha256sum "$next/overlay.json")
artifact="$root/$digest.json"
if ! ln "$next/overlay.json" "$artifact" 2>/dev/null; then
  [[ -O "$artifact" && ! -L "$artifact" ]]
  printf '%s  %s\n' "$digest" "$artifact" | sha256sum --quiet -c
fi
printf 'CURBOS_PRIVATE_OSM=%q\nCURBOS_PRIVATE_OSM_SHA256=%q\n' "$artifact" "$digest" >"$next/env"
mv -T "$next/env" "$config.osm"
printf 'Private OpenStreetMap discovery is ready. Run make private-dev.\n'
