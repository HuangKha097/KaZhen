[CmdletBinding()]
param(
    [string]$ModelDirectory = 'D:\KaZhen-LocalAI',
    [string]$LlamaServer,
    [ValidateRange(0, 99)] [int]$GpuLayers = 24
)

$ErrorActionPreference = 'Stop'
$repo = $PSScriptRoot
$composeArgs = @('--project-directory', $repo, '--file', (Join-Path $repo 'compose.yaml'),
    '--env-file', (Join-Path $repo 'apps/web/.env.local'))

function Get-ModelHealth([int]$Port) {
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 2
        return [int]$response.StatusCode
    } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return 0
    }
}

function Start-LocalModel([string]$Alias, [int]$Port, [string[]]$ModelArgs) {
    $health = Get-ModelHealth $Port
    if ($health -eq 200) {
        Write-Host "$Alias is already running on port $Port."
        return
    }

    $process = $null
    $stdout = Join-Path $logDirectory "$Alias.out.log"
    $stderr = Join-Path $logDirectory "$Alias.err.log"
    if ($health -eq 0) {
        $serverArgs = @('--alias', $Alias, '--host', '127.0.0.1', '--port', $Port, '--no-ui',
            '--api-key-file', ('"{0}"' -f $keyFile)) + $ModelArgs
        Write-Host "Starting $Alias on port $Port."
        $process = Start-Process -FilePath $server.FullName -WorkingDirectory $server.DirectoryName `
            -ArgumentList $serverArgs -WindowStyle Hidden -RedirectStandardOutput $stdout `
            -RedirectStandardError $stderr -PassThru
    }

    $deadline = [DateTime]::UtcNow.AddMinutes(3)
    try {
        do {
            if ($process -and $process.HasExited) {
                $exitCode = '0x{0:X8}' -f $process.ExitCode
                if ($exitCode -eq '0xC0E90002') {
                    throw "$Alias could not start ($exitCode). Windows Code Integrity blocked '$($server.FullName)' or one of its DLLs. See Event Viewer > Microsoft > Windows > CodeIntegrity > Operational, or pass an allowed llama-server.exe with -LlamaServer."
                }
                throw "$Alias exited ($exitCode). See $stderr and $stdout"
            }
            $health = Get-ModelHealth $Port
            if ($health -eq 200) { return }
            if ($health -ne 0 -and $health -ne 503) { throw "$Alias health check returned HTTP $health on port $Port." }
            Start-Sleep -Seconds 1
        } while ([DateTime]::UtcNow -lt $deadline)
        throw "$Alias did not become ready on port $Port. See $stderr"
    } catch {
        if ($process -and -not $process.HasExited) { $process.Kill() }
        throw
    }
}

docker compose @composeArgs config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose configuration could not be loaded.' }
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'This shell cannot access Docker Engine. Open Docker Desktop and check Docker access.' }

if (-not $LlamaServer) {
    $LlamaServer = @(
        (Join-Path $ModelDirectory 'llama-server.exe'),
        (Join-Path $repo 'tmp/kazhen-pdf-ai/vulkan-b11804/bin/llama-server.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (-not $LlamaServer) { $LlamaServer = (Get-Command llama-server.exe -ErrorAction SilentlyContinue).Source }
}
if (-not $LlamaServer) { throw 'llama-server.exe was not found. Pass its path with -LlamaServer.' }
$server = Get-Item -LiteralPath $LlamaServer
$qwen = (Get-Item -LiteralPath (Join-Path $ModelDirectory 'Qwen3.5-4B-Q4_K_M.gguf')).FullName
$ocr = (Get-Item -LiteralPath (Join-Path $ModelDirectory 'PaddleOCR-VL-1.6-GGUF.gguf')).FullName
$ocrProjector = (Get-Item -LiteralPath (Join-Path $ModelDirectory 'PaddleOCR-VL-1.6-GGUF-mmproj.gguf')).FullName
$keyFile = (Get-Item -LiteralPath (Join-Path $ModelDirectory 'pdf-review.local-key')).FullName

$logDirectory = Join-Path $repo 'tmp/kazhen-local-ai'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
try {
    $startupLock = [IO.File]::Open((Join-Path $logDirectory 'startup.lock'), 'OpenOrCreate', 'Write', 'None')
} catch [IO.IOException] {
    throw 'Could not lock local startup. Check whether another copy of start-local.ps1 is running.'
}

try {
    Start-LocalModel -Alias 'qwen3.5-4b' -Port 8091 -ModelArgs @('-m', ('"{0}"' -f $qwen),
        '-ngl', $GpuLayers, '-c', '8192', '-np', '1', '-t', '6', '--reasoning', 'auto')
    Start-LocalModel -Alias 'paddleocr-vl' -Port 8092 -ModelArgs @('-m', ('"{0}"' -f $ocr),
        '--mmproj', ('"{0}"' -f $ocrProjector), '-ngl', '0', '-c', '4096', '-np', '1', '-t', '4')

    docker compose @composeArgs up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose could not start KaZhen.' }

    $checkModels = @'
for (const kind of ['AI', 'OCR']) {
    const prefix = 'PDF_REVIEW_' + kind + '_';
    const base = process.env[prefix + 'BASE_URL'];
    const model = process.env[prefix + 'MODEL'];
    const key = process.env[prefix + 'API_KEY'];
    try {
        if (!base || !model) throw new Error('missing model configuration');
        const url = new URL(base);
        url.pathname = url.pathname.replace(/\/+$/, '') + '/models';
        const response = await fetch(url, {
            headers: key ? { authorization: 'Bearer ' + key } : {},
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw new Error('model server returned HTTP ' + response.status);
        const catalog = await response.json();
        if (!catalog.data?.some(item => item.id === model)) throw new Error('configured model is missing');
        console.log(kind + ': ' + model + ' is reachable from the API container.');
    } catch (error) {
        console.error(kind + ': ' + error.message);
        process.exitCode = 1;
    }
}
'@
    docker compose @composeArgs exec -T api node --input-type=module -e $checkModels
    if ($LASTEXITCODE -ne 0) { throw 'KaZhen started, but the API container could not verify both AI models. Check apps/api/.env.docker.local.' }
    Write-Host 'KaZhen started. Open http://localhost:3000.'
} finally {
    $startupLock.Dispose()
}
