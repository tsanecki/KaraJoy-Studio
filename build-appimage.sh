#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'Linux x86_64 required' >&2; exit 1; }
[[ $# == 0 || ( $# == 1 && $1 == --release ) ]] || { echo 'Usage: bash build-appimage.sh [--release]' >&2; exit 2; }
node release.cjs prepare appimage
npm ci --include=dev
npm run check
npm test
./node_modules/.bin/electron-builder --config appimage-config.cjs --linux AppImage --x64 --publish never
node release.cjs sign appimage
echo 'Ready in dist/appimage-release'
