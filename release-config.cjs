'use strict';
// Inherit Studio's AI bootstrap, FFmpeg and per-user NSIS identity.
const config = require('./build/windows/electron-builder.json');
module.exports = {
  ...config,
  directories: {...config.directories, output:'dist/windows-release'},
  extraResources: [...config.extraResources,
    {from:'dist/karajoy-studio-update.pem',to:'karajoy-studio-update.pem'}],
  nsis: {...config.nsis, differentialPackage:'store-asar'},
  publish: {provider:'generic',url:require('./release-settings.cjs')().baseUrl+'/',useMultipleRangeRequest:false}
};
