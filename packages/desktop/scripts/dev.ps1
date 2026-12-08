$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopDir = (Resolve-Path "$ScriptDir\..").Path
$AppDir = (Resolve-Path "$DesktopDir\..\..\apps\ui").Path
$RootDir = (Resolve-Path "$DesktopDir\..\..").Path
$env:PATH = "$RootDir\node_modules\.bin;$DesktopDir\node_modules\.bin;$AppDir\node_modules\.bin;$env:PATH"
$env:APP_VARIANT = "development"
$env:LUNA_WEB_PLATFORM = "electron"
$env:EXPO_NO_TELEMETRY = "1"
$env:ELECTRON_DISABLE_SECURITY_WARNINGS = "true"

# Prefer Metro's stable default port so dev browser storage keeps the same
# localhost origin across restarts. Fall back only when earlier ports are busy.
$env:EXPO_PORT = (node -e "
const net = require('node:net');
const ports = [8081, 8082, 8083, 8084, 8085];
const isListening = (port, host) => new Promise((resolve) => {
  const sock = net.connect({ port, host });
  sock.once('connect', () => { sock.destroy(); resolve(true); });
  sock.once('error', () => resolve(false));
});
const canBind = (port) => new Promise((resolve) => {
  const srv = net.createServer();
  srv.once('error', () => resolve(false));
  srv.once('listening', () => srv.close(() => resolve(true)));
  srv.listen({ port, host: '127.0.0.1', exclusive: true });
});
const check = async (port) => {
  if (await isListening(port, '127.0.0.1')) return false;
  if (await isListening(port, '::1')) return false;
  return canBind(port);
};
(async () => {
  for (const port of ports) {
    if (await check(port)) { process.stdout.write(String(port)); return; }
  }
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1', () => {
    const { port } = srv.address();
    srv.close(() => process.stdout.write(String(port)));
  });
})();
").Trim()

# Set EXPO_DEV_URL in the environment so Electron inherits it
$env:EXPO_DEV_URL = "http://localhost:$($env:EXPO_PORT)"

$env:LUNA_DEV_ROOT = $RootDir
$env:LUNA_DEV_RUNTIME_FALLBACK_ROOT = $RootDir
$DevRuntime = node "$ScriptDir\dev-runtime.mjs" | ConvertFrom-Json
$env:LUNA_ELECTRON_FLAGS = $DevRuntime.electronFlags
$env:LUNA_ELECTRON_USER_DATA_DIR = $DevRuntime.userDataDir
Remove-Item Env:\LUNA_DEV_RUNTIME_FALLBACK_ROOT -ErrorAction SilentlyContinue

# Allow any origin in dev so Electron on random ports works.
# SECURITY: wildcard CORS is unsafe in production — only acceptable here because
# the daemon binds to localhost and this script is never used for production.
$env:LUNA_CORS_ORIGINS = "*"

# Fully isolate the dev instance from a production Luna install so `npm run dev`
# works while the installed app is open. Without this the dev build loses the
# Electron single-instance lock to the installed app and quits, and ends up
# pointed at the production daemon, whose CORS allowlist rejects the Metro origin.
# The dev instance IGNORES a user-level LUNA_HOME (it usually points at the
# installed app's ~/.luna, which would connect dev to the production daemon).
# To point dev at another home on purpose, set LUNA_DEV_HOME. Only the
# script-managed home gets its daemon config seeded below, so we never rewrite a
# production config.
$DevStateDir = "$DesktopDir\.dev"
if ($env:LUNA_HOME -and -not $env:LUNA_DEV_HOME) {
    Write-Host "  (ignoring LUNA_HOME=$($env:LUNA_HOME); set LUNA_DEV_HOME to override)"
}
if (-not $env:LUNA_DEV_HOME) {
    $env:LUNA_HOME = "$DevStateDir\luna-home"
    $LunaHomeManaged = $true
} else {
    $env:LUNA_HOME = $env:LUNA_DEV_HOME
    $LunaHomeManaged = $false
}
New-Item -ItemType Directory -Force -Path $env:LUNA_HOME, $env:LUNA_ELECTRON_USER_DATA_DIR | Out-Null

$DevDaemonPort = if ($env:LUNA_DEV_DAEMON_PORT) { $env:LUNA_DEV_DAEMON_PORT } else { "6788" }
if (-not $env:LUNA_LISTEN) { $env:LUNA_LISTEN = "127.0.0.1:$DevDaemonPort" }

# Seed the isolated daemon config. The desktop daemon-manager decides whether a
# daemon is already running by reading `daemon.listen` from this config.json
# (it does NOT honor the LUNA_LISTEN env var) and probing that address. Without
# this it reads the default 6767, finds a production daemon there, and connects
# the dev app to prod — whose CORS allowlist then rejects the Metro origin. Pin
# the dev port + wildcard CORS in the file so the dev app starts its OWN daemon.
# ONLY seed the script-managed home: never rewrite a user-supplied LUNA_HOME
# (that could clobber a production config.json with the dev port + wildcard CORS).
if ($LunaHomeManaged) {
    $env:TMP_CFG_PATH = "$($env:LUNA_HOME)/config.json"
    $env:TMP_CFG_PORT = $DevDaemonPort
    node -e "
const fs = require('node:fs');
const path = process.env.TMP_CFG_PATH;
const port = process.env.TMP_CFG_PORT;
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path, 'utf8')); } catch {}
cfg.version = cfg.version || 1;
cfg.daemon = cfg.daemon || {};
cfg.daemon.listen = '127.0.0.1:' + port;
cfg.daemon.cors = cfg.daemon.cors || {};
cfg.daemon.cors.allowedOrigins = ['*'];
fs.writeFileSync(path, JSON.stringify(cfg, null, 2));
"
    Remove-Item Env:\TMP_CFG_PATH -ErrorAction SilentlyContinue
    Remove-Item Env:\TMP_CFG_PORT -ErrorAction SilentlyContinue
} else {
    Write-Host "  (custom LUNA_DEV_HOME - leaving its config.json untouched)"
}

Write-Host @"
======================================================
  Luna Desktop Dev (Windows)
======================================================
  Metro:      http://localhost:$($env:EXPO_PORT)
  Daemon:     $($env:LUNA_LISTEN) (isolated)
  LUNA_HOME: $($env:LUNA_HOME)
  userData:   $($env:LUNA_ELECTRON_USER_DATA_DIR)
======================================================
"@

# Launch Metro + Electron watcher in parallel; watch-electron waits for Metro's
# port only when spawning Electron so TypeScript compilation overlaps Metro boot.
Push-Location $DesktopDir
try {
    concurrently `
        --kill-others `
        --names "metro,electron" `
        --prefix-colors "magenta,cyan" `
        "cd ..\..\apps\ui && expo start --port $($env:EXPO_PORT)" `
        "node scripts/watch-electron.mjs"
} finally {
    Pop-Location
}
