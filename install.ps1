# Hoffle AI DJ Studio — Windows 10/11 PowerShell Installer
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Full
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Stems -Whisper -NoDesktop

param(
    [switch]$Full,
    [switch]$Stems,
    [switch]$Whisper,
    [switch]$Brain,
    [switch]$NoDesktop,
    [switch]$Help
)

$ErrorActionPreference = "Stop"

if ($Help) {
    Write-Host "Hoffle AI DJ Studio — Windows Installer"
    Write-Host "Usage: .\install.ps1 [-Full] [-Stems] [-Whisper] [-Brain] [-NoDesktop]"
    exit 0
}

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExtrasList = @()
if ($Full) {
    $ExtrasList = @("stems", "lyrics-ai", "brain")
} else {
    if ($Stems) { $ExtrasList += "stems" }
    if ($Whisper) { $ExtrasList += "lyrics-ai" }
    if ($Brain) { $ExtrasList += "brain" }
}
$Extras = ($ExtrasList -join ",")

Write-Host "==> Installing Hoffle AI DJ Studio in: $Root" -ForegroundColor Cyan

# 1. Check FFmpeg
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    Write-Host "WARNING: ffmpeg not found in PATH! Audio decoding requires FFmpeg." -ForegroundColor Yellow
    Write-Host "   Install easily with winget: winget install Gyan.FFmpeg" -ForegroundColor Yellow
    Write-Host "   (Restart your terminal after installing so PATH updates.)" -ForegroundColor DarkGray
}

# 2. Set up Python virtual environment
$VenvDir = Join-Path $Root ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"

if (Get-Command uv -ErrorAction SilentlyContinue) {
    Write-Host "==> Setting up Python 3.12 environment with uv..." -ForegroundColor Cyan
    & uv venv --python 3.12 $VenvDir
    if ($Extras) {
        & uv pip install --python $VenvPython -e "$Root[$Extras]"
    } else {
        & uv pip install --python $VenvPython -e "$Root"
    }
} else {
    $PyCmd = $null
    if (Get-Command py -ErrorAction SilentlyContinue) {
        $PyCmd = "py"
        $PyArgs = @("-3")
    } elseif (Get-Command python -ErrorAction SilentlyContinue) {
        $PyCmd = "python"
        $PyArgs = @()
    } else {
        Write-Host "ERROR: Python 3.10-3.13 not found! Install via: winget install Python.Python.3.12" -ForegroundColor Red
        exit 1
    }

    Write-Host "==> Setting up Python environment with $PyCmd -m venv..." -ForegroundColor Cyan
    & $PyCmd @PyArgs -m venv $VenvDir
    & $VenvPython -m pip install --upgrade pip
    if ($Extras) {
        & $VenvPython -m pip install -e "$Root[$Extras]"
    } else {
        & $VenvPython -m pip install -e "$Root"
    }
}

# 3. Build React Frontend & Electron Desktop Shell
if (Get-Command npm -ErrorAction SilentlyContinue) {
    Write-Host "==> Building Studio UI (React + Vite)..." -ForegroundColor Cyan
    Push-Location (Join-Path $Root "frontend")
    try {
        & npm install
        & npm run build
    } finally {
        Pop-Location
    }

    if (-not $NoDesktop) {
        Write-Host "==> Installing Electron Desktop Shell..." -ForegroundColor Cyan
        Push-Location (Join-Path $Root "desktop")
        try {
            & npm install
        } finally {
            Pop-Location
        }
    }
} else {
    Write-Host "WARNING: Node.js / npm not found. Install Node.js 20+ via: winget install OpenJS.NodeJS.LTS" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Hoffle AI DJ Studio is ready on Windows!" -ForegroundColor Green
Write-Host "   Launch Desktop App   : .\hoffle-dj.bat"
Write-Host "   Launch Browser Mode  : .\hoffle-dj.bat --web"
Write-Host "   Desktop Shortcut     : powershell -ExecutionPolicy Bypass -File .\scripts\build_windows_shortcut.ps1"
Write-Host "   Optional AI Modules  : Open 'Prep Lab' inside the app for 1-click Demucs, Whisper & CLAP installs."
