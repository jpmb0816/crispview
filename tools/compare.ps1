# Makes a side-by-side comparison image (left: bicubic 2x, right: Anime4K 2x) from one video frame.
# Uses the same upstream Anime4K GLSL shaders as the extension, through ffmpeg's libplacebo (Vulkan).
# Usage: .\tools\compare.ps1 -In <video or image> -At <sec, 0 for images> -Out <png> [-Mode A|B|C] [-Source 720] [-Crop "w:h:x:y"]
#   -Source: height the frame is scaled to first (simulates a 720p stream). -Crop is in 2x output pixels.
param(
  [Parameter(Mandatory)] [string]$In,
  [Parameter(Mandatory)] [double]$At,
  [Parameter(Mandatory)] [string]$Out,
  [ValidateSet('A', 'B', 'C')] [string]$Mode = 'A',
  [int]$Source = 720,
  [string]$Crop = '960:720:800:360'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$sh = Join-Path $root 'shaders'
$chains = @{
  A = 'Clamp_Highlights', 'Restore_CNN_VL', 'Upscale_CNN_x2_VL'
  B = 'Clamp_Highlights', 'Restore_CNN_Soft_VL', 'Upscale_CNN_x2_VL'
  C = 'Clamp_Highlights', 'Upscale_Denoise_CNN_x2_VL'
}
$shader = Join-Path $sh "mode$Mode.glsl"
($chains[$Mode] | ForEach-Object { Get-Content (Join-Path $sh "Anime4K_$_.glsl") -Raw }) -join "`n" |
  Set-Content $shader -Encoding ascii -NoNewline
$shaderArg = ($shader -replace '\\', '/') -replace ':', '\:'

# ffmpeg can exit 0 without writing anything (e.g. seeking in a still image), so check the files.
function Invoke-Ffmpeg([string]$expect) {
  & ffmpeg -hide_banner -loglevel error -y @args
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $expect)) { throw "ffmpeg failed to write $expect" }
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ("a4k-compare-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
  $src = Join-Path $tmp 'src.png'
  $seek = if ($At -gt 0) { @('-ss', $At) } else { @() } # still images: no seek
  Invoke-Ffmpeg $src @seek -i $In '-frames:v' 1 -vf "scale=-2:${Source}:flags=lanczos" $src
  $h = $Source * 2
  Invoke-Ffmpeg (Join-Path $tmp 'bic.png') -i $src -vf "scale=-2:${h}:flags=bicubic,crop=$Crop" (Join-Path $tmp 'bic.png')
  Invoke-Ffmpeg (Join-Path $tmp 'a4k.png') -init_hw_device vulkan -i $src `
    -vf "libplacebo=w=-2:h=${h}:custom_shader_path='$shaderArg':range=full,format=rgb24,crop=$Crop" (Join-Path $tmp 'a4k.png')
  New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
  Remove-Item $Out -ErrorAction SilentlyContinue
  Invoke-Ffmpeg $Out -i (Join-Path $tmp 'bic.png') -i (Join-Path $tmp 'a4k.png') `
    -filter_complex "[0]pad=iw+6:ih:0:0:color=0xa78bfa[l];[l][1]hstack" $Out
  Write-Host "wrote $Out"
} finally {
  Remove-Item -Recurse -Force $tmp
}
