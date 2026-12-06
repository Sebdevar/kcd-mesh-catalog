# File a door's front photo and, optionally, the photo of its other side (added as the next photo).
#   powershell -File tools/add_door.ps1 <door name, e.g. gate_a> <front image> [back image]
param(
  [Parameter(Mandatory)] [string]$Name,
  [Parameter(Mandatory)] [string]$FrontImage,
  [string]$BackImage
)
$ErrorActionPreference = "Stop"
$meshPath = "objects/characters/assets/doors/$Name.cdf"
$workFolder = New-Item -ItemType Directory -Force (Join-Path $env:TEMP "kcd_door")

function Add-DoorPhoto([string]$Image, [string[]]$Options) {
  $jpeg = Join-Path $workFolder "photo.jpg"
  & "$PSScriptRoot/to_jpg.ps1" $Image $jpeg | Out-Null
  python "$PSScriptRoot/add_shot.py" $meshPath $jpeg @Options
}

Add-DoorPhoto $FrontImage @()
if ($BackImage) { Add-DoorPhoto $BackImage @() }
