#!/usr/bin/env bash
# Android Maestro harness for the workspace-creation redirect crash.
#
# Starts from a clean app state, connects the Android app to the local daemon,
# opens a prepared git project, creates a workspace through the UI, and captures
# adb logcat around the redirect window.
#
# This harness is deliberately stronger than "composer is visible": it selects
# a model, taps Create, asserts the workspace header, asserts the New Workspace
# route is gone, and fails if logcat contains the Android Fabric view-parent
# crash signature.
#
# Usage:
#   bash apps/ui/maestro/test-workspace-create-android-crash.sh
#
# Optional environment:
#   LUNA_MAESTRO_APP_ID=sh.luna.debug
#   LUNA_MAESTRO_DIRECT_ENDPOINT=127.0.0.1:6767
#   LUNA_MAESTRO_DAEMON_WS_URL=ws://127.0.0.1:6767/ws
#   LUNA_MAESTRO_PROJECT_PATH=/path/to/git/repo
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
FLOW_TEMPLATE="$REPO_ROOT/apps/ui/maestro/workspace-create-android-crash.yaml"
FLOW_TEMPLATE_DIR="$REPO_ROOT/apps/ui/maestro"
OUT_DIR="/tmp/luna-workspace-create-android-$(date +%s)"
CLIENT_EXPORTS="$REPO_ROOT/core/client/dist/daemon-client.js"

export LUNA_MAESTRO_APP_ID="${LUNA_MAESTRO_APP_ID:-sh.luna.debug}"
export LUNA_MAESTRO_DIRECT_ENDPOINT="${LUNA_MAESTRO_DIRECT_ENDPOINT:-127.0.0.1:6767}"
export LUNA_MAESTRO_DAEMON_WS_URL="${LUNA_MAESTRO_DAEMON_WS_URL:-ws://127.0.0.1:6767/ws}"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

require_command adb
require_command git
require_command maestro
require_command node
require_command perl

render_flow() {
  local source="$1"
  local target="$2"
  mkdir -p "$(dirname "$target")"
  perl -0pe '
    s/\$\{LUNA_MAESTRO_APP_ID\}/$ENV{LUNA_MAESTRO_APP_ID}/g;
    s/\$\{LUNA_MAESTRO_DIRECT_ENDPOINT\}/$ENV{LUNA_MAESTRO_DIRECT_ENDPOINT}/g;
    s/\$\{LUNA_MAESTRO_PROJECT_NAME\}/$ENV{LUNA_MAESTRO_PROJECT_NAME}/g;
  ' "$source" > "$target"
}

