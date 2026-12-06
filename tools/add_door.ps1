# File a door's front photo as photo 1 and, optionally, the photo of its other side as photo 2.
# On a door that already has those photos they are replaced, not added to.
#   powershell -File tools/add_door.ps1 <door name, e.g. gate_a> <front image> [back image]
param(
  [Parameter(Mandatory)] [string]$Name,
  [Parameter(Mandatory)] [string]$FrontImage,
  [string]$BackImage
)
$ErrorActionPreference = "Stop"
$meshPath = "objects/characters/assets/doors/$Name.cdf"
$workFolder = New-Item -ItemType Directory -Force (Join-Path $env:TEMP "kcd_door")

function Get-PhotoCount {
  $shots = Get-Content (Join-Path $PSScriptRoot "../data/shots.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $entry = $shots.PSObject.Properties[$meshPath]
  if ($entry -and $entry.Value.photos) { @($entry.Value.photos).Count } else { 0 }
}

# Photo $Number replaces the door's existing photo $Number, or is added if the door has fewer.
function Add-DoorPhoto([string]$Image, [int]$Number) {
  $Options = if ((Get-PhotoCount) -ge $Number) { @("--replace", $Number) } else { @() }
  $jpeg = Join-Path $workFolder "photo.jpg"
  & "$PSScriptRoot/to_jpg.ps1" $Image $jpeg | Out-Null
  python "$PSScriptRoot/add_shot.py" $meshPath $jpeg @Options
}

Add-DoorPhoto $FrontImage 1
if ($BackImage) { Add-DoorPhoto $BackImage 2 }
