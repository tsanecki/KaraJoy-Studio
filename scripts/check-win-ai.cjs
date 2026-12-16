'use strict';
const fs=require('node:fs');
for(const p of ['vendor/win-ai/python/python.exe','vendor/win-ai/setup-ai.ps1','vendor/win-ai/requirements.txt','vendor/win-ai/constraints.txt','vendor/win-ai/prefetch-models.py','vendor/win-ai/vc_redist.x64.exe','vendor/ffmpeg/ffmpeg.exe','vendor/ffmpeg/ffprobe.exe']){
 if(!fs.existsSync(p)||!fs.statSync(p).isFile()){console.error('Missing '+p+'; run ./build-windows.sh first (or --prepare-only).');process.exit(1);}
}
