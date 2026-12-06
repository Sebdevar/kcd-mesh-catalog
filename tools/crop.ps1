# Crop part of a photo (e.g. one item from a row of items) into its own JPEG.
#   powershell -File tools/crop.ps1 <source.jpg> <x> <y> <width> <height> <dest.jpg>
param(
  [Parameter(Mandatory)] [string]$Source,
  [Parameter(Mandatory)] [int]$X,
  [Parameter(Mandatory)] [int]$Y,
  [Parameter(Mandatory)] [int]$Width,
  [Parameter(Mandatory)] [int]$Height,
  [Parameter(Mandatory)] [string]$Destination
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$sourceImage = [System.Drawing.Image]::FromFile((Resolve-Path $Source))
try {
  # keep the crop inside the source image
  $X = [Math]::Max(0, $X)
  $Y = [Math]::Max(0, $Y)
  $Width = [Math]::Min($Width, $sourceImage.Width - $X)
  $Height = [Math]::Min($Height, $sourceImage.Height - $Y)

  $cropped = New-Object System.Drawing.Bitmap $Width, $Height
  $canvas = [System.Drawing.Graphics]::FromImage($cropped)
  try {
    $target = New-Object System.Drawing.Rectangle 0, 0, $Width, $Height
    $area = New-Object System.Drawing.Rectangle $X, $Y, $Width, $Height
    $canvas.DrawImage($sourceImage, $target, $area, [System.Drawing.GraphicsUnit]::Pixel)

    $jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
    $quality = New-Object System.Drawing.Imaging.EncoderParameters 1
    $quality.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 90L
    $cropped.Save($Destination, $jpegCodec, $quality)
    "$Destination ${Width}x${Height}"
  } finally {
    $canvas.Dispose()
    $cropped.Dispose()
  }
} finally {
  $sourceImage.Dispose()
}
