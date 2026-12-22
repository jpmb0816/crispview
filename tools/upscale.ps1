# Upscale a video file 2x with Anime4K (upstream GLSL shaders) via ffmpeg libplacebo (Vulkan, GPU).
# Usage: .\tools\upscale.ps1 -In sample\ep2.mp4 [-Out out\ep2_4k.mp4] [-Mode A|B|C] [-Start 300 -Duration 10]
param(
  [Parameter(Mandatory)][string]$In,
  [string]$Out,
  [ValidateSet('A','B','C')][string]$Mode = 'A',
  [double]$Start = 0,
  [double]$Duration = 0,
  [int]$Qp = 20
)
$root = Split-Path $PSScriptRoot -Parent
$sh = Join-Path $root 'shaders'
# Standard Anime4K HQ mode chains (single 2x stage).
$chains = @{
  A = 'Clamp_Highlights','Restore_CNN_VL','Upscale_CNN_x2_VL'
  B = 'Clamp_Highlights','Restore_CNN_Soft_VL','Upscale_CNN_x2_VL'
  C = 'Clamp_Highlights','Upscale_Denoise_CNN_x2_VL'
}
$shader = Join-Path $sh "mode$Mode.glsl"
($chains[$Mode] | ForEach-Object { Get-Content (Join-Path $sh "Anime4K_$_.glsl") -Raw }) -join "`n" |
  Set-Content $shader -Encoding ascii -NoNewline
if (-not $Out) { $Out = Join-Path $root ("out\" + [IO.Path]::GetFileNameWithoutExtension($In) + "_a4k$Mode.mp4") }
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
$size = (& ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 $In).Split(',')
$w = [int]$size[0] * 2; $h = [int]$size[1] * 2
$seek = @(); if ($Start) { $seek += '-ss', $Start }; if ($Duration) { $seek += '-t', $Duration }
$shaderArg = ($shader -replace '\\','/') -replace ':','\:'
& ffmpeg -hide_banner -loglevel error -stats -y -init_hw_device vulkan @seek -i $In `
  -map 0:v:0 -map 0:a? -map 0:s? `
  -vf "libplacebo=w=${w}:h=${h}:custom_shader_path='$shaderArg',format=yuv420p" `
  -c:v hevc_amf -quality quality -rc cqp -qp_i $Qp -qp_p ($Qp + 2) -tag:v hvc1 `
  -c:a copy -c:s copy $Out
