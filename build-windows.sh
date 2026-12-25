#!/usr/bin/env bash
# Cross-build Windows x64 NSIS installer with AI runtime bootstrap.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
ROOT="$PWD"
if [[ $(uname -s) != Linux || $(uname -m) != x86_64 ]]; then
  echo 'Run on x86_64 Linux.' >&2; exit 1
fi
usage() {
  echo 'Usage: bash build-windows.sh [--release] [--docker|--local] | --prepare-only | --exe | --zip'
}
release=0
mode=''
for arg in "$@"; do
  case "$arg" in
    --help|-h) usage; exit 0 ;;
    --release) release=1 ;;
    --exe|--zip|--docker|--local|--prepare-only)
      [[ -z "$mode" ]] || { usage >&2; exit 2; }
      mode="$arg" ;;
    *) usage >&2; exit 2 ;;
  esac
done
if [[ "$mode" == --zip || "$mode" == --exe ]]; then
  (( release == 0 )) || { usage >&2; exit 2; }
  if [[ "$mode" == --zip ]]; then
    # Editor-only portable archive. AI setup requires the installer.
    # Skip signing, but keep resource editing so the Studio icon is embedded in the EXE.
    node -e 'if (+process.versions.node.split(".")[0]<22) process.exit(1)' || exit 1
    npm ci --include=dev
    npm run check
    npm test
    ./node_modules/.bin/electron-builder --win zip --x64 --publish never \
      --config.win.signExecutable=false --config.directories.output=dist/windows-x64-zip \
      --config.win.artifactName='KaraJoy-Studio-${version}-Windows-x64.zip'
    version=$(node -p 'require("./package.json").version')
    (cd dist/windows-x64-zip && sha256sum "KaraJoy-Studio-$version-Windows-x64.zip" > SHA256SUMS.txt)
    exit 0
  fi
  mode=--local
fi
if (( release )); then
  [[ "$mode" != --prepare-only ]] || { usage >&2; exit 2; }
  mode=${mode:---local}
  node -e 'if (+process.versions.node.split(".")[0]<22) process.exit(1)' || { echo 'Node.js 22+ required on host' >&2; exit 1; }
  node release.cjs prepare
else
  mode=${mode:---docker}
fi
for cmd in curl sha256sum tar unzip python3; do command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }; done
if [[ "$mode" == --docker ]]; then command -v docker >/dev/null || { echo 'Install Docker, or use --local with Wine.' >&2; exit 1; }; fi
if [[ "$mode" == --local ]]; then
  export WINEPREFIX="${WINEPREFIX:-${XDG_CACHE_HOME:-$HOME/.cache}/karajoy/wine-build-v1}"
  mkdir -p -- "$WINEPREFIX"
  for cmd in node npm wine; do command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }; done
  node -e 'if (+process.versions.node.split(".")[0]<22) process.exit(1)' || { echo 'Node.js 22+ required' >&2; exit 1; }