render_flow_tree() {
  mkdir -p "$OUT_DIR/flows"
  render_flow "$FLOW_TEMPLATE" "$FLOW"
  for source in "$FLOW_TEMPLATE_DIR"/flows/*.yaml; do
    render_flow "$source" "$OUT_DIR/flows/$(basename "$source")"
  done
}

if [ ! -f "$CLIENT_EXPORTS" ]; then
  echo "Missing client build artifact: $CLIENT_EXPORTS" >&2
  echo "Run: npm run build:client" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

if [ -z "${LUNA_MAESTRO_PROJECT_PATH:-}" ]; then
  PROJECT_PARENT="$(mktemp -d /tmp/luna-maestro-project-XXXXXX)"
  PROJECT_BASENAME="aaa-workspace-create-android-$(basename "$PROJECT_PARENT")"
  export LUNA_MAESTRO_PROJECT_PATH="$PROJECT_PARENT/$PROJECT_BASENAME"
  mkdir -p "$LUNA_MAESTRO_PROJECT_PATH"
  git -C "$LUNA_MAESTRO_PROJECT_PATH" init >/dev/null
  git -C "$LUNA_MAESTRO_PROJECT_PATH" checkout -b main >/dev/null 2>&1 || true
  git -C "$LUNA_MAESTRO_PROJECT_PATH" config user.name "Luna Maestro"
  git -C "$LUNA_MAESTRO_PROJECT_PATH" config user.email "maestro@getluna.local"
  printf "# Workspace create Android repro\n" > "$LUNA_MAESTRO_PROJECT_PATH/README.md"
  git -C "$LUNA_MAESTRO_PROJECT_PATH" add README.md
  git -C "$LUNA_MAESTRO_PROJECT_PATH" commit -m "Initial commit" >/dev/null
else
  PROJECT_PARENT=""
fi

export LUNA_MAESTRO_PROJECT_NAME="${LUNA_MAESTRO_PROJECT_NAME:-$(basename "$LUNA_MAESTRO_PROJECT_PATH")}"

echo "=== Workspace Create Android Crash Harness ==="
echo "Output dir: $OUT_DIR"
echo "App id: $LUNA_MAESTRO_APP_ID"
echo "Android direct endpoint: $LUNA_MAESTRO_DIRECT_ENDPOINT"
echo "Daemon websocket: $LUNA_MAESTRO_DAEMON_WS_URL"
echo "Project: $LUNA_MAESTRO_PROJECT_PATH"
echo "Project name: $LUNA_MAESTRO_PROJECT_NAME"

FLOW="$OUT_DIR/workspace-create-android-crash.rendered.yaml"
render_flow_tree
echo "Rendered flow: $FLOW"

echo ""
echo "Preparing Android port reverse..."
adb reverse tcp:6767 tcp:6767 >/dev/null

echo ""
echo "Opening project in daemon..."
REPO_ROOT="$REPO_ROOT" node --input-type=module <<'NODE'
import { pathToFileURL } from "node:url";
import WebSocket from "ws";

const repoRoot = process.env.REPO_ROOT;
const projectPath = process.env.LUNA_MAESTRO_PROJECT_PATH;
const daemonUrl = process.env.LUNA_MAESTRO_DAEMON_WS_URL;
if (!repoRoot || !projectPath || !daemonUrl) {
  throw new Error("Missing required environment for daemon project setup.");
}

const moduleUrl = pathToFileURL(`${repoRoot}/core/client/dist/daemon-client.js`).href;
const { DaemonClient } = await import(moduleUrl);
const client = new DaemonClient({
  url: daemonUrl,
  clientId: `maestro-workspace-create-${Date.now()}`,
  clientType: "cli",
  webSocketFactory: (url, options) => new WebSocket(url, { headers: options?.headers }),
});

try {
  await client.connect();
  const payload = await client.openProject(projectPath);
  if (payload.error || !payload.workspace) {
    throw new Error(payload.error ?? "openProject returned no workspace");
  }
  console.log(
    JSON.stringify({
      workspaceId: payload.workspace.id,
      projectId: payload.workspace.projectId,
      projectDisplayName: payload.workspace.projectDisplayName,
    }),
  );
} finally {
  await client.close().catch(() => undefined);
}
NODE

LOGCAT_PID=""
cleanup() {
  if [ -n "$LOGCAT_PID" ]; then
    kill "$LOGCAT_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo ""
echo "Capturing Android logcat..."
adb logcat -c || true
adb logcat -v time > "$OUT_DIR/logcat.txt" &
LOGCAT_PID="$!"

echo "Running Maestro flow..."
set +e
(cd "$OUT_DIR" && maestro test "$FLOW") 2>&1 | tee "$OUT_DIR/maestro.log"
MAESTRO_STATUS=${PIPESTATUS[0]}
set -e

cleanup
LOGCAT_PID=""

if [ "$MAESTRO_STATUS" -ne 0 ]; then
  adb exec-out screencap -p > "$OUT_DIR/failure-state.png" 2>/dev/null || true
  echo ""
  echo "Maestro failed. Artifacts: $OUT_DIR" >&2
  exit "$MAESTRO_STATUS"
fi

if grep -E "failed to insert view|specified child already has a parent" "$OUT_DIR/logcat.txt" >/dev/null; then
  adb exec-out screencap -p > "$OUT_DIR/failure-state.png" 2>/dev/null || true
  echo ""
  echo "Android native view crash signature found in logcat. Artifacts: $OUT_DIR" >&2
  grep -n -E "failed to insert view|specified child already has a parent" "$OUT_DIR/logcat.txt" >&2 || true
  exit 1
fi

echo ""
echo "PASS: workspace creation flow completed without the Android view-parent crash signature."
echo "Artifacts: $OUT_DIR"
