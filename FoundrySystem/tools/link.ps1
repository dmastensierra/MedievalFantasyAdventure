<#
.SYNOPSIS
Links FoundrySystem/system into Foundry's Data/systems/mfa.

.DESCRIPTION
Creates a directory junction, so Foundry loads the system straight from this
repository and every edit is live. A junction needs no administrator rights.
Safe to re-run: does nothing if the link is already in place.

Foundry's data folder is read from its options.json unless -DataPath is given.

Do not uninstall the MFA system from inside Foundry while this link exists;
remove the link instead:  Remove-Item <Data>\systems\mfa
#>
param(
  # Foundry's user data folder: the one that contains Data/, Config/ and Logs/.
  [string]$DataPath
)
$ErrorActionPreference = 'Stop'

if (-not $DataPath) {
  $options = Join-Path $env:LOCALAPPDATA 'FoundryVTT/Config/options.json'
  if (-not (Test-Path $options)) { throw "Cannot find $options. Pass -DataPath <Foundry user data folder>." }
  $DataPath = (Get-Content $options -Raw | ConvertFrom-Json).dataPath
}

$target = (Resolve-Path (Join-Path $PSScriptRoot '../system')).Path
$systems = Join-Path $DataPath 'Data/systems'
if (-not (Test-Path $systems)) { throw "Cannot find $systems. Is $DataPath Foundry's user data folder?" }
$link = Join-Path $systems 'mfa'

if (Test-Path $link) {
  $item = Get-Item $link -Force
  if ($item.LinkType -and ([string]$item.Target).TrimEnd('\') -eq $target.TrimEnd('\')) {
    Write-Host "Already linked: $link -> $target"
    return
  }
  throw "$link already exists and does not link to $target. Move it aside, then re-run."
}

New-Item -ItemType Junction -Path $link -Target $target | Out-Null
Write-Host "Linked: $link -> $target"
Write-Host "Restart Foundry (or return to Setup) for it to find the MFA system."
