# File a door's front and (optional) back screenshots in one go.
#   powershell -File tools/add_door.ps1 <door name, e.g. gate_a> <front image> [back image]
param([string]$Name, [string]$Front, [string]$Back)
$here = $PSScriptRoot
$path = "objects/characters/assets/doors/$Name.cdf"
$tmp = Join-Path $env:TEMP "kcd_door"
New-Item -ItemType Directory -Force $tmp | Out-Null
& powershell -NoProfile -ExecutionPolicy Bypass -File "$here/to_jpg.ps1" $Front "$tmp/front.jpg" | Out-Null
python "$here/add_shot.py" $path "$tmp/front.jpg"
if ($Back) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File "$here/to_jpg.ps1" $Back "$tmp/back.jpg" | Out-Null
  python "$here/add_shot.py" $path "$tmp/back.jpg" --back
}
