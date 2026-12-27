# Creates clickable Desktop & Start Menu shortcuts for Hoffle AI DJ Studio on Windows.
# Usage: powershell -ExecutionPolicy Bypass -File .\scripts\build_windows_shortcut.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Launcher = Join-Path $Root "hoffle-dj.bat"

if (-not (Test-Path $Launcher)) {
    Write-Host "ERROR: hoffle-dj.bat not found in $Root" -ForegroundColor Red
    exit 1
}

$Shell = New-Object -ComObject WScript.Shell
$Desktop = [Environment]::GetFolderPath("Desktop")
$StartMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "Hoffle AI DJ Studio"
New-Item -ItemType Directory -Force -Path $StartMenu | Out-Null

foreach ($TargetDir in @($Desktop, $StartMenu)) {
    $LnkPath = Join-Path $TargetDir "Hoffle AI DJ Studio.lnk"
    $Shortcut = $Shell.CreateShortcut($LnkPath)
    $Shortcut.TargetPath = "cmd.exe"
    $Shortcut.Arguments = "/c `"$Launcher`""
    $Shortcut.WorkingDirectory = $Root
    $Shortcut.WindowStyle = 7  # Minimized console while Electron window runs
    $Shortcut.Description = "Hoffle AI DJ Studio — Local AI DJ booth, stem mixer & DJ Brain"
    $Shortcut.Save()
    Write-Host "Created shortcut: $LnkPath" -ForegroundColor Green
}

Write-Host "Done! Double-click 'Hoffle AI DJ Studio' on your Desktop or Start Menu to launch." -ForegroundColor Cyan
