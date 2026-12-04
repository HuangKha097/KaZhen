[CmdletBinding()]
param(
    [switch]$Logs,
    [string]$ModelDirectory
)

$ErrorActionPreference = 'Stop'
$repo = $PSScriptRoot
$composeArgs = @('--project-directory', $repo, '--env-file', (Join-Path $repo 'apps/web/.env.local'),
    '--file', (Join-Path $repo 'compose.yaml'), '--file', (Join-Path $repo 'compose.ai.yaml'))

if ($Logs) {
    docker compose @composeArgs logs --tail 30 --timestamps
    if ($LASTEXITCODE -ne 0) { throw 'Could not read KaZhen logs.' }
    return
}

$logDirectory = Join-Path $repo 'tmp/kazhen-local'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$startupLog = Join-Path $logDirectory 'startup.log'
try {
    $startupLock = [IO.File]::Open((Join-Path $logDirectory 'startup.lock'), 'OpenOrCreate', 'Write', 'None')
} catch [IO.IOException] {
    throw 'Another KaZhen startup is already in progress.'
}

$previousModelDirectory = $env:KAZHEN_MODEL_DIRECTORY
try {
    if ($ModelDirectory) {
        $env:KAZHEN_MODEL_DIRECTORY = (Resolve-Path -LiteralPath $ModelDirectory).Path.Replace('\', '/')
    }

    Write-Host 'Starting KaZhen (Web, API, AI Service, Qwen, PaddleOCR)...'
    docker compose @composeArgs --progress plain up --detach --build --wait --wait-timeout 240 > $startupLog 2>&1
    if ($LASTEXITCODE -ne 0) {
        docker compose @composeArgs ps --all
        throw "KaZhen is not ready. Check $startupLog or run .\start-local.ps1 -Logs."
    }
    Write-Host 'KaZhen is ready at http://localhost:3000'
} finally {
    $env:KAZHEN_MODEL_DIRECTORY = $previousModelDirectory
    $startupLock.Dispose()
}
