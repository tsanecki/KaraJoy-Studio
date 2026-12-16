'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const AppImage = require('./appimage-update.cjs');
function payload(info, linux = false) {
  const {version, files} = info;
  const file = files?.[0];
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) ||
      !Array.isArray(files) || files.length !== 1 || info.packages ||
      file.url !== 'KaraJoy-Studio-' + version + (linux ? '-x86_64.AppImage' : '-Windows-x64-AI-Setup.exe') ||
      !Number.isSafeInteger(file.size) || file.size <= 0 ||
      typeof file.sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512) ||
      file.sha2 != null || file.packageInfo != null) throw Error('Invalid release');
  if (linux && (!Number.isSafeInteger(file.blockMapSize) || file.blockMapSize <= 0 ||
      file.blockMapSize + 4 >= file.size || file.blockMapSize > 16777216)) throw Error('Invalid map size');
  const fields = [linux ? 'KaraJoy-Studio/linux-x64/stable' : 'KaraJoy-Studio/win-x64/stable', version, file.url, file.size, file.sha512];
  if (linux) fields.push(file.blockMapSize);
  return Buffer.from(JSON.stringify(fields));
}
async function digest(file) {
  const hash = crypto.createHash('sha512');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('base64');
}
function controller(updater, key, notify, image = null) {
  let original, source, expected;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.disableWebInstaller = true;
  updater.allowDowngrade = false;
  updater.allowPrerelease = false;
  updater.on('error', e => console.warn('KaraJoy Studio update:', e.message));
  let phase = 'idle', version = '', armed = false;
  const state = () => ({phase, version, armed});
  function set(next) { phase = next; notify(state()); }
  async function check() {
    if (['checking','downloading','ready'].includes(phase)) return;
    set('checking');
    try {
      if (image) {
        try { original = AppImage.inspect(image); }
        catch { return set('readonly'); }
      }
      const result = await updater.checkForUpdates();
      if (!result) throw Error('No update service');
      if (!result.isUpdateAvailable) return set('current');
      const info = result.updateInfo;
      if (!crypto.verify(null, payload(info, !!image), key, Buffer.from(info.signature,'base64')))
        throw Error('Invalid release signature');
      version = info.version;
      set('downloading');
      const paths = await updater.downloadUpdate();
      if (paths.length !== 1 || fs.statSync(paths[0]).size !== info.files[0].size ||
          await digest(paths[0]) !== info.files[0].sha512)
        throw Error('Incorrect installer hash');
      source = paths[0];
      expected = info.files[0].sha512;
      set('ready');
    } catch (error) {
      console.warn('KaraJoy Studio update:', error.message);
      set('failed');
    }
  }
  return {state, check, arm(value) {
    armed = phase === 'ready' && value === true;
    notify(state());
  }, close() {
    if (!armed || phase !== 'ready') return;
    armed = false;
    if (image) AppImage.replace(image,source,expected,original);
    else updater.quitAndInstall(true, false);
  }};
}

function attach(win, app, ipcMain, trusted) {
  const image = process.platform === 'linux' && process.env.APPIMAGE;
  if (!app.isPackaged || process.arch !== 'x64' ||
      (!image && process.platform !== 'win32') || process.env.PORTABLE_EXECUTABLE_FILE) return;
  const keyPath = path.join(process.resourcesPath,'karajoy-studio-update.pem');
  if (!fs.existsSync(keyPath)) return;
  const key = crypto.createPublicKey(fs.readFileSync(keyPath));
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected Ed25519 key');
  const service = controller(require('electron-updater').autoUpdater, key, state => {
    if (!win.isDestroyed()) win.webContents.send('updates:state', state);
  }, image || null);
  const stamp = path.join(app.getPath('userData'),'last-update-check');
  let last = 0;
  try { last = Number(fs.readFileSync(stamp,'utf8')) || 0; } catch {}
  function check() {
    last = Date.now();
    fs.promises.writeFile(stamp,String(last)).catch(() => {});
    void service.check();
  }
  ipcMain.handle('updates:action', (event, action) => {
    trusted(event,win);
    if (action === 'check') check();
    if (typeof action === 'boolean') service.arm(action);
    return service.state();
  });
  const daily = () => {
    if (Date.now() < last || Date.now() - last >= 86400000) check();
  };
  const delay = setTimeout(daily,12000);
  const timer = setInterval(daily,3600000);
  win.once('closed', () => {
    clearInterval(timer);
    clearTimeout(delay);
    try { service.close(); }
    catch (err) {
      console.warn('AppImage update failed', err.message);
      require('electron').dialog.showErrorBox('KaraJoy Studio','Nie udało się podmienić AppImage. Sprawdź wolne miejsce i prawa do katalogu.');
    }
  });
  return true;
}
module.exports = {controller, attach, payload, digest};
