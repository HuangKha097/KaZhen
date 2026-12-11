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
    $modelRoot = if ($env:KAZHEN_MODEL_DIRECTORY) { $env:KAZHEN_MODEL_DIRECTORY } else { 'D:/KaZhen-LocalAI' }
    foreach ($modelFile in @('Qwen3.5-4B-Q4_K_M.gguf', 'Qwen3.5-4B-mmproj-F16.gguf', 'PaddleOCR-VL-1.6-GGUF.gguf', 'PaddleOCR-VL-1.6-GGUF-mmproj.gguf')) {
        if (-not (Test-Path -LiteralPath (Join-Path $modelRoot $modelFile) -PathType Leaf)) {
            throw "Missing local AI model file: $modelFile in $modelRoot. See README.md."
        }
    }

    Write-Host 'Starting KaZhen (Web, API, AI Service, Qwen, PaddleOCR)...'
    $docker = (Get-Command docker -CommandType Application | Select-Object -First 1).Source
    $composeExitCode = & {
        # Compose sends build progress to stderr, which Windows PowerShell 5.1 treats as errors when redirected.
        if ($PSVersionTable.PSVersion -lt [version]'7.2') { $ErrorActionPreference = 'Continue' }
        $PSNativeCommandUseErrorActionPreference = $false
        & $docker compose @composeArgs --progress plain up --detach --build --wait --wait-timeout 240 2>&1 |
            ForEach-Object { $_.ToString() } |
            Out-File -LiteralPath $startupLog -Encoding utf8 -ErrorAction Stop
        $LASTEXITCODE
    }
    if ($composeExitCode -ne 0) {
        try {
            & $docker compose @composeArgs ps --all
        } finally {
            throw "KaZhen is not ready. Check $startupLog or run .\start-local.ps1 -Logs."
        }
    }
    Write-Host 'KaZhen is ready at http://localhost:3000'
} finally {
    $env:KAZHEN_MODEL_DIRECTORY = $previousModelDirectory
    $startupLock.Dispose()
}
