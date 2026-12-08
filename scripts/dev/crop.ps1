param($In,$Out,[int]$X,[int]$Y,[int]$W,[int]$H,[double]$Z=1)
Add-Type -AssemblyName System.Drawing
$b=[System.Drawing.Bitmap]::FromFile($In)
$o=New-Object System.Drawing.Bitmap ([int]($W*$Z)),([int]($H*$Z))
$g=[System.Drawing.Graphics]::FromImage($o)
$g.InterpolationMode='NearestNeighbor'
$g.DrawImage($b,(New-Object System.Drawing.Rectangle 0,0,$o.Width,$o.Height),(New-Object System.Drawing.Rectangle $X,$Y,$W,$H),'Pixel')
$o.Save($Out)
