# Convert a screenshot (webp, png, ...) to JPEG using the Windows imaging codecs.
#   powershell -File tools/to_jpg.ps1 <source image> <dest.jpg>
param(
  [Parameter(Mandatory)] [string]$Source,
  [Parameter(Mandatory)] [string]$Destination
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName PresentationCore

$sourceStream = [System.IO.File]::OpenRead((Resolve-Path $Source))
$destinationStream = $null
try {
  $frame = [System.Windows.Media.Imaging.BitmapDecoder]::Create($sourceStream, "None", "OnLoad").Frames[0]
  $encoder = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder
  $encoder.QualityLevel = 90
  $encoder.Frames.Add($frame)
  $destinationStream = [System.IO.File]::Create($Destination)
  $encoder.Save($destinationStream)
  "$Destination $($frame.PixelWidth)x$($frame.PixelHeight)"
} finally {
  if ($destinationStream) { $destinationStream.Dispose() }
  $sourceStream.Dispose()
}
