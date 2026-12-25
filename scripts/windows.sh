#!/bin/sh
# Builds the Windows beta into dist/ (Linux, needs nsis): scripts/windows.sh <version>
# The frontend must be built already.
set -eu
cd "$(dirname "$0")/.."
version=$1
wails=$(go env GOPATH)/bin/wails3
syso=cmd/luna/rsrc_windows_amd64.syso
work=$(mktemp -d)
trap 'rm -rf "$work" "$syso"' EXIT
mkdir -p dist

"$wails" generate icons -input packaging/appicon.png -windowsfilename "$work/icon.ico" -macfilename "$work/icons.icns"
printf '{"fixed":{"file_version":"%s"},"info":{"0000":{"ProductName":"Luna","ProductVersion":"%s","FileDescription":"Luna"}}}' \
  "$version" "$version" > "$work/info.json"
"$wails" generate syso -arch amd64 -icon "$work/icon.ico" -manifest packaging/windows/luna.exe.manifest \
  -info "$work/info.json" -out "$syso"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -tags production -trimpath -buildvcs=false \
  -ldflags="-w -s -H windowsgui -X main.version=$version" -o "$work/luna.exe" ./cmd/luna

(cd "$work" && zip -q "$OLDPWD/dist/luna-beta-windows-amd64.zip" luna.exe)
makensis -V2 -DVERSION="$version" -DEXE="$work/luna.exe" -DOUT="$PWD/dist/luna-beta-setup-windows-amd64.exe" \
  packaging/windows/installer.nsi
