#!/usr/bin/env bash
# How big what is published is, and the biggest file a phone would download
# of each kind (gzip, as raw.githubusercontent.com sends it).
cd "$1" || exit 0
echo "all: $(du -sm --exclude=.git . | cut -f1) MB, $(find . -type f -not -path './.git/*' | wc -l) files"
biggest() { local f; f=$(find . -type f -path "$2" -printf '%s %p\n' | sort -rn | head -1 | cut -d' ' -f2); [ -n "$f" ] && echo "$1: $f, $(gzip -c "$f" | wc -c) bytes to download"; }
biggest catalog './catalog-*'
biggest offers './deals-*'
biggest branch './stores/*'
biggest codes './codes/*'
for d in stores/*/; do [ -d "$d" ] && echo "$d $(ls "$d" | wc -l) branches, $(du -sm "$d" | cut -f1) MB"; done
exit 0
