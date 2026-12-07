<# Stops the backend and frontend processes recorded by run_project.ps1. #>
$ProjectRoot = $PSScriptRoot
foreach ($name in @("backend", "frontend")) {
    $pidFile = Join-Path $ProjectRoot ".run\$name.pid"
    if (-not (Test-Path $pidFile)) { Write-Host "No $name process recorded."; continue }
    $raw = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    $parsedId = 0
    if (-not [int]::TryParse(($raw -as [string]).Trim(), [ref]$parsedId)) {
        Write-Host "Invalid PID in $pidFile; removing stale file."
        Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
        continue
    }
    $process = Get-Process -Id $parsedId -ErrorAction SilentlyContinue
    if ($process -and $process.ProcessName -like "python*") {
        Stop-Process -Id $parsedId -Force
        Write-Host "Stopped $name (PID $parsedId)."
    } elseif ($process) {
        Write-Host "Skipping PID $parsedId (process '$($process.ProcessName)' is not Python)."
    } else {
        Write-Host "$name was not running."
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
