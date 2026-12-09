#!/usr/bin/env bash
# Where the OpenStreetMap extract comes from. Sourced by setup-overpass.sh and
# setup-valhalla.sh, so both are built from the same place.
#
# New South Wales, whole: the State, with its border towns on both sides (the
# extracts are cut a little outside the border, so Tweed Heads' catchment
# reaches into Coolangatta and Queanbeyan's into the ACT, as on the ground).
# About 300 MB as .osm.pbf.
#
# Two publishers, asked in turn, because a server with no shell cannot be told
# by hand to try the other one. openstreetmap.fr is first: its extract is the
# one the builds were tried with. Geofabrik's is the same data cut by its own
# polygon.
#
#   OSM_EXTRACT_URLS="url1 url2"   to name others (space-separated)
OSM_EXTRACT_URLS="${OSM_EXTRACT_URLS:-https://download.openstreetmap.fr/extracts/oceania/australia/new_south_wales-latest.osm.pbf https://download.geofabrik.de/australia-oceania/australia/new-south-wales-latest.osm.pbf}"

# What the whole-State extract covers, south,west,north,east: the mainland, by
# the border's own extremes (Cape Howe to Point Danger, the SA border to Cape
# Byron) and not by the file's own box, which reaches out to Lord Howe Island.
# A window outside it is not asked of the local Overpass. A box is not the
# State's shape: it takes in northern Victoria and a strip of Queensland,
# which the extract does not hold beyond a few kilometres over the border
# (Bendigo is empty in it). The sites drawn here are in NSW, and their windows
# reach the towns across the border, which it does hold.
OSM_EXTRACT_NSW_BOX='-37.51,140.99,-28.15,153.65'

# The smallest a whole-State extract can honestly be. A publisher's error page,
# or a download cut short, is a few kilobytes or a part of the file; either
# built from would replace a working database with an empty one.
OSM_EXTRACT_MIN_BYTES="${OSM_EXTRACT_MIN_BYTES:-150000000}"

# The first of the publishers that answers for its file, on stdout; nothing,
# and a non-zero status, when none does.
osm_extract_url() {
  local url
  for url in $OSM_EXTRACT_URLS; do
    if curl -sfIL --max-time 30 "$url" >/dev/null 2>&1; then
      printf '%s\n' "$url"
      return 0
    fi
  done
  return 1
}

# Download the extract to $1, from whichever publisher gives a whole one.
# Written beside its destination and moved over it only when it is whole, so
# a file already there is never replaced by a part of one.
osm_extract_fetch() {
  local dest="$1" url size
  for url in $OSM_EXTRACT_URLS; do
    rm -f "$dest.part"
    if curl -sfL --retry 3 --retry-delay 10 --max-time 3600 -o "$dest.part" "$url"; then
      size=$(stat -c %s "$dest.part" 2>/dev/null || echo 0)
      if [ "$size" -ge "$OSM_EXTRACT_MIN_BYTES" ]; then
        mv -f "$dest.part" "$dest"
        printf '%s\n' "$url"
        return 0
      fi
      echo "extract from $url is only $size bytes: not believed" >&2
    else
      echo "extract not had from $url" >&2
    fi
  done
  rm -f "$dest.part"
  return 1
}
