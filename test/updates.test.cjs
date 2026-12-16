const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {EventEmitter} = require('node:events');
const {controller,payload,digest} = require('../src/updates.cjs');

async function fixture() {
  const keys = crypto.generateKeyPairSync('ed25519');
  const info = {version:'1.2.3',files:[{url:'KaraJoy-Studio-1.2.3-Windows-x64-AI-Setup.exe',
    size:require('node:fs').statSync(__filename).size,sha512:await digest(__filename)}]};
  info.signature = crypto.sign(null,payload(info),keys.privateKey).toString('base64');
  const updater = Object.assign(new EventEmitter(),{
    downloads:0, installs:0,
    async checkForUpdates(){ return {isUpdateAvailable:true,updateInfo:info}; },
    async downloadUpdate(){ this.downloads++; return [__filename]; },
    quitAndInstall(){ this.installs++; }
  });
  const control = controller(updater,keys.publicKey,()=>{});
  return {control,updater,info};
}
test('Only explicit consent at shutdown permits installation',async()=>{
  const {control,updater}=await fixture();
  assert.equal(updater.autoInstallOnAppQuit,false);
  assert.equal(updater.autoDownload,false);
  await Promise.all([control.check(),control.check()]);
  assert.equal(updater.downloads,1);
  assert.equal(control.state().phase,'ready');
  control.close();
  control.arm(true);
  control.arm(false);
  control.close();
  assert.equal(updater.installs,0);
  control.arm(true);
  control.close();
  assert.equal(updater.installs,1);
});
test('Reject tampered release before download',async()=>{
  const {control,updater,info}=await fixture();
  info.files[0].size++;
  await control.check();
  assert.equal(control.state().phase,'failed');
  assert.equal(updater.downloads,0);
});
test('Reject changed installer',async()=>{
  const {control,updater}=await fixture();
  updater.downloadUpdate=async()=>[require.resolve('../src/updates.cjs')];
  await control.check();
  assert.equal(control.state().phase,'failed');
  control.arm(true);
  control.close();
  assert.equal(updater.installs,0);
});
test('Offline failure allows another check',async()=>{
  const {control,updater}=await fixture();
  updater.checkForUpdates=async()=>{throw Error('offline')};
  await control.check();
  assert.equal(control.state().phase,'failed');
  updater.checkForUpdates=async()=>({isUpdateAvailable:false});
  await control.check();
  assert.equal(control.state().phase,'current');
});
