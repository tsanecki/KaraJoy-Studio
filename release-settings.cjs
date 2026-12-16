'use strict';
const fs = require('node:fs');
const path = require('node:path');
function settings() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(__dirname,'.karajoy-studio-release.json'),'utf8'));
  } catch {
    throw Error('Brak lub błędny .karajoy-studio-release.json. Skorzystaj z .karajoy-studio-release.example.json.');
  }
  const {baseUrl,remoteDir,sshPort} = data || {};
  if (typeof baseUrl !== 'string' || !/^https:\/\/[a-zA-Z0-9.-]+(:[0-9]+)?(\/[a-zA-Z0-9._~-]+)*\/?$/.test(baseUrl)
      || !URL.canParse(baseUrl) || /\s/.test(baseUrl))
    throw Error('Nieprawidłowy baseUrl. Podaj adres HTTPS bez danych logowania.');
  if (typeof remoteDir !== 'string' || !/^(\/[a-zA-Z0-9._-]+)+\/?$/.test(remoteDir)
      || /\s/.test(remoteDir) || [remoteDir,baseUrl].some(s=>s.split('/').some(x=>x==='.' || x==='..')))
    throw Error('Nieprawidłowy katalog publikacji.');
  if (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535)
    throw Error('Nieprawidłowy port SSH.');
  return {baseUrl:baseUrl.replace(/\/$/,''),remoteDir:remoteDir.replace(/\/$/,''),sshPort};
}
module.exports = settings;
if (require.main === module) {
  try {
    const {baseUrl,remoteDir,sshPort} = settings();
    console.log([baseUrl,remoteDir,sshPort].join(' '));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
