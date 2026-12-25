#!/bin/sh
# Builds the macOS beta into dist/ (on a Mac): scripts/darwin.sh <version>
# The frontend must be built already. Signed ad hoc: there is no Apple account.
set -eu
cd "$(dirname "$0")/.."
version=$1
wails=$(go env GOPATH)/bin/wails3
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p dist
"$wails" generate icons -input packaging/appicon.png -windowsfilename "$work/icon.ico" -macfilename "$work/icons.icns"

for arch in arm64 amd64; do
  app=$work/$arch/Luna.app
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  CGO_ENABLED=1 GOOS=darwin GOARCH=$arch MACOSX_DEPLOYMENT_TARGET=12.0 \
    CGO_CFLAGS=-mmacosx-version-min=12.0 CGO_LDFLAGS=-mmacosx-version-min=12.0 \
    go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -X main.version=$version" \
    -o "$app/Contents/MacOS/luna" ./cmd/luna
  sed "s/@VERSION@/$version/" packaging/darwin/Info.plist > "$app/Contents/Info.plist"
  cp "$work/icons.icns" "$app/Contents/Resources/"
  codesign --force --deep --sign - "$app"
  ditto -c -k --keepParent "$app" "dist/luna-beta-darwin-$arch.zip"
done
