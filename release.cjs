'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {digest,payload} = require('./src/updates.cjs');
const {version} = require('./package.json');
const linux = process.argv[3] === 'appimage';
if (process.argv[3] && process.argv[3] !== 'appimage') throw Error('Expected appimage or no platform argument');
const pem = 'dist/karajoy-studio-update.pem';
const secret = process.env.KARAJOY_STUDIO_KEY || path.join(require('node:os').homedir(),'.config/karajoy-studio/release.pem');
async function run(command) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Stable version required');
  if (command === 'init') {
    fs.mkdirSync(path.dirname(secret),{recursive:true, mode:0o700});
    const {privateKey} = crypto.generateKeyPairSync('ed25519');
    fs.writeFileSync(secret,privateKey.export({format:'pem',type:'pkcs8'}),{flag:'wx',mode:0o600});
    console.log('Klucz Studio utworzony w '+secret);
    return;
  }
  const config = require(linux ? './appimage-config.cjs' : './release-config.cjs');
  const out = config.directories.output;
  const url = 'KaraJoy-Studio-' + version + (linux ? '-x86_64.AppImage' : '-Windows-x64-AI-Setup.exe');
  const exe = path.join(out,url);
  const manifest = path.join(out,linux ? 'latest-linux.yml' : 'latest.yml');
  const key = crypto.createPrivateKey(fs.readFileSync(secret));
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected Ed25519 key');
  const pub = crypto.createPublicKey(key).export({format:'pem',type:'spki'});
  if (command === 'previous') {
    const old = JSON.parse(fs.readFileSync(0,'utf8'));
    if (!crypto.verify(null,payload(old,linux),pub,Buffer.from(old.signature,'base64')))
      throw Error('Published release uses a different signing key or is damaged');
    const before = old.version.split('.').map(Number);
    const diff = version.split('.').map((v,i)=>Number(v)-before[i]).find(n=>n!==0);
    if (diff < 0) throw Error('Cannot publish older version');
    if (!diff && old.files[0].sha512 !== (await digest(exe))) throw Error('Version already used');
    return;
  }
  if (command === 'prepare') {
    fs.mkdirSync(out,{recursive:true});
    fs.writeFileSync(pem,pub);
    for (const file of [exe,exe+'.blockmap',manifest]) fs.rmSync(file,{force:true});
    return;
  }
  if (fs.readFileSync(path.join(out,linux ? 'linux-unpacked' : 'win-unpacked','resources/karajoy-studio-update.pem'),'utf8') !== pub ||
      !fs.readFileSync(path.join(out,linux ? 'linux-unpacked' : 'win-unpacked','resources/app-update.yml'),'utf8').includes(config.publish.url))
    throw Error('Check embedded update configuration');
  const file = {url, size:fs.statSync(exe).size, sha512:await digest(exe)};
  const zlib = require('node:zlib');
  let map, end = file.size;
  if (linux) {
    const fd = fs.openSync(exe,'r');
    try {
      const tail = Buffer.alloc(4);
      fs.readSync(fd,tail,0,4,file.size-4);
      file.blockMapSize = tail.readUInt32BE();
      payload({version,files:[file]},true);
      end -= file.blockMapSize + 4;
      const data = Buffer.alloc(file.blockMapSize);
      fs.readSync(fd,data,0,data.length,end);
      map = JSON.parse(zlib.inflateRawSync(data));
    } finally { fs.closeSync(fd); }
  } else map = JSON.parse(zlib.gunzipSync(fs.readFileSync(exe+'.blockmap')));
  if (!map.files?.length || map.files.at(-1).offset + map.files.at(-1).sizes.reduce((a,b)=>a+b,0) !== end)
    throw Error('Invalid blockmap');
  if (command === 'sign') {
    const info = {version, files:[file], path:url, sha512:file.sha512, releaseDate:new Date().toISOString()};
    info.signature = crypto.sign(null,payload(info,linux),key).toString('base64');
    const temp = manifest+'.'+process.pid+'.tmp';
    fs.writeFileSync(temp, JSON.stringify(info,null,2)+'\n',{flag:'wx'});
    fs.renameSync(temp,manifest);
  } else if (command !== 'verify') throw Error('Use init, prepare, sign or verify');
  const info = JSON.parse(fs.readFileSync(manifest,'utf8'));
  if (info.path !== file.url || info.sha512 !== file.sha512 || info.version !== version || JSON.stringify(info.files)!==JSON.stringify([file]) ||
      !crypto.verify(null,payload(info,linux),pub,Buffer.from(info.signature,'base64'))) throw Error('Bad release');
}
run(process.argv[2]).catch(e => { console.error(e.message); process.exitCode = 1; });
