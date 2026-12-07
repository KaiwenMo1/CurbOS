#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ $# -lt 3 || $# -gt 4 || ! "$2" =~ ^[0-9a-f]{64}$ ]]; then
  printf 'Usage: bash tools/private-osrm-prepare.sh <local OSM PBF> <recorded SHA-256> <new private graph directory> [west,south,east,north]\n' >&2
  exit 2
fi
pbf=$(realpath -e -- "$1")
expected=$2
parent=$(realpath -e -- "$(dirname -- "$3")")
name=$(basename -- "$3")
[[ "$name" =~ ^[A-Za-z0-9_-]+$ && ! -e "$parent/$name" && ! -L "$parent/$name" ]]
[[ -O "$parent" && "$(stat -c '%a' "$parent")" == 700 ]]
if git -C "$parent" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  printf 'Retain the graph outside Git.\n' >&2
  exit 1
fi
actual=$(sha256sum < "$pbf")
[[ "${actual%% *}" == "$expected" ]]
image='ghcr.io/project-osrm/osrm-backend:v6.0.0@sha256:729461bcc9ae9e6aafa92c0f93db9b060a32e85d5e72092c01ae4a4a9f1eb564'
# Downtown pilot plus an approach buffer. These are public extraction bounds.
bbox=${4:--118.2875,34.025,-118.2125,34.078}
[[ "$bbox" =~ ^-?[0-9]+(\.[0-9]+)?(,-?[0-9]+(\.[0-9]+)?){3}$ ]]
osmium=${CURBOS_OSMIUM:-osmium}
scratch=$(mktemp -d "$parent/.graph.XXXXXXXX")
trap 'printf "Incomplete graph retained in %s\n" "$scratch" >&2' EXIT
"$osmium" extract --strategy complete_ways --bbox "$bbox" --output "$scratch/area.osm.pbf" "$pbf"
crop=$(sha256sum < "$scratch/area.osm.pbf")
crop=${crop%% *}
run_osrm() {
  docker run --rm --network none --user "$(id -u):$(id -g)" -v "$scratch:/graphs" "$image" "$@"
}
{
  printf 'source_sha256=%s\ncrop_sha256=%s\nbounds=%s\nimage=%s\nalgorithm=mld\n' "$expected" "$crop" "$bbox" "$image"
  run_osrm sha256sum /opt/car.lua /opt/foot.lua
} > "$scratch/recipe.txt"
graph=$(sha256sum < "$scratch/recipe.txt")
graph=${graph%% *}
for profile in car foot; do
  mkdir "$scratch/$profile"
  cp "$scratch/area.osm.pbf" "$scratch/$profile/area.osm.pbf"
  run_osrm osrm-extract --threads 2 --profile "/opt/$profile.lua" --data_version "$graph-$profile" "/graphs/$profile/area.osm.pbf"
  run_osrm osrm-partition --threads 2 "/graphs/$profile/area.osrm"
  run_osrm osrm-customize --threads 2 "/graphs/$profile/area.osrm"
  unlink "$scratch/$profile/area.osm.pbf"
done
printf '%s\n' "$graph" > "$scratch/graph.id"
(
  cd "$scratch"
  sha256sum graph.id recipe.txt area.osm.pbf car/area.osrm* foot/area.osrm* > SHA256SUMS
)
mv -T -n -- "$scratch" "$parent/$name"
test ! -e "$scratch"
trap - EXIT
printf 'Prepared graph %s at %s\n' "$graph" "$parent/$name"
