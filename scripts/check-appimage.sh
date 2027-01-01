#!/usr/bin/env bash
set -euo pipefail

root=${1:?Pass the extracted AppImage directory}
test -s "$root/usr/bin/tinyvoice"
versions=$(
  find "$root/usr" -type f \( -name tinyvoice -o -name '*.so' -o -name '*.so.[0-9]*' \) \
    -exec readelf --version-info {} + |
    grep -Eo 'GLIBC_[0-9]+(\.[0-9]+)+' |
    sort -Vu
)
highest=$(tail -n 1 <<< "$versions")
echo "Highest glibc version in TinyVoice and bundled libraries: $highest"
if [[ $(printf '%s\n' "$highest" GLIBC_2.35 | sort -V | tail -n 1) != GLIBC_2.35 ]]; then
  echo "AppImage requires a newer glibc than Ubuntu 22.04 provides." >&2
  exit 1
fi
