const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {EventEmitter} = require('node:events');
const {controller,payload,digest} = require('../src/updates.cjs');
const {replace,inspect} = require('../src/appimage-update.cjs');

async function setup(t) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'kj-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const image = path.join(dir,'KaraJoy Studio.AppImage');
  const source = path.join(dir,'new');
  fs.writeFileSync(image,'old');
  fs.writeFileSync(source,'new contents');
  const info = {version:'1.0.0',files:[{url:'KaraJoy-Studio-1.0.0-x86_64.AppImage',
    size:12,blockMapSize:3,sha512:await digest(source)}]};
  const {privateKey,publicKey} = crypto.generateKeyPairSync('ed25519');
  info.signature = crypto.sign(null,payload(info,true),privateKey).toString('base64');
  const updater = Object.assign(new EventEmitter(),{
    async checkForUpdates(){ return {isUpdateAvailable:true,updateInfo:info}; },
    async downloadUpdate(){ return [source]; }
  });
  return {image,source,info,control:controller(updater,publicKey,()=>{},image)};
}
const linux = {skip:process.platform !== 'linux'};
test('AppImage preserves filename and updates only after consent',linux,async t=>{
  const {control,image}=await setup(t);
  await control.check();
  control.close();
  assert.equal(fs.readFileSync(image,'utf8'),'old');
  control.arm(true);
  control.close();
  assert.equal(fs.readFileSync(image,'utf8'),'new contents');
  fs.accessSync(image,fs.constants.X_OK);
});
test('AppImage rejects changed block map metadata and Windows payload',linux,async t=>{
  const {control,info}=await setup(t);
  assert.throws(()=>payload(info));
  info.files[0].blockMapSize++;
  await control.check();
  assert.equal(control.state().phase,'failed');
});
test('Cached file tampered after verification leaves original intact',linux,async t=>{
  const {control,image,source}=await setup(t);
  await control.check();
  control.arm(true);
  fs.writeFileSync(source,'changed');
  assert.throws(()=>control.close(),/checksum/);
  assert.equal(fs.readFileSync(image,'utf8'),'old');
});
test('Concurrent replacement and missing source leave current file intact',linux,async t=>{
  const {image,source}=await setup(t);
  const old=inspect(image);
  assert.throws(()=>replace(image,source+'-missing','',old));
  fs.writeFileSync(image+'.tmp','other');
  fs.renameSync(image+'.tmp',image);
  const hash=await digest(source);
  assert.throws(()=>replace(image,source,hash,old),/changed/);
  assert.equal(fs.readFileSync(image,'utf8'),'other');
});
