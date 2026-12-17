# KaraJoy Studio 0.4.2 — Windows x64 AI installer

This document describes the optional Windows installer that bundles a private CPU Python environment and the dependencies used by KaraJoy Studio's AI Assistant.

## Build on Linux (x86_64)

The default build uses Docker image `electronuserland/builder:wine`; Wine and Node.js do not need to be installed on the host. You need Docker with access for the current user, internet access, `curl`, `tar`, `unzip`, `sha256sum`, and Python 3 for checksum reporting.

```bash
sudo apt update
sudo apt install docker.io curl unzip python3 ca-certificates
sudo systemctl enable --now docker
cd KaraJoy-Studio-0.4.2
chmod +x build-windows.sh
./build-windows.sh
```

The result is `dist/KaraJoy-Studio-0.4.2-Windows-x64-AI-Setup.exe` and, when produced by electron-builder, a blockmap. The script prints the installer SHA-256. Docker-created files may belong to root; change ownership only for `dist` and `.build-cache` if needed.

Alternatively install Node.js 22+, npm, and Wine locally, then run `./build-windows.sh --local`. `./build-windows.sh --prepare-only` prepares `vendor/` without building. After that, `npm install` and `npm run build:win:ai` build with the prepared environment. `npm run build:win:editor-only` remains the no-AI variant.

`KARAJOY_BUILDER_IMAGE` pins the Docker image to a tag or digest. `KARAJOY_BUILD_CACHE` changes the download cache location. The script does not copy Linux Python or Linux wheels into the Windows installer.

## What the Windows installer does

- Installs the Electron application and a private 64-bit Python 3.11 distribution.
- Installs FFmpeg and FFprobe and, when needed, the Microsoft Visual C++ Redistributable (UAC may appear).
- Installs CPU PyTorch/TorchAudio 2.5.1, faster-whisper, Demucs, librosa, SoundFile, and dependencies in the private Python environment.
- Verifies Python imports, forced-alignment APIs, and FFmpeg/FFprobe.
- Asks whether to download Whisper small, Demucs htdemucs, and optionally experimental MMS models. Other Whisper models can be downloaded from the editor.
- Finds its private interpreter, FFmpeg, and model cache automatically. It does not modify system Python or `PATH`.

This is an online setup installer, not a complete offline package. Reserve roughly 10–15 GB, depending on selected models. CUDA is not installed; the CPU build does not require an NVIDIA GPU. Advanced users may set `KARAJOY_PYTHON` to a separately configured GPU environment.

## Diagnostics and reinstall

Logs are written to `%LOCALAPPDATA%\KaraJoyStudio\AI\setup.log` and `setup-native.log`. If setup fails, the AI environment is not marked ready; rerun the installer. To repair from PowerShell, run the script from the installed `resources\win-ai` directory:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-ai.ps1 -IncludeMMS
```

Without `-IncludeMMS`, only the default Whisper and Demucs models are prepared. `-SkipModels` installs libraries without models. Model cache is stored in `%LOCALAPPDATA%\KaraJoyStudio\AI\models` and is not removed during updates or uninstall. Remove that directory manually to reclaim the space.

## Sources and redistribution

- Python: [python-build-standalone releases](https://github.com/astral-sh/python-build-standalone/releases/tag/20261211), with a pinned artifact and SHA-256.
- FFmpeg: [gyan.dev builds](https://www.gyan.dev/ffmpeg/builds/); the downloaded archive and checksum remain in the cache.
- Visual C++: [Microsoft's supported redistributable](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist).
- NSIS: [electron-builder documentation](https://www.electron.build/v26/docs/nsis/).
- PyTorch: [CPU wheels](https://download.pytorch.org/whl/cpu); Python packages: [PyPI](https://pypi.org/).

Before public redistribution, review the licences of Python, FFmpeg (GPLv3), Microsoft components, libraries, and every downloaded model, especially MMS. Models are downloaded from their original sources and are not redistributed in the EXE.

## Verification status

Shell and JavaScript syntax, interpreter selection, model cache handling, and KJ compatibility tests are covered by the repository tests. A native EXE build, clean-machine Windows installation, PowerShell setup, dependency downloads, and full model inference require verification on a Windows x64 machine. The package is not code-signed; Windows may display SmartScreen warnings.
