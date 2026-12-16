# Executed synchronously by NSIS. Can also be run manually to repair AI.
param([switch]$SkipModels, [switch]$IncludeMMS)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$runtime = $PSScriptRoot
$python = Join-Path $runtime 'python\python.exe'
$ffdir = Join-Path (Split-Path -Parent $runtime) 'ffmpeg'
$logDir = Join-Path $env:LOCALAPPDATA 'KaraJoyStudio\AI'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'setup.log'
$nativeLog = Join-Path $logDir 'setup-native.log'
Remove-Item -LiteralPath $nativeLog -Force -ErrorAction SilentlyContinue
$ready = Join-Path $runtime 'ready.json'
Remove-Item -LiteralPath $ready -Force -ErrorAction SilentlyContinue
$env:PATH = "$ffdir;$env:PATH"
$env:PYTHONUTF8 = '1'
$env:PYTHONNOUSERSITE = '1'
$env:PIP_DISABLE_PIP_VERSION_CHECK = '1'
$env:HF_HOME = Join-Path $logDir 'models\huggingface'
$env:TORCH_HOME = Join-Path $logDir 'models\torch'
$env:HF_HUB_DISABLE_SYMLINKS_WARNING = '1'
# Ensure default cache paths cannot be redirected by inherited environment variables.
Remove-Item Env:HF_HUB_CACHE,Env:HUGGINGFACE_HUB_CACHE,Env:TRANSFORMERS_CACHE,Env:PYTHONHOME,Env:PYTHONPATH -ErrorAction SilentlyContinue
$env:HF_HUB_OFFLINE = '0'
$env:TRANSFORMERS_OFFLINE = '0'
function Invoke-Checked([string]$Exe, [string[]]$Arguments) {
    $oldPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $Exe @Arguments 2>&1 | ForEach-Object { "$_" | Tee-Object -FilePath $nativeLog -Append }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $oldPreference }
    if ($code -ne 0) { throw "Command failed ($code): $Exe $($Arguments -join ' ')" }
}
Start-Transcript -Path $log -Force | Out-Null
$exitCode = 0
try {
    Write-Host 'KaraJoy Studio - installing local AI runtime (CPU x64)'
    if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Bundled Python missing.' }
    $redist = Join-Path $runtime 'vc_redist.x64.exe'
    # Install the redistributable if a recent x64 runtime isn't already installed. No machine-wide Python or PATH change.
    $baseKey = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine, [Microsoft.Win32.RegistryView]::Registry64)
    $vc = $baseKey.OpenSubKey('SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64')
    $installed = $false
    if ($vc) {
        $installed = ($vc.GetValue('Installed', 0) -eq 1 -and $vc.GetValue('Major',0) -ge 14 -and $vc.GetValue('Minor',0) -ge 40)
        $vc.Close()
    }
    $baseKey.Close()
    if (-not $installed) {
        $signature = Get-AuthenticodeSignature -LiteralPath $redist
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { throw 'Invalid Microsoft Visual C++ installer signature.' }
        Write-Host 'Installing Microsoft Visual C++ runtime. Administrator approval may be requested.'
        $p = Start-Process -FilePath $redist -ArgumentList '/install','/quiet','/norestart' -Verb RunAs -Wait -PassThru
        if ($p.ExitCode -notin @(0,1638,3010)) { throw "VC++ installer failed: $($p.ExitCode)" }
    }
    Invoke-Checked $python @('-I','-c','import sys,struct; assert sys.version_info[:2]==(3,11) and struct.calcsize(''P'')==8; print(sys.version)')
    & $python -I -m pip --version
    if ($LASTEXITCODE -ne 0) { Invoke-Checked $python @('-I','-m','ensurepip','--upgrade') }
    Invoke-Checked $python @('-I','-m','pip','--isolated','install','--upgrade','--no-cache-dir','pip','setuptools','wheel')
    Write-Host 'Installing PyTorch and TorchAudio CPU...'
    Invoke-Checked $python @('-I','-m','pip','--isolated','install','--no-cache-dir','--index-url','https://download.pytorch.org/whl/cpu','torch==2.5.1+cpu','torchaudio==2.5.1+cpu')
    Write-Host 'Installing AI Assistant dependencies...'
    Invoke-Checked $python @('-I','-m','pip','--isolated','install','--no-cache-dir','--constraint',(Join-Path $runtime 'constraints.txt'),'-r',(Join-Path $runtime 'requirements.txt'))
    Invoke-Checked $python @('-I','-m','pip','--isolated','check')
    Invoke-Checked $python @('-I','-c','import torch,torchaudio,demucs,faster_whisper,librosa,soundfile,lameenc; from torchaudio.pipelines import MMS_FA; assert hasattr(torchaudio.functional,''forced_align''); print(''AI imports OK'',torch.__version__)')
    Invoke-Checked (Join-Path $ffdir 'ffmpeg.exe') @('-version')
    Invoke-Checked (Join-Path $ffdir 'ffprobe.exe') @('-version')
    if (-not $SkipModels) {
        $modelArgs = @('-I',(Join-Path $runtime 'prefetch-models.py'))
        if ($IncludeMMS) { $modelArgs += '--mms' }
        Invoke-Checked $python $modelArgs
    }
    @{ version = 1; cpu = $true; models = (-not $SkipModels); mms = ((-not $SkipModels) -and $IncludeMMS) } | ConvertTo-Json | Set-Content -LiteralPath $ready -Encoding ASCII
    Write-Host 'AI runtime installation complete.'
} catch {
    Write-Host "ERROR: $_" -ForegroundColor Red
    $exitCode = 1
} finally {
    Stop-Transcript | Out-Null
}
exit $exitCode
