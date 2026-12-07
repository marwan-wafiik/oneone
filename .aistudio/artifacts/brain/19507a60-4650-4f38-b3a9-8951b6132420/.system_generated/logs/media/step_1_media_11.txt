<#
.SYNOPSIS
  Starts Smart City 360 (backend + frontend) after checking the environment.

.DESCRIPTION
  Works from PowerShell even if the user did not manually activate .venv first,
  resolves the virtual environment's python.exe directly (safe for paths with spaces),
  cleans up orphaned processes on partial failure, and validates .env cleanly.
  Fallback if ExecutionPolicy blocks .ps1: run  run_project.bat  or  .venv\Scripts\python.exe scripts\run_all.py
#>
param([switch]$NoBrowser)

$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot
Set-Location $ProjectRoot

$script:StartedProcesses = @()

function Fail($message) {
    foreach ($proc in $script:StartedProcesses) {
        if ($proc -and -not $proc.HasExited) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host ""
    Write-Host "ERROR: $message" -ForegroundColor Red
    exit 1
}

function Read-EnvValue($name, $default) {
    $line = Get-Content ".env" | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -First 1
    if ($line) {
        $raw = ($line -split "=", 2)[1]
        # Strip inline comments outside quotes and trim surrounding quotes/whitespace
        $raw = ($raw -replace "\s+#.*$", "").Trim().Trim('"').Trim("'")
        if ($raw) { return $raw }
    }
    return $default
}

function Test-PortInUse($hostAddr, $port) {
    $targetHost = if ($hostAddr -eq "0.0.0.0" -or [string]::IsNullOrWhiteSpace($hostAddr)) { "127.0.0.1" } else { $hostAddr }
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect($targetHost, [int]$port, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(400, $false)) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function Wait-ForUrl($url, $process, $seconds) {
    for ($i = 0; $i -lt $seconds; $i++) {
        if ($process.HasExited) { return $false }
        try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null; return $true } catch { Start-Sleep -Seconds 1 }
    }
    return $false
}

Write-Host "Smart City 360 - startup checks" -ForegroundColor Cyan

# 1. Resolve virtual environment python explicitly (safe for paths with spaces)
$VenvPython = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    if ($env:VIRTUAL_ENV -and (Test-Path (Join-Path $env:VIRTUAL_ENV "Scripts\python.exe"))) {
        $VenvPython = Join-Path $env:VIRTUAL_ENV "Scripts\python.exe"
    } else {
        Fail "Virtual environment not found at .venv\Scripts\python.exe. Create it first: python -m venv .venv"
    }
}
Write-Host "[OK] Python: $VenvPython"

# 2. Dependencies
& $VenvPython -c "import fastapi, uvicorn, PIL, sklearn, joblib, yaml, dotenv, requests, python_multipart" 2>$null
if ($LASTEXITCODE -ne 0) {
    & $VenvPython -c "import fastapi, uvicorn, PIL, sklearn, joblib, yaml, dotenv, requests, multipart" 2>$null
    if ($LASTEXITCODE -ne 0) { Fail "Missing packages. Run:  .venv\Scripts\pip install -r requirements.txt" }
}
Write-Host "[OK] Core dependencies installed"

# 3. Configuration
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "[OK] Created .env from .env.example"
} else {
    Write-Host "[OK] Configuration file .env found"
}
$BackendHost = Read-EnvValue "BACKEND_HOST" "127.0.0.1"
$BackendPort = Read-EnvValue "BACKEND_PORT" "8000"
$FrontendHost = Read-EnvValue "FRONTEND_HOST" "127.0.0.1"
$FrontendPort = Read-EnvValue "FRONTEND_PORT" "3000"

# 4. Database
& $VenvPython "scripts/init_db.py"
if ($LASTEXITCODE -ne 0) { Fail "Database setup failed. See the message above." }

# 5. Models (informational: missing models do not block startup)
& $VenvPython "scripts/check_models.py"

# 6. Ports
if (Test-PortInUse $BackendHost $BackendPort) { Fail "Backend port $BackendPort is already in use. Run .\stop_project.ps1 or change BACKEND_PORT in .env." }
if (Test-PortInUse $FrontendHost $FrontendPort) { Fail "Frontend port $FrontendPort is already in use. Run .\stop_project.ps1 or change FRONTEND_PORT in .env." }

# 7. Start services using the explicit venv python executable
New-Item -ItemType Directory -Force ".run" | Out-Null

$backend = Start-Process -FilePath $VenvPython `
    -ArgumentList "-m", "uvicorn", "app.backend.main:app", "--host", $BackendHost, "--port", $BackendPort `
    -PassThru -WorkingDirectory $ProjectRoot
$script:StartedProcesses += $backend
$backend.Id | Set-Content ".run\backend.pid"

$HealthHost = if ($BackendHost -eq "0.0.0.0") { "127.0.0.1" } else { $BackendHost }
if (-not (Wait-ForUrl "http://${HealthHost}:${BackendPort}/api/health" $backend 40)) {
    Fail "The backend did not become healthy. Read the backend window for the error."
}
Write-Host "[OK] Backend running"

$frontend = Start-Process -FilePath $VenvPython `
    -ArgumentList "scripts/serve_frontend.py" `
    -PassThru -WorkingDirectory $ProjectRoot
$script:StartedProcesses += $frontend
$frontend.Id | Set-Content ".run\frontend.pid"

$FeBrowserHost = if ($FrontendHost -eq "0.0.0.0") { "127.0.0.1" } else { $FrontendHost }
if (-not (Wait-ForUrl "http://${FeBrowserHost}:${FrontendPort}/" $frontend 20)) {
    Fail "The frontend did not start. Read the frontend window for the error."
}
Write-Host "[OK] Frontend running"

Write-Host ""
Write-Host "Smart City 360 is running:" -ForegroundColor Green
Write-Host "  App:      http://${FeBrowserHost}:$FrontendPort"
Write-Host "  API docs: http://${HealthHost}:${BackendPort}/docs"
Write-Host "  Stop with: .\stop_project.ps1  (or stop_project.bat)"
if (-not $NoBrowser) { Start-Process "http://${FeBrowserHost}:$FrontendPort" }
