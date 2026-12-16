const config = require('./package.json').build;
module.exports = {
  ...config,
  toolsets:{appimage:"1.0.3"},
  directories: {output:'dist/appimage-release'},
  linux: {...config.linux, target:['AppImage'], artifactName:'KaraJoy-Studio-${version}-x86_64.AppImage'},
  extraResources:[{from:'dist/karajoy-studio-update.pem',to:'karajoy-studio-update.pem'}],
  publish: require('./release-config.cjs').publish
};
