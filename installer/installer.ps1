# CrispView installer for Windows (no admin needed).
# Copies the extension to a fixed folder, registers an uninstaller in Settings > Apps,
# and guides the user through "Load unpacked" in Chrome/Edge.
# A fixed folder keeps the same extension ID across updates, so Chrome keeps the user's settings.
# Usage: installer.ps1 [-Action Install|Update|Repair|Uninstall|Guide] [-Yes] [-InstallDir <dir>]
param(
  [ValidateSet('', 'Install', 'Update', 'Repair', 'Uninstall', 'Guide')] [string]$Action = '',
  [switch]$Yes,  # no prompts (for scripted use and tests)
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\CrispView')
)
$ErrorActionPreference = 'Stop'
$RegKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\CrispView'
$ScriptFiles = 'installer.ps1', 'Uninstall CrispView.cmd'

function Write-Step([string]$text, [string]$color = 'Cyan') { Write-Host $text -ForegroundColor $color }

function Get-ManifestVersion([string]$dir) {
  $m = Join-Path $dir 'manifest.json'
  if (-not (Test-Path $m)) { return $null }
  $json = Get-Content $m -Raw | ConvertFrom-Json
  if ($json.name -notmatch 'CrispView') { return $null }
  return [version]$json.version
}

# Registry wins over the default folder, so a custom -InstallDir from an earlier run is found again.
if (-not $PSBoundParameters.ContainsKey('InstallDir') -and (Test-Path $RegKey)) {
  $loc = (Get-ItemProperty $RegKey).InstallLocation
  if ($loc) { $InstallDir = $loc }
}
$ExtDir = Join-Path $InstallDir 'extension'
$SrcDir = Join-Path $PSScriptRoot 'extension'
$installed = Get-ManifestVersion $ExtDir
$isInstalledCopy = (Resolve-Path $PSScriptRoot).Path.TrimEnd('\') -ieq $InstallDir.TrimEnd('\')
$source = if ($isInstalledCopy) { $null } else { Get-ManifestVersion $SrcDir }

function Read-Choice([string]$title, [string[]]$options) {
  Write-Host ''
  Write-Step $title White
  for ($i = 0; $i -lt $options.Count; $i++) { Write-Host ("  [{0}] {1}" -f ($i + 1), $options[$i]) }
  Write-Host '  [Q] Quit'
  while ($true) {
    $a = (Read-Host 'Choose').Trim()
    if ($a -ieq 'q') { return $null }
    $n = 0
    if ([int]::TryParse($a, [ref]$n) -and $n -ge 1 -and $n -le $options.Count) { return $options[$n - 1] }
  }
}

function Confirm-Step([string]$q) {
  if ($Yes) { return $true }
  return (Read-Host "$q [Y/n]").Trim() -notmatch '^n'
}

function Get-Browser {
  foreach ($b in @(@{ Exe = 'chrome.exe'; Name = 'Chrome'; Page = 'chrome://extensions' },
                   @{ Exe = 'msedge.exe'; Name = 'Edge'; Page = 'edge://extensions' })) {
    foreach ($hive in 'HKCU', 'HKLM') {
      $k = "${hive}:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$($b.Exe)"
      if (Test-Path $k) {
        $path = (Get-ItemProperty $k).'(default)'
        if ($path -and (Test-Path $path)) { return $b + @{ Path = $path } }
      }
    }
  }
  return $null
}

function Open-ExtensionsPage {
  $b = Get-Browser
  if (-not $b) { Write-Step 'Chrome was not found. Open chrome://extensions in your browser yourself.' Yellow; return }
  if (-not $Yes -and (Confirm-Step "Open $($b.Name) at $($b.Page) now?")) { Start-Process $b.Path $b.Page }
}

function Show-LoadGuide {
  Set-Clipboard -Value $ExtDir
  Write-Host ''
  Write-Step '=== Add CrispView to Chrome (one time) ===' Green
  Write-Host "Extension folder (copied to your clipboard):"
  Write-Step "  $ExtDir" Yellow
  Write-Host '  1. Open chrome://extensions (Edge: edge://extensions).'
  Write-Host '  2. Turn on "Developer mode" (top right; in Edge, on the left).'
  Write-Host '  3. Click "Load unpacked".'
  Write-Host '  4. In the folder picker, click the address bar, paste (Ctrl+V), press Enter,'
  Write-Host '     then click "Select Folder".'
  Write-Host '  5. Pin it: puzzle-piece icon in the toolbar > pin CrispView.'
  Write-Host '  6. Reload any tab that was already playing a video.'
  Write-Host 'Do not move or delete this folder: Chrome loads CrispView from it.'
  Open-ExtensionsPage
}

function Show-ReloadGuide {
  Set-Clipboard -Value $ExtDir
  Write-Host ''
  Write-Step '=== Finish in Chrome ===' Green
  Write-Host '  1. Open chrome://extensions.'
  Write-Host '  2. On the CrispView card, click the reload arrow (or restart Chrome).'
  Write-Host '  3. Reload any tab that was already playing a video.'
  Write-Host 'Your settings are kept. If CrispView is not listed, use "Load unpacked" with:'
  Write-Step "  $ExtDir   (copied to your clipboard)" Yellow
  Open-ExtensionsPage
}

function Install-Files([string]$label) {
  if (-not $source) { throw 'The "extension" folder is missing next to installer.ps1. Extract the whole zip first, then run "Install CrispView.cmd" again.' }
  Write-Step "$label CrispView $source to $InstallDir ..."
  New-Item -ItemType Directory -Force $InstallDir | Out-Null
  # Copy to a staging folder first, then swap, so a failed copy never leaves a half-installed extension.
  $staging = Join-Path $InstallDir 'extension.new'
  if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
  Copy-Item -Recurse $SrcDir $staging
  if (Test-Path $ExtDir) { Remove-Item -Recurse -Force $ExtDir }
  Rename-Item $staging 'extension'
  Copy-Item (Join-Path $PSScriptRoot 'installer.ps1') $InstallDir -Force
  Set-Content (Join-Path $InstallDir 'Uninstall CrispView.cmd') -Encoding ascii -Value @(
    '@echo off',
    'start "CrispView" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1" -Action Uninstall'
  )
  $kb = [int]((Get-ChildItem -Recurse -File $InstallDir | Measure-Object Length -Sum).Sum / 1KB)
  New-Item -Force $RegKey | Out-Null
  $ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  @{
    DisplayName = 'CrispView (Chrome extension)'; DisplayVersion = "$source"; Publisher = 'jpmb0816'
    InstallLocation = $InstallDir; URLInfoAbout = 'https://github.com/jpmb0816/crispview'
    UninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\installer.ps1`" -Action Uninstall"
  }.GetEnumerator() | ForEach-Object { Set-ItemProperty $RegKey $_.Key $_.Value }
  foreach ($d in @{ NoModify = 1; NoRepair = 1; EstimatedSize = $kb }.GetEnumerator()) {
    New-ItemProperty $RegKey $d.Key -Value $d.Value -PropertyType DWord -Force | Out-Null
  }
  if ((Get-ManifestVersion $ExtDir) -ne $source) { throw 'Copy check failed: the installed manifest does not match.' }
  Write-Step "Done: CrispView $source is installed." Green
}

function Uninstall-App {
  if (-not $installed -and -not (Test-Path $RegKey)) { Write-Step 'CrispView is not installed.' Yellow; return }
  if (-not (Confirm-Step "Remove CrispView from $InstallDir?")) { return }
  Set-Location $env:TEMP  # never stand inside the folder being removed
  # Remove only our own files, then the folder if nothing else is left in it.
  foreach ($f in @('extension', 'extension.new') + $ScriptFiles) {
    $p = Join-Path $InstallDir $f
    if (Test-Path $p) { Remove-Item -Recurse -Force $p }
  }
  if ((Test-Path $InstallDir) -and -not (Get-ChildItem -Force $InstallDir)) { Remove-Item -Force $InstallDir }
  if (Test-Path $RegKey) { Remove-Item -Recurse -Force $RegKey }
  Write-Step 'CrispView files were removed.' Green
  Write-Host ''
  Write-Step '=== Last step: remove it from Chrome ===' Green
  Write-Host '  1. Open chrome://extensions (Edge: edge://extensions).'
  Write-Host '  2. Find CrispView (it may now show an error because its folder is gone).'
  Write-Host '  3. Click "Remove" and confirm.'
  Write-Host '  4. Optional: turn "Developer mode" back off if you do not use other unpacked extensions.'
  Open-ExtensionsPage
}

try {
  Write-Step '=== CrispView setup ===' White
  Write-Host ("Installed: {0}    This installer: {1}" -f ($(if ($installed) { $installed } else { 'none' })), ($(if ($source) { $source } else { '-' })))
  if (-not $Action) {
    $menu = if ($isInstalledCopy -or -not $source) {
      @('Uninstall', 'Show the Chrome setup guide')
    } elseif (-not $installed) {
      @("Install CrispView $source")
    } elseif ($source -gt $installed) {
      @("Update $installed to $source (recommended)", 'Uninstall')
    } elseif ($source -eq $installed) {
      @("Repair (reinstall $source)", 'Uninstall')
    } else {
      @("Install older version $source (replaces $installed)", 'Uninstall')
    }
    $pick = Read-Choice 'What do you want to do?' $menu
    if (-not $pick) { exit 0 }
    $Action = switch -Wildcard ($pick) {
      'Install*' { 'Install' } 'Update*' { 'Update' } 'Repair*' { 'Repair' } 'Uninstall' { 'Uninstall' } default { 'Guide' }
    }
  }
  switch ($Action) {
    'Uninstall' { Uninstall-App }
    'Guide' { if ($installed) { Show-LoadGuide } else { Write-Step 'CrispView is not installed.' Yellow } }
    default {
      $wasInstalled = [bool]$installed
      Install-Files $(if ($Action -eq 'Repair') { 'Repairing' } elseif ($wasInstalled) { 'Updating' } else { 'Installing' })
      if ($wasInstalled) { Show-ReloadGuide } else { Show-LoadGuide }
    }
  }
} catch {
  Write-Step "Error: $($_.Exception.Message)" Red
  if (-not $Yes) { Read-Host 'Press Enter to close' | Out-Null }
  exit 1
}
if (-not $Yes) { Read-Host 'Press Enter to close' | Out-Null }
