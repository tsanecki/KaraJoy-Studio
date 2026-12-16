'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {spawnSync} = require('node:child_process');
const {version} = require('../package.json');

for (const linux of [false,true]) {
  const target = linux ? 'appimage' : 'windows';
  test('Studio release round trip with local publish simulation: '+target,
    {skip: process.platform !== 'linux'}, t => {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'studio-release-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const local = file=>path.join(dir,file);
    for (const file of ['package.json','release-settings.cjs','release-config.cjs','appimage-config.cjs',
      'release.cjs','src/updates.cjs','src/appimage-update.cjs','build/windows/electron-builder.json',
      'publish-'+target+'.sh']) {
      fs.mkdirSync(path.dirname(local(file)),{recursive:true});
      fs.copyFileSync(path.join(__dirname,'..',file),local(file));
    }
    const baseUrl = 'https://example.invalid/studio';
    const remoteDir = local('remote');
    const config = local('.karajoy-studio-release.json');
    fs.writeFileSync(config,JSON.stringify({baseUrl,remoteDir,sshPort:22}));
    const env = {...process.env,KARAJOY_STUDIO_KEY:local('test.pem'),PATH:dir+':'+process.env.PATH,
      MOCK_REMOTE:remoteDir};
    const run = (cmd,input,success=true)=>{
      const result = spawnSync(process.execPath,['release.cjs',cmd,...(linux?['appimage']:[])],
        {cwd:dir,env,input,encoding:'utf8'});
      if(success) assert.equal(result.status,0,result.stderr);
      else assert.equal(result.status,1,result.stderr);
    };
    run('init');
    run('init',undefined,false);
    run('prepare');
    const out = local('dist/'+target+'-release/');
    const resources = out+(linux?'linux':'win')+'-unpacked/resources/';
    fs.mkdirSync(resources,{recursive:true});
    const key = 'karajoy-studio-update.pem';
    fs.copyFileSync(local('dist/'+key),resources+key);
    fs.writeFileSync(resources+'app-update.yml','url: '+baseUrl+'/');
    const file = out+'KaraJoy-Studio-'+version+(linux?'-x86_64.AppImage':'-Windows-x64-AI-Setup.exe');
    const map = JSON.stringify({version:'2',files:[{offset:0,sizes:[200]}]});
    fs.writeFileSync(file,Buffer.alloc(200));
    if(linux) {
      const data = zlib.deflateRawSync(map), tail = Buffer.alloc(4);
      tail.writeUInt32BE(data.length);
      fs.appendFileSync(file,Buffer.concat([data,tail]));
    } else fs.writeFileSync(file+'.blockmap',zlib.gzipSync(map));
    run('sign');
    run('verify');
    const name = linux?'latest-linux.yml':'latest.yml';
    const manifest = fs.readFileSync(out+name,'utf8');
    run('previous',manifest);
    run('previous',manifest.replace('KaraJoy-Studio-','KaraJoy-'),false);
    // Keep every network operation inside this temporary directory.
    const stub = (name,script)=>fs.writeFileSync(local(name),'#!/bin/bash\nset -eu\n'+script+'\n',{mode:0o700});
    stub('ssh','[[ $3 == mock ]] && exec bash -ec "$4"');
    stub('rsync','for file; do case "$file" in KaraJoy-Studio-*|latest*.yml) cp "$file" "$MOCK_REMOTE/";; esac; done');
    stub('curl','url=${!#}; file=${url##*/}; case "$file" in latest*) cat "$MOCK_REMOTE/${file%%[?]*}";; *) test -f "$MOCK_REMOTE/$file"; echo "$RANGE_CODE";; esac');
    for(const code of ['200','206','206']) {
      const result = spawnSync('bash',['publish-'+target+'.sh','mock'],
        {cwd:dir,env:{...env,RANGE_CODE:code},encoding:'utf8'});
      assert.equal(result.status,code==='206'?0:1,result.stderr);
      assert.equal(fs.existsSync(remoteDir+'/.publish-lock'),false);
      if(code==='200') assert.equal(fs.existsSync(remoteDir+'/'+name),false);
      else assert.equal(fs.readFileSync(remoteDir+'/'+name,'utf8'),manifest);
    }
    const fd = fs.openSync(file,'r+');
    fs.writeSync(fd,Buffer.from([1]),0,1,0);
    fs.closeSync(fd);
    run('verify',undefined,false);
    run('previous',manifest,false);
    env.KARAJOY_STUDIO_KEY = local('other.pem');
    run('init');
    run('previous',manifest,false);
  });
}