fi
CACHE="${KARAJOY_BUILD_CACHE:-$ROOT/.build-cache}"
mkdir -p "$CACHE" vendor
CACHE=$(cd "$CACHE" && pwd)
# Pin the portable Windows runtime to a published, immutable release and hash.
PY_RELEASE=20261211
PY_ARCHIVE='cpython-3.11.18+20261211-x86_64-pc-windows-msvc-install_only.tar.gz'
PY_SHA=8b5c2975a210b47741382af0ed9d9308e7bb019600132b9eb6486d261f3fdd13
fetch() {
  local url=$1 file=$2
  if [[ ! -s "$file" ]]; then
    curl --fail --location --retry 3 --proto '=https' --tlsv1.2 -o "$file.part" "$url"
    mv -- "$file.part" "$file"
  fi
}
verify() { printf '%s  %s\n' "$1" "$2" | sha256sum -c -; }
fetch "https://github.com/astral-sh/python-build-standalone/releases/download/$PY_RELEASE/$PY_ARCHIVE" "$CACHE/$PY_ARCHIVE"
verify "$PY_SHA" "$CACHE/$PY_ARCHIVE"
# Gyan release essentials includes FFmpeg/FFprobe and accompanying license docs.
# Fetch matching published checksum, then validate the archive.
FF_BASE=https://www.gyan.dev/ffmpeg/builds
FF_ZIP="$CACHE/ffmpeg-release-essentials.zip"
fetch "$FF_BASE/ffmpeg-release-essentials.zip" "$FF_ZIP"
fetch "$FF_BASE/ffmpeg-release-essentials.zip.sha256" "$FF_ZIP.sha256"
FF_SHA=$(python3 - "$FF_ZIP.sha256" <<'PY'
import re,sys
s=open(sys.argv[1]).read()
m=re.search(r'\b[0-9a-fA-F]{64}\b',s)
if not m: raise SystemExit('Invalid FFmpeg SHA-256 file')
print(m.group(0))
PY
)
verify "$FF_SHA" "$FF_ZIP"
# Official Microsoft installer is additionally checked for Authenticode on Windows.
fetch 'https://aka.ms/vc14/vc_redist.x64.exe' "$CACHE/vc_redist.x64.exe"
stage=$(mktemp -d "$ROOT/vendor/.stage.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/win-ai" "$stage/ffmpeg" "$stage/python-extract" "$stage/ff-extract"
tar -xzf "$CACHE/$PY_ARCHIVE" -C "$stage/python-extract" --no-same-owner --no-same-permissions
# The archive has a python/ root. Preserve the entire distribution including licenses.
cp -a "$stage/python-extract/python" "$stage/win-ai/python"
test -f "$stage/win-ai/python/python.exe"
unzip -q "$FF_ZIP" -d "$stage/ff-extract"
ffexe=$(find "$stage/ff-extract" -type f -path '*/bin/ffmpeg.exe' -print -quit)
test -n "$ffexe"
ffroot=$(dirname "$(dirname "$ffexe")")
# Preserve documentation/license files (and original bin contents).
cp -a "$ffroot/." "$stage/ffmpeg/"
mv -- "$stage/ffmpeg/bin/ffmpeg.exe" "$stage/ffmpeg/bin/ffprobe.exe" "$stage/ffmpeg/"
rm -rf -- "$stage/ffmpeg/bin"
cp -a "$CACHE/vc_redist.x64.exe" "$stage/win-ai/"
cp -a README-WINDOWS.md "$stage/win-ai/README-WINDOWS.md"
cp -a build/windows/setup-ai.ps1 build/windows/prefetch-models.py build/windows/constraints.txt src/ai/requirements.txt "$stage/win-ai/"
printf 'python_archive=%s\npython_sha256=%s\nffmpeg_url=%s\nffmpeg_sha256=%s\n' "$PY_ARCHIVE" "$PY_SHA" "$FF_BASE/ffmpeg-release-essentials.zip" "$FF_SHA" > "$stage/win-ai/sources.txt"
rm -rf -- vendor/win-ai vendor/ffmpeg
mv -- "$stage/win-ai" "$stage/ffmpeg" vendor/
if [[ "$mode" == --prepare-only ]]; then echo 'Windows runtime resources prepared.'; exit 0; fi
build_script=build:win:ai
if (( release )); then build_script=build:win:release; fi
if [[ "$mode" == --docker ]]; then
  # Isolate Linux node_modules in a temporary Docker volume, and reuse downloads.
  docker run --rm --platform linux/amd64 \
    -v "$ROOT:/project" -v /project/node_modules -e STUDIO_BUILD="$build_script" \
    -v "$CACHE:/root/.cache/karajoy" \
    -e ELECTRON_CACHE=/root/.cache/karajoy/electron \
    -e ELECTRON_BUILDER_CACHE=/root/.cache/karajoy/electron-builder \
    -w /project "${KARAJOY_BUILDER_IMAGE:-electronuserland/builder:wine}" \
    bash -lc 'set -e; npm ci --include=dev; npm run check; npm test; npm run "$STUDIO_BUILD"'
else
  npm ci --include=dev
  npm run check
  npm test
  npm run "$build_script"
fi
if (( release )); then
  node release.cjs sign
  echo 'Ready in dist/windows-release'
  exit 0
fi
find dist -maxdepth 1 -name 'KaraJoy-Studio-*-Windows-x64-AI-Setup.exe' -type f -print -exec sha256sum {} \;
