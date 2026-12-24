#!/bin/bash
# Reads the chains that answer only from Israel, on a computer at home, and
# pushes them to the repository's `home` branch. The build on GitHub takes them
# from there (scripts/from-home.mjs). Started every hour by launchd through
# run.sh, and does nothing when the day's prices were already read.
#   home/update.sh            what the hourly start runs
#   home/update.sh now        reads again, whatever was read already
# HOMI_DIR is the folder install.sh made: node/, key, known_hosts, was/ (the last reading).
set -u
DIR="${HOMI_DIR:?}"
CODE="$(cd "$(dirname "$0")/.." && pwd)"
NODE="${HOMI_NODE:-$DIR/node/bin/node}"
REPO="${HOMI_PUSH:-git@github.com:idoravid15-art/homi-prices.git}"
CHAIN=carrefour
say() { echo "$(date '+%F %T') $*"; }

# Read in full today: nothing to do. Read in part (Carrefour's files come
# branch by branch through the morning): again after three hours.
if [ "${1:-}" != now ] && [ -f "$DIR/was/index.json" ]; then
  "$NODE" --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const [file, code, key] = process.argv.slice(1);
    const { doneToday } = await import(pathToFileURL(code + "/scripts/branches.mjs"));
    const e = JSON.parse(readFileSync(file, "utf8")).chains.find(c => c.key === key);
    process.exit(doneToday(e, Date.now()) || (e && Date.now() - Date.parse(e.at) < 3 * 36e5) ? 0 : 1);
  ' "$DIR/was/index.json" "$CODE" "$CHAIN" && exit 0
fi

OUT="$DIR/out"
rm -rf "$OUT"
say "reading $CHAIN"
mkdir -p "$DIR/was"
"$NODE" --max-old-space-size=4096 "$CODE/scripts/prices.mjs" build "$OUT" --only "$CHAIN" --was "$DIR/was" --all 1 --minutes 40 || { say "the build failed"; exit 1; }
rm -rf "$OUT/codes"          # every chain's, and only the build on GitHub has them all

# Read now, and not carried over from the last time?
"$NODE" -e '
  const i = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const e = i.chains.find(c => c.key === process.argv[2]);
  process.exit(e && e.at === i.built ? 0 : 1);
' "$OUT/index.json" "$CHAIN" || { say "nothing read; trying again in an hour"; exit 1; }

push() (
  cd "$OUT" || exit 1
  rm -rf .git
  git init -q && git checkout -q -b home || exit 1
  git add . && git -c user.name=basket-prices -c user.email=actions@users.noreply.github.com -c commit.gpgsign=false commit -q -m "prices read at home $(date -u +%F)" || exit 1
  git push -q -f "$REPO" home
)
export GIT_SSH_COMMAND="ssh -i '$DIR/key' -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o UserKnownHostsFile='$DIR/known_hosts' -o StrictHostKeyChecking=yes -o ConnectTimeout=20"
push || { say "the push failed; trying again in an hour"; exit 1; }
rm -rf "$OUT/.git" "$DIR/was"
mv "$OUT" "$DIR/was"         # only now: a reading that did not go out is not done
say "sent"
