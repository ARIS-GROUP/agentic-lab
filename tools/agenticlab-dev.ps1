# Starts AgenticLab in development mode, without building an installer:
# the Vite server (hot reload of the UI), then the debug executable
# (the Rust side is only rebuilt when it changed). Meant to be run from a desktop shortcut.
# Closing the window hides it to the system tray; running the shortcut again shows it.
# Usage: agenticlab-dev.ps1 -Action start | stop | status
param([ValidateSet('start', 'stop', 'status')][string]$Action = 'start', [switch]$Quiet)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'src-tauri\target\debug\agenticlab.exe'
$url = 'http://localhost:1440/'
$logs = Join-Path $env:TEMP 'agenticlab-dev'
New-Item -ItemType Directory -Force $logs | Out-Null
Add-Type -AssemblyName System.Windows.Forms
function Show-Stop([string]$text) {
  if ($Quiet) { Write-Output "ÉCHEC : $text" } else { [System.Windows.Forms.MessageBox]::Show($text, 'AgenticLab') | Out-Null }
  exit 1
}
function Test-Url([string]$u) { try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 $u).StatusCode -eq 200 } catch { $false } }
function Get-DevApp { Get-Process agenticlab -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } }

if ($Action -eq 'status') {
  Write-Output ("AgenticLab : " + $(if (Get-DevApp) { 'lancé' } else { 'fermé' }))
  Write-Output ("interface (Vite 1440) : " + $(if (Test-Url $url) { 'en marche' } else { 'arrêtée' }))
  exit 0
}
if ($Action -eq 'stop') {
  Get-DevApp | Stop-Process -Force
  Write-Output 'AgenticLab fermé'
  exit 0
}

if (-not (Test-Url $url)) {
  Start-Process cmd -WindowStyle Hidden -ArgumentList '/c', "pnpm dev > `"$logs\vite.log`" 2>&1" -WorkingDirectory $root | Out-Null
  $ok = $false; for ($i = 0; $i -lt 40; $i++) { if (Test-Url $url) { $ok = $true; break }; Start-Sleep 1 }
  if (-not $ok) { Show-Stop "Le serveur de l'interface ne démarre pas. Journal : $logs\vite.log" }
}
# Already running (possibly hidden in the system tray): launching the exe again is enough to show the window.
if (-not (Get-DevApp)) {
  $cargo = Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'
  if (Test-Path $cargo) {
    $env:PATH = (Split-Path $cargo) + ';' + $env:PATH
    $b = Start-Process $cargo -ArgumentList 'build' -WorkingDirectory (Join-Path $root 'src-tauri') -WindowStyle Hidden -Wait -PassThru `
      -RedirectStandardOutput (Join-Path $logs 'cargo.log') -RedirectStandardError (Join-Path $logs 'cargo-err.log')
    if ($b.ExitCode -ne 0) { Show-Stop "La compilation de la partie Rust a échoué. Journal : $logs\cargo-err.log" }
  }
  if (-not (Test-Path $exe)) { Show-Stop "Exécutable introuvable : $exe (Rust/cargo est nécessaire pour la première compilation)." }
}
# The debug executable owns a console: hide it and redirect its output to a log file,
# otherwise Windows opens a terminal window next to the application.
Start-Process $exe -WorkingDirectory (Split-Path $exe) -WindowStyle Hidden `
  -RedirectStandardOutput (Join-Path $logs 'app.log') -RedirectStandardError (Join-Path $logs 'app-err.log') | Out-Null
Write-Output 'AgenticLab lancé'
