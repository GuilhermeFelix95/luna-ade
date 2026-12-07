#!/usr/bin/env bash

default_dev_luna_root() {
  git rev-parse --show-toplevel 2>/dev/null || pwd
}

seed_worktree_luna_home() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  node "$script_dir/seed-dev-home.mjs" "${LUNA_DEV_SEED_HOME:-$HOME/.luna}" "$1"
}

configure_dev_daemon_config() {
  if [ -z "${LUNA_LISTEN:-}" ]; then
    return
  fi

  mkdir -p "$LUNA_HOME"
  node -e '
const fs = require("fs");
const [path, listen] = [process.argv[1], process.argv[2]];
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path, "utf8")); } catch {}
cfg.version = cfg.version || 1;
cfg.daemon = cfg.daemon || {};
cfg.daemon.listen = listen;
cfg.daemon.cors = cfg.daemon.cors || {};
cfg.daemon.cors.allowedOrigins = ["*"];
fs.writeFileSync(path, JSON.stringify(cfg, null, 2));
' "$LUNA_HOME/config.json" "$LUNA_LISTEN"
}

resolve_dev_daemon_endpoint() {
  if [ -n "${LUNA_DEV_DAEMON_ENDPOINT:-}" ]; then
    echo "$LUNA_DEV_DAEMON_ENDPOINT"
    return
  fi

  case "${LUNA_LISTEN:-127.0.0.1:6768}" in
    0.0.0.0:*) echo "localhost:${LUNA_LISTEN#0.0.0.0:}" ;;
    127.0.0.1:*) echo "localhost:${LUNA_LISTEN#127.0.0.1:}" ;;
    *) echo "$LUNA_LISTEN" ;;
  esac
}

configure_dev_luna_home() {
  if [ -n "${LUNA_HOME:-}" ]; then
    export LUNA_HOME
    if [ -n "${LUNA_DEV_SEED_HOME:-}" ]; then
      seed_worktree_luna_home "$LUNA_HOME"
    fi
    mkdir -p "$LUNA_HOME"
    if [ "${LUNA_DEV_MANAGED_HOME:-0}" = "1" ] || [ -n "${LUNA_DEV_SEED_HOME:-}" ]; then
      configure_dev_daemon_config
    fi
    return
  fi

  export LUNA_HOME
  local dev_root
  dev_root="${LUNA_DEV_ROOT:-$(default_dev_luna_root)}"
  LUNA_HOME="$dev_root/.dev/luna-home"
  export LUNA_DEV_MANAGED_HOME=1

  if [ -n "${LUNA_DEV_SEED_HOME:-}" ]; then
    seed_worktree_luna_home "$LUNA_HOME"
  fi

  mkdir -p "$LUNA_HOME"
  configure_dev_daemon_config
}

configure_dev_command_env() {
  if [ -z "${LUNA_LISTEN:-}" ]; then
    if [ -n "${LUNA_SERVICE_DAEMON_PORT:-}" ]; then
      export LUNA_LISTEN="0.0.0.0:${LUNA_SERVICE_DAEMON_PORT}"
    else
      export LUNA_LISTEN="127.0.0.1:6768"
    fi
  fi

  configure_dev_luna_home
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  if [ "$#" -gt 0 ]; then
    configure_dev_command_env
    exec "$@"
  fi

  configure_dev_luna_home
fi
