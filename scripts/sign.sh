#!/bin/sh
# Signs what installed copies download and lists the checksums, over the files
# already in dist/: scripts/sign.sh <version> <private key>
set -eu
cd "$(dirname "$0")/.."
version=$1 key=$2
base=https://github.com/GuilhermeFelix95/luna-ade/releases/download/v$version
wails=$(go env GOPATH)/bin/wails3

# Only the updates go in the manifest: they are what an installed Luna swaps in.
"$wails" updater manifest -version "$version" -key "$key" -url-prefix "$base/" -output dist/update.json \
  dist/luna-linux-amd64.tar.gz dist/luna-beta-windows-amd64.zip dist/luna-beta-darwin-arm64.zip dist/luna-beta-darwin-amd64.zip
# Fails when the secret key does not match the public one built into Luna.
"$wails" updater verify -manifest dist/update.json -publickey cmd/luna/updates.pub
(cd dist && sha256sum -- *.tar.gz *.zip *.deb *.exe install.sh > SHA256SUMS)
