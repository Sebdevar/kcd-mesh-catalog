# Convert a screenshot (webp, png, ...) to JPEG using the Windows imaging codecs.
#   powershell -File tools/to_jpg.ps1 <source> <dest.jpg>
param([string]$Src, [string]$Dest)
Add-Type -AssemblyName PresentationCore
$in = [System.IO.File]::OpenRead($Src)
$dec = [System.Windows.Media.Imaging.BitmapDecoder]::Create($in, "None", "OnLoad")
$enc = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder
$enc.QualityLevel = 90
$enc.Frames.Add($dec.Frames[0])
$out = [System.IO.File]::Create($Dest)
$enc.Save($out)
$out.Close(); $in.Close()
"$Dest $($dec.Frames[0].PixelWidth)x$($dec.Frames[0].PixelHeight)"
