#!/bin/sh
# Installs the newest Luna for this user, where it can update itself.
# curl -fsSL https://github.com/GuilhermeFelix95/luna-ade/releases/latest/download/install.sh | sh
set -eu

main() {
  release=https://github.com/GuilhermeFelix95/luna-ade/releases/latest/download
  package=luna-install-linux-amd64.tar.gz
  [ "$(uname -s)-$(uname -m)" = Linux-x86_64 ] || { echo "Luna: only Linux x86_64 for now." >&2; exit 1; }

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL --proto '=https' -o "$tmp/$package" "$release/$package"
  curl -fsSL --proto '=https' -o "$tmp/SHA256SUMS" "$release/SHA256SUMS"
  (cd "$tmp" && grep " $package\$" SHA256SUMS | sha256sum -c - >/dev/null)
  tar -xzf "$tmp/$package" -C "$tmp"

  data=${XDG_DATA_HOME:-$HOME/.local/share}
  bin=$HOME/.local/bin/luna
  install -Dm755 "$tmp/luna" "$bin"
  install -Dm644 "$tmp/dev.luna.app.svg" "$data/icons/hicolor/scalable/apps/dev.luna.app.svg"
  # The desktop only looks for new icons when the theme folder changes.
  touch "$data/icons/hicolor"
  mkdir -p "$data/applications"
  sed "s|^Exec=.*|Exec=\"$bin\"|" "$tmp/dev.luna.app.desktop" > "$data/applications/dev.luna.app.desktop"

  echo "Luna installed in $bin"
  if ldd "$bin" | grep -q 'not found'; then
    echo "Missing libraries. On Debian or Ubuntu: sudo apt install libgtk-4-1 libwebkitgtk-6.0-4"
  fi
}

# Wrapped so that a download cut in half runs nothing.
main
