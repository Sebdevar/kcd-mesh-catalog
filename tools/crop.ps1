# Crop part of a row photo into its own file.
#   powershell -File tools/crop.ps1 <source.jpg> <x> <y> <width> <height> <dest.jpg>
param([string]$Src, [int]$X, [int]$Y, [int]$W, [int]$H, [string]$Dest)
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($Src)
$X = [Math]::Max(0, $X); $Y = [Math]::Max(0, $Y)
$W = [Math]::Min($W, $img.Width - $X); $H = [Math]::Min($H, $img.Height - $Y)
$out = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($out)
$g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $W, $H), (New-Object System.Drawing.Rectangle $X, $Y, $W, $H), [System.Drawing.GraphicsUnit]::Pixel)
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 90L
$out.Save($Dest, $codec, $params)
$g.Dispose(); $out.Dispose(); $img.Dispose()
"$Dest ${W}x${H}"
