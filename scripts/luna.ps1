# Abre o Luna ADE (desktop/Electron) em modo desenvolvimento.
# Uso: luna [--clean | --no-build | -force | --force]
param(
    [switch]$Clean,
    [switch]$NoBuild,
    [switch]$Force,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'

# Recarrega o PATH do Windows para enxergar binarios recem-instalados (ex: cloudflared) no mesmo terminal.
$machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($machinePath -or $userPath) {
    $env:PATH = @($machinePath, $userPath) -join ';'
}

$repo = Split-Path -Parent $PSScriptRoot

foreach ($arg in $ExtraArgs) {
    switch ($arg) {
        '--clean' { $Clean = $true }
        '--no-build' { $NoBuild = $true }
        '--force' { $Force = $true }
        '-force' { $Force = $true }
        default {
            Write-Host "Argumento desconhecido: $arg (use --clean, --no-build ou -force)" -ForegroundColor Yellow
            exit 1
        }
    }
}

if ($Force) {
    $escapedRepo = [regex]::Escape($repo)
    $targets = Get-CimInstance Win32_Process | Where-Object {
        $_.ProcessId -ne $PID -and
        ($_.Name -match '^(node|electron)\.exe$') -and
        ($_.CommandLine -match "$escapedRepo|6788|8081|supervisor-entrypoint|dev-runner")
    }
    $stopped = 0
    foreach ($proc in $targets) {
        Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
        $stopped++
    }
    $pidFile = Join-Path $repo 'packages\desktop\.dev\luna-home\luna.pid'
    if (Test-Path $pidFile) {
        Remove-Item -Path $pidFile -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Processos do Luna encerrados ($stopped)." -ForegroundColor Green
    exit 0
}

if (-not (Test-Path (Join-Path $repo 'node_modules'))) {
    Write-Host "node_modules ausente. Rode 'npm ci' em $repo antes de usar 'luna'." -ForegroundColor Yellow
    exit 1
}

Push-Location $repo
try {
    if ($NoBuild) {
        Write-Host "Pulando checagem de build (--no-build)..." -ForegroundColor DarkGray
    } elseif ($Clean) {
        node "$repo\scripts\ensure-dev-build.mjs" --clean
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } else {
        node "$repo\scripts\ensure-dev-build.mjs"
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    & "$repo\packages\desktop\scripts\dev.ps1"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    Pop-Location
}
