param([switch]$Release)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Invoke-StudioTool($Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
Get-Command node.exe, npm.cmd, tar.exe, curl.exe -ErrorAction Stop | Out-Null
if ([int](& node.exe -p 'process.versions.node.split(".")[0]') -lt 22) { throw 'Node.js 22+ required' }
if ($Release) { Invoke-StudioTool node.exe @('release.cjs','prepare') }

# Use the same pinned Python distribution as the Linux build.
function Get-StudioPin([string]$Name) {
    $line = Get-Content build-windows.sh | Where-Object { $_.StartsWith("$Name=") }
    if (!$line) { throw "Missing $Name" }
    return $line.Substring($Name.Length + 1).Trim("'")
}
function Get-StudioFile($Url, $File) {
    Invoke-StudioTool curl.exe @('--fail','--location','--retry','3','--proto','=https','--output',$File,$Url)
}
function Test-StudioHash($File, $Hash) {
    if ((Get-FileHash -Algorithm SHA256 $File).Hash -ne $Hash) { throw "Invalid checksum $File" }
}
$py = Get-StudioPin PY_ARCHIVE
$tag = Get-StudioPin PY_RELEASE
$base = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
$stage = Join-Path $PSScriptRoot ('vendor\.stage-' + [guid]::NewGuid())
$ai = Join-Path $stage 'win-ai'
New-Item -ItemType Directory -Force -Path $ai | Out-Null
try {
    Get-StudioFile "https://github.com/astral-sh/python-build-standalone/releases/download/$tag/$py" "$stage\python.tar.gz"
    Test-StudioHash "$stage\python.tar.gz" (Get-StudioPin PY_SHA)
    Invoke-StudioTool tar.exe @('-xzf',"$stage\python.tar.gz",'-C',$ai)
    Get-StudioFile 'https://aka.ms/vc14/vc_redist.x64.exe' "$ai\vc_redist.x64.exe"
    Get-StudioFile $base "$stage\ffmpeg.zip"
    Get-StudioFile "$base.sha256" "$stage\ffmpeg.sha256"
    $hash = [regex]::Match((Get-Content "$stage\ffmpeg.sha256" -Raw),'\b[0-9a-fA-F]{64}\b').Value
    Test-StudioHash "$stage\ffmpeg.zip" $hash
    Expand-Archive "$stage\ffmpeg.zip" "$stage\archive"
    $ff = Get-ChildItem "$stage\archive" -Directory | Select-Object -First 1
    if (!$ff) { throw 'Missing FFmpeg' }
    Move-Item "$($ff.FullName)\bin\ffmpeg.exe","$($ff.FullName)\bin\ffprobe.exe" $ff.FullName
    Remove-Item "$($ff.FullName)\bin" -Recurse -Force
    Copy-Item README-WINDOWS.md,build\windows\setup-ai.ps1,build\windows\prefetch-models.py,build\windows\constraints.txt,src\ai\requirements.txt $ai
    "python_archive=$py","python_sha256=$(Get-StudioPin PY_SHA)","ffmpeg_url=$base","ffmpeg_sha256=$hash" | Set-Content "$ai\sources.txt"
    foreach ($dir in 'vendor\win-ai','vendor\ffmpeg') {
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    }
    Move-Item $ai vendor\win-ai
    Move-Item $ff.FullName vendor\ffmpeg
} finally { Remove-Item -LiteralPath $stage -Recurse -Force }
Invoke-StudioTool npm.cmd @('ci','--include=dev')
Invoke-StudioTool npm.cmd @('run','check')
Invoke-StudioTool npm.cmd @('test')
if ($Release) {
    Invoke-StudioTool npm.cmd @('run','build:win:release')
    Invoke-StudioTool node.exe @('release.cjs','sign')
    Get-ChildItem dist\windows-release -Filter '*.exe'
} else {
    Invoke-StudioTool npm.cmd @('run','build:win:ai')
    Get-ChildItem dist -Filter '*.exe'
}
