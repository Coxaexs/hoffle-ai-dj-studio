# Hoffle AI DJ Studio — Windows PowerShell Launcher
# Usage: .\hoffle-dj.ps1 [-Web | -Headless] [-Port 8742]

param(
    [switch]$Web,
    [switch]$Headless,
    [int]$Port = 8742
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = Join-Path $Root ".venv\Scripts\python.exe"

if (-not (Test-Path $Python)) {
    Write-Host "Python virtual environment not found. Running install.ps1 first..." -ForegroundColor Yellow
    & (Join-Path $Root "install.ps1")
}

$env:PYTHONUTF8 = "1"
$env:HOFFLE_PORT = "$Port"

$Mode = "desktop"
if ($Web) { $Mode = "web" }
elseif ($Headless) { $Mode = "headless" }

if ($Mode -eq "desktop") {
    $ElectronDir = Join-Path $Root "desktop\node_modules\electron"
    if (Test-Path $ElectronDir) {
        & npm --prefix (Join-Path $Root "desktop") start
        exit $LASTEXITCODE
    }
    Write-Host "Electron desktop shell not installed; starting in browser mode (-Web)." -ForegroundColor Yellow
    $Mode = "web"
}

if ($Mode -eq "web") {
    Start-Job -ScriptBlock {
        param($Url)
        Start-Sleep -Seconds 2
        Start-Process $Url
    } -ArgumentList "http://127.0.0.1:$Port" | Out-Null
}

& $Python -m backend.server --host 127.0.0.1 --port $Port
