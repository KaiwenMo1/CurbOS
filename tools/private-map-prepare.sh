#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 3 ]]; then
  printf 'Usage: bash tools/private-map-prepare.sh <verified OSRM graph directory> <open-geocode 1.1.1 executable> <new private map directory>\n' >&2
  exit 2
fi
graph_dir=$(realpath -e -- "$1")
geocoder=$(realpath -e -- "$2")
parent=$(realpath -e -- "$(dirname -- "$3")")
name=$(basename -- "$3")
[[ "$name" =~ ^[A-Za-z0-9_-]+$ && ! -e "$parent/$name" && ! -L "$parent/$name" ]]
[[ -O "$parent" && "$(stat -c '%a' "$parent")" == 700 ]]
if git -C "$parent" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  printf 'Keep maps and geocoder indexes outside Git.\n' >&2
  exit 1
fi
(cd "$graph_dir" && sha256sum --quiet --strict -c SHA256SUMS)
bbox=$(sed -n 's/^bounds=//p' "$graph_dir/recipe.txt")
[[ "$bbox" =~ ^-?[0-9]+(\.[0-9]+)?(,-?[0-9]+(\.[0-9]+)?){3}$ ]]
[[ -x "$geocoder" && -f "$geocoder" ]]

image='ghcr.io/systemed/tilemaker@sha256:71f65be841445a69bae9bbb1fd30cd2809686d705d3f47682508f8a33851d51c'
scratch=$(mktemp -d "$parent/.private-map.XXXXXXXX")
trap 'printf "Incomplete map preparation retained in %s\n" "$scratch" >&2' EXIT
docker run --rm --network none --user "$(id -u):$(id -g)" \
  -v "$graph_dir/area.osm.pbf:/data/area.osm.pbf:ro" -v "$scratch:/output" "$image" \
  /data/area.osm.pbf --output /output/basemap.pmtiles --bbox="$bbox" --threads 2
# The upstream builder verifies its versioned public parser training asset
# and may download it once during setup. Its source records come from this PBF.
"$geocoder" pack build --input "$graph_dir/area.osm.pbf" --pack "$scratch/geocoder" --memory-budget-mb 2048
(
  cd "$scratch"
  sha256sum basemap.pmtiles > BASEMAP_SHA256SUMS
  geocoder_sha=$(sha256sum < "$geocoder")
  printf 'source_graph=%s\nimage=%s\ngeocoder_sha256=%s\n' "$(<"$graph_dir/graph.id")" "$image" "${geocoder_sha%% *}" > recipe.txt
)
mv -T -n -- "$scratch" "$parent/$name"
test ! -e "$scratch"
trap - EXIT
printf 'Prepared private map at %s\n' "$parent/$name"
