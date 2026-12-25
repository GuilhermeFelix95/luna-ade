#!/bin/sh
# Builds the files of a release into dist/: scripts/dist.sh <version> <private key>
set -eu
cd "$(dirname "$0")/.."
version=$1 key=$2
base=https://github.com/GuilhermeFelix95/luna-ade/releases/download/v$version
wails=$(go env GOPATH)/bin/wails3
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "version must be X.Y.Z" >&2; exit 1; }
[ -s cmd/luna/updates.pub ] || { echo "cmd/luna/updates.pub is empty: run scripts/release-key.sh" >&2; exit 1; }

make deb RELEASE="$version" VERSION="$version"
rm -rf dist
mkdir -p dist/package
cp bin/luna.deb dist/luna_amd64.deb
# The update is the program alone; the install package also has the menu entry.
tar -czf dist/luna-linux-amd64.tar.gz -C bin luna
cp bin/luna packaging/dev.luna.app.desktop dist/package/
cp frontend/src/lib/pantera.svg dist/package/dev.luna.app.svg
tar -czf dist/luna-install-linux-amd64.tar.gz -C dist/package luna dev.luna.app.desktop dev.luna.app.svg
rm -rf dist/package
cp scripts/install.sh dist/

# Only the update goes in the manifest: it is what an installed Luna swaps in.
"$wails" updater manifest -version "$version" -key "$key" -url-prefix "$base/" \
  -output dist/update.json dist/luna-linux-amd64.tar.gz
# Fails when the secret key does not match the public one built into Luna.
"$wails" updater verify -manifest dist/update.json -publickey cmd/luna/updates.pub
(cd dist && sha256sum luna-linux-amd64.tar.gz luna-install-linux-amd64.tar.gz luna_amd64.deb install.sh > SHA256SUMS)
