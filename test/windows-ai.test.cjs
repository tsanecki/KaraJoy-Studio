'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {runtimeConfig}=require('../src/ai-runner.cjs');
const base=path.join('mock','resources');const win=path.join(base,'win-ai');
test('Windows installer selects bundled Python, private FFmpeg and prefetch caches',()=>{
 const env={Path:'old',LOCALAPPDATA:path.join('mock','local'),PYTHONPATH:'foreign',HF_HUB_CACHE:'foreign'};
 const r=runtimeConfig({platform:'win32',resourcesPath:base,env,exists:()=>true});
 assert.equal(r.exe,path.join(win,'python','python.exe'));assert.equal(r.bundled,true);
 assert.equal(r.env.Path,path.join(base,'ffmpeg')+';old');assert.equal(r.env.PYTHONPATH,undefined);assert.equal(r.env.HF_HUB_CACHE,undefined);
 assert.equal(r.env.HF_HOME,path.join(env.LOCALAPPDATA,'KaraJoyStudio','AI','models','huggingface'));
 assert.equal(r.env.TORCH_HOME,path.join(env.LOCALAPPDATA,'KaraJoyStudio','AI','models','torch'));
 assert.equal(env.Path,'old');
});
test('Incomplete Windows AI setup does not silently use system Python',()=>{
 assert.throws(()=>runtimeConfig({platform:'win32',resourcesPath:base,env:{},exists:p=>p===win}),/instalator/);
});
test('Explicit interpreter override and ordinary Linux development remain supported',()=>{
 assert.equal(runtimeConfig({platform:'win32',resourcesPath:base,env:{KARAJOY_PYTHON:'custom.exe'},exists:()=>true}).exe,'custom.exe');
 assert.equal(runtimeConfig({platform:'linux',resourcesPath:base,env:{},exists:()=>true}).exe,'python3');
 assert.equal(runtimeConfig({platform:'linux',env:{KARAJOY_PYTHON:'/opt/python'}}).exe,'/opt/python');
});
