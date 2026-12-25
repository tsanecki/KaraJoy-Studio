const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const png = 'src/assets/icons/512x512.png';
const ico = 'src/assets/icons/karajoy-studio.ico';

test('Studio assets contain a 512px PNG and all seven Windows icon sizes', () => {
  const image = read(png);
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(image.readUInt32BE(16), 512);
  assert.equal(image.readUInt32BE(20), 512);
  const icon = read(ico);
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);
  assert.equal(icon.readUInt16LE(4), 7);
  const sizes = [];
  for (let i = 0; i < 7; i++) {
    const entry = 6 + 16 * i;
    const width = icon[entry] || 256;
    assert.equal(icon[entry + 1] || 256, width);
    assert.ok(icon.readUInt32LE(entry + 12) + icon.readUInt32LE(entry + 8) <= icon.length);
    sizes.push(width);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 24, 32, 48, 64, 128, 256]);
});

test('default, AI, AppImage and Windows release builds resolve the Studio icons', () => {
  const pkg = JSON.parse(read('package.json'));
  const ai = JSON.parse(read('build/windows/electron-builder.json'));
  // Evaluate the real config modules without requiring local release credentials.
  const loadConfig = (file, dependencies) => {
    const module = {exports: {}};
    vm.runInNewContext(read(file).toString(), {
      module,
      require: name => {
        assert.ok(Object.hasOwn(dependencies, name), name);
        return dependencies[name];
      }
    });
    return module.exports;
  };
  const release = loadConfig('release-config.cjs', {
    './build/windows/electron-builder.json': ai,
    './release-settings.cjs': () => ({baseUrl: 'https://example.invalid'})
  });
  const appimage = loadConfig('appimage-config.cjs', {
    './package.json': pkg,
    './release-config.cjs': release
  });
  for (const config of [pkg.build, ai, release, appimage]) {
    assert.equal(config.win.icon, ico);
    assert.equal(config.linux.icon, png);
    assert.equal(config.mac.icon, png);
    assert.equal(config.nsis.installerIcon, ico);
    assert.equal(config.nsis.uninstallerIcon, ico);
    assert.ok(config.files.includes('src/**/*'));
  }
  const main = read('src/main.cjs').toString();
  assert.match(main, /new BrowserWindow\(\{icon:iconPath,/);
  assert.match(main, /'assets','icons',process\.platform==='win32'\?'karajoy-studio\.ico':'512x512\.png'/);
  const html = read('src/index.html').toString();
  assert.ok(html.includes('rel="icon" type="image/png" href="assets/icons/512x512.png"'));
  assert.ok(html.includes('<img src="assets/icons/512x512.png"'));
  const zip = read('build-windows.sh').toString();
  assert.ok(zip.includes('--config.win.signExecutable=false'));
  assert.ok(!zip.includes('--config.win.signAndEditExecutable=false'));
});
