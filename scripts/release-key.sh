#!/bin/sh
# Run once by the maintainer: creates the key releases are signed with. The
# private half stays on this computer and in a GitHub secret; keep a backup,
# without it no installed copy can be updated again.
set -eu
cd "$(dirname "$0")/.."
repo=GuilhermeFelix95/luna-ade
dir=${XDG_CONFIG_HOME:-$HOME/.config}/luna-release
wails=$(go env GOPATH)/bin/wails3
[ ! -e "$dir/updater.key" ] || { echo "There is already a key in $dir. Nothing done." >&2; exit 1; }
umask 077
mkdir -p "$dir"
"$wails" updater genkey -out "$dir/updater.key" >/dev/null
gh secret set UPDATE_KEY --env release -R "$repo" < "$dir/updater.key"
cat "$dir/updater.key.pub" > cmd/luna/updates.pub
echo "Private key: $dir/updater.key  (make a backup)"
echo "Public key written to cmd/luna/updates.pub  (commit it)"
