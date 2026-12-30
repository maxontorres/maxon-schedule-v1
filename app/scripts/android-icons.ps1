# Makes the launcher icons from version 1's icon-512.png. Run again only when that icon changes.
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Bitmap]::new((Resolve-Path "$PSScriptRoot/../../icon-512.png").Path)
$res = "$PSScriptRoot/../android/app/src/main/res"
$back = $source.GetPixel(60, 60)

function Save-Icon([string]$path, [int]$size, [scriptblock]$draw) {
	$image = [System.Drawing.Bitmap]::new($size, $size)
	$canvas = [System.Drawing.Graphics]::FromImage($image)
	$canvas.InterpolationMode = 'HighQualityBicubic'
	$canvas.SmoothingMode = 'AntiAlias'
	$canvas.PixelOffsetMode = 'HighQuality'
	& $draw $canvas $size
	$canvas.Dispose()
	$image.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
	$image.Dispose()
}
$square = { param($canvas, $size) $canvas.DrawImage($source, 0, 0, $size, $size) }
$round = {
	param($canvas, $size)
	$circle = [System.Drawing.Drawing2D.GraphicsPath]::new()
	$circle.AddEllipse(0, 0, $size, $size)
	$brush = [System.Drawing.TextureBrush]::new($source)
	$brush.ScaleTransform($size / 512, $size / 512)
	$canvas.FillPath($brush, $circle)
	$brush.Dispose(); $circle.Dispose()
}
# Adaptive icons are 108dp and only the middle 66dp is sure to show, so the ring is drawn at about 54dp.
$foreground = {
	param($canvas, $size)
	$canvas.Clear($back)
	$side = [single]($size * 0.55)
	$offset = [single](($size - $side) / 2)
	$target = [System.Drawing.RectangleF]::new($offset, $offset, $side, $side)
	$canvas.DrawImage($source, $target, [System.Drawing.RectangleF]::new(76, 76, 360, 360), 'Pixel')
}
$scales = [ordered]@{ mdpi = 1; hdpi = 1.5; xhdpi = 2; xxhdpi = 3; xxxhdpi = 4 }
foreach ($name in $scales.Keys) {
	$folder = "$res/mipmap-$name"
	Save-Icon "$folder/ic_launcher.png" (48 * $scales[$name]) $square
	Save-Icon "$folder/ic_launcher_round.png" (48 * $scales[$name]) $round
	Save-Icon "$folder/ic_launcher_foreground.png" (108 * $scales[$name]) $foreground
}
$source.Dispose()
'#{0:X2}{1:X2}{2:X2}' -f $back.R, $back.G, $back.B
