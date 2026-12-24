#!/bin/bash
# Puts the home reader on a Mac: once a day it reads Carrefour's public price
# files, which answer only from Israel, and sends them to this repository.
#   curl -fsSL https://raw.githubusercontent.com/idoravid15-art/homi-prices/build/home/install.sh | bash
# No administrator password. Everything is in ~/.homi-prices, plus one file in
# ~/Library/LaunchAgents; home/uninstall.sh takes both away. The key it makes
# opens this one repository and nothing else of the account.
set -eu
DIR="$HOME/.homi-prices"
REPO=idoravid15-art/homi-prices
LABEL=com.homi-prices.home
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
NODE_VERSION=v22.21.1
stop() { echo; echo "✗ $*"; exit 1; }

# One function, read whole before it runs: the script comes through a pipe, and
# a command inside it that reads its input would swallow the rest
main() {
[ "$(uname)" = Darwin ] || stop "ההתקנה הזאת היא ל־Mac"
xcode-select -p >/dev/null 2>&1 || { xcode-select --install >/dev/null 2>&1 || true; stop "חסר git. נפתח חלון התקנה של Apple: לאשר, לחכות שיסתיים, ולהריץ שוב את אותה פקודה"; }

echo "1/5 בודק שהאתר של קרפור נפתח מהמחשב הזה"
page="$(curl -fsS -m 60 https://prices.carrefour.co.il/ || true)"
case "$page" in *"const files"*) ;; *) stop "האתר של קרפור לא נפתח מכאן. לבדוק שאין VPN פעיל ושהחיבור ישראלי, ולהריץ שוב. לא הותקן כלום";; esac

mkdir -p "$DIR"; chmod 700 "$DIR"
echo "2/5 מוריד את Node, לתיקייה של הכלי בלבד"
if [ "$("$DIR/node/bin/node" -v 2>/dev/null || true)" != "$NODE_VERSION" ]; then
  case "$(uname -m)" in arm64) arch=arm64;; *) arch=x64;; esac
  name="node-$NODE_VERSION-darwin-$arch"
  tmp="$(mktemp -d)"
  curl -fsS -o "$tmp/$name.tar.gz" "https://nodejs.org/dist/$NODE_VERSION/$name.tar.gz"
  curl -fsS -o "$tmp/sums" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
  (cd "$tmp" && grep " $name.tar.gz\$" sums | shasum -a 256 -c - >/dev/null) || stop "הקובץ של Node לא ירד שלם. להריץ שוב"
  tar -xzf "$tmp/$name.tar.gz" -C "$tmp"
  rm -rf "$DIR/node"; mv "$tmp/$name" "$DIR/node"; rm -rf "$tmp"
fi

echo "3/5 מוריד את הקוד"
[ -d "$DIR/code/.git" ] || git clone -q --depth 1 -b build "https://github.com/$REPO.git" "$DIR/code"
cat > "$DIR/run.sh" <<RUN
#!/bin/bash
# Started every hour by launchd. Takes the newest code, then reads what is due.
export HOMI_DIR="$DIR"
cd "$DIR/code" && git fetch -q --depth 1 origin build && git reset -q --hard FETCH_HEAD
[ "\$(wc -c < "$DIR/log" 2>/dev/null || echo 0)" -lt 1000000 ] || : > "$DIR/log"
exec caffeinate -i /bin/bash "$DIR/code/home/update.sh" "\$@"
RUN
chmod +x "$DIR/run.sh"
(cd "$DIR/code" && git fetch -q --depth 1 origin build && git reset -q --hard FETCH_HEAD)

echo "4/5 מפתח לשליחה, לריפו הזה בלבד"
# GitHub's own list of its keys, over https: what the push checks it is talking to
curl -fsS https://api.github.com/meta | "$DIR/node/bin/node" -e '
  let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
    for (const k of JSON.parse(s).ssh_keys) console.log("github.com " + k); });' > "$DIR/known_hosts" || true
[ -s "$DIR/known_hosts" ] || stop "GitHub לא ענה. להריץ שוב בעוד כמה דקות"
[ -f "$DIR/key" ] || ssh-keygen -q -t ed25519 -N '' -C homi-prices-home -f "$DIR/key"
can_push() {
  GIT_SSH_COMMAND="ssh -i '$DIR/key' -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o UserKnownHostsFile='$DIR/known_hosts' -o StrictHostKeyChecking=yes -o ConnectTimeout=20" \
    git -C "$DIR/code" push -q --dry-run "git@github.com:$REPO.git" HEAD:refs/heads/home-check 2>"$DIR/key.log"
}
until can_push; do
  [ -z "${asked:-}" ] || { echo; echo "   עוד לא. מה ש־GitHub ענה:"; tail -2 "$DIR/key.log"; }
  asked=1
  pbcopy < "$DIR/key.pub" || true
  echo
  echo "   המפתח הועתק. בדף שנפתח: מדביקים אותו ב־Key, כותבים שם כלשהו ב־Title,"
  echo "   מסמנים Allow write access, ולוחצים Add key. ואז חוזרים לכאן."
  echo; cat "$DIR/key.pub"; echo
  open "https://github.com/$REPO/settings/keys/new" || true
  # run by a program and not from a window: nobody to press Enter
  ( : < /dev/tty ) 2>/dev/null || stop "ממתין למפתח. אחרי Add key בדף שנפתח, להריץ שוב את אותה פקודה, והיא תמשיך מכאן"
  printf "   הוספתם? Enter לבדיקה, Ctrl+C ליציאה: "
  read -r _ < /dev/tty
done

echo "5/5 קורא את קרפור בפעם הראשונה. זה יכול לקחת כמה דקות"
"$DIR/run.sh" now 2>&1 | tee -a "$DIR/log"
[ "${PIPESTATUS[0]}" = 0 ] || stop "הקריאה הראשונה לא הצליחה. מה שכתוב למעלה מסביר למה. אפשר להריץ שוב את אותה פקודה"

mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/run.sh</string></array>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/log</string>
  <key>StandardErrorPath</key><string>$DIR/log</string>
</dict></plist>
XML
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo; echo "✓ מותקן. המחשב יקרא את קרפור פעם ביום, כשהוא דלוק ומחובר."
}
main < /dev/null
