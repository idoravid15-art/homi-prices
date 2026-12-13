#!/usr/bin/env bash
# A clone of what is published (main) into the folder given, read by the build
# for what it keeps and by prices-publish.sh to check nothing went missing.
# A clone that will not come fails the job, so a bad minute on the network
# publishes nothing rather than a main without the chains it could not read.
# Only when main does not exist yet (the first run) does it go on empty.
#   scripts/prices-published.sh was
dir="$1"
url="https://github.com/${GITHUB_REPOSITORY:-idoravid15-art/homi-prices}.git"
for i in 1 2 3; do
  git clone -q --depth 1 -b main "$url" "$dir" && exit 0
  rm -rf "$dir"; sleep $((10 * i))
done
rc=0; git ls-remote --exit-code --heads "$url" main >/dev/null || rc=$?
if [ "$rc" -eq 2 ]; then echo "main does not exist yet; starting empty"; mkdir -p "$dir"; exit 0; fi
echo "could not read what is published; publishing nothing"; exit 1
