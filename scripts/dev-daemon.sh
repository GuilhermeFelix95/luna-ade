#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$SCRIPT_DIR/../node_modules/.bin:$PATH"

source "$SCRIPT_DIR/dev-home.sh"

export LUNA_LISTEN="${LUNA_LISTEN:-127.0.0.1:6768}"
configure_dev_luna_home

if [ -z "${LUNA_LOCAL_MODELS_DIR}" ]; then
  export LUNA_LOCAL_MODELS_DIR="$HOME/.luna/models/local-speech"
  mkdir -p "$LUNA_LOCAL_MODELS_DIR"
fi

echo "══════════════════════════════════════════════════════"
echo "  Luna Dev Daemon"
echo "══════════════════════════════════════════════════════"
echo "  Home:    ${LUNA_HOME}"
echo "  Models:  ${LUNA_LOCAL_MODELS_DIR}"
echo "  Listen:  ${LUNA_LISTEN}"
echo "══════════════════════════════════════════════════════"

export LUNA_CORS_ORIGINS="${LUNA_CORS_ORIGINS:-*}"
export LUNA_NODE_INSPECT="${LUNA_NODE_INSPECT:---inspect=0}"

if [ "${LUNA_SKIP_DEV_SERVER_BUILD:-0}" = "1" ]; then
  exec npm run dev:server:watch
fi

exec sh -c 'npm run build:server-deps && npm run dev:server:watch'
