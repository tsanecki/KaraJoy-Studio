// Synchronize the pinned player scene renderer and KJ/KFN implementation.
// Usage: node scripts/sync-player.cjs [path/to/KaraJoy]
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const hashes = require('./player-sha.json');
const pins = require('./player-text-pins.json');

const src = path.join(__dirname, '../src');
const upstream = path.join(src, 'upstream');
const local = process.argv[2];
const browserModules = ['timeline.js', 'text-effects.js', 'text-particles.js', 'cdg.js',
  'pagination.js', 'sprite.js', 'lyric-guides.js', 'instrumental-breaks.js',
  'media-effects.js', 'milkdrop.js', 'milkdrop-render.js'];
const codecModules = ['kj.cjs', 'zip.cjs', 'import.cjs', 'video.cjs', 'kfn-effects.cjs',
  'kfn-media.cjs', 'kfn-metadata.cjs', 'kfn-milkdrop.cjs', 'kfn-sprites.cjs', 'kar.cjs', 'midi-audio.cjs'];
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const blob = (bytes) => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
const destination = (name) => path.join(src, pins.visualModules[name] || 'upstream/' + name);

async function read(name) {
  const bundled = pins.bundledModules.includes(name);
  let bytes;
  // Bundled modules can include player changes pending in the workspace.
  if (bundled || local) {
    bytes = await fs.readFile(bundled ? destination(name) : path.join(local, 'src', name));
    if (blob(bytes) !== hashes[name]) bytes = Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'));
  } else {
    const url = `https://raw.githubusercontent.com/tsanecki/KaraJoy/${pins.commit}/src/${name}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw Error(`${name}: HTTP ${response.status}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (blob(bytes) !== hashes[name]) throw Error(`${name}: hash mismatch for the pinned player source`);
  return bytes.toString('utf8');
}

async function readSceneRenderer() {
  let fragment;
  if (local) {
    const renderer = (await fs.readFile(path.join(local, 'src/renderer.js'), 'utf8')).replace(/\r\n/g, '\n');
    const start = renderer.indexOf('function text(');
    const end = renderer.indexOf('function fmt(', start);
    if (start >= 0 && end > start) fragment = renderer.slice(start, end);
  } else {
    fragment = await fs.readFile(path.join(upstream, 'render-functions.txt'), 'utf8');
  }
  if (!fragment || sha256(fragment) !== pins.renderFragmentSha256)
    throw Error('renderer.js: scene renderer fragment mismatch');
  return fragment;
}

async function sync() {
  // Only shared scene code is bundled. Playback injects its automatic word effects outside the scene renderer.
  const modules = [...browserModules, ...codecModules, ...Object.keys(pins.visualModules)];
  const sources = new Map(await Promise.all(modules.map(async (name) => [name, await read(name)])));
  const fragment = await readSceneRenderer();

  const adapter = await fs.readFile(path.join(__dirname, 'renderer-adapter.txt'), 'utf8');
  const bundle = browserModules.map((name) => sources.get(name)).join('\n;\n') +
    '\n;\n' + adapter.replace('/* PLAYER_RENDER_FUNCTIONS */', () => fragment);
  new vm.Script(bundle, { filename: 'browser.js' });

  await fs.mkdir(upstream, { recursive: true });
  for (const [name, text] of sources) await fs.writeFile(destination(name), text);
  await fs.writeFile(path.join(upstream, 'render-functions.txt'), fragment);
  await fs.writeFile(path.join(upstream, 'browser.js'), bundle);
  await fs.writeFile(path.join(upstream, 'revision.json'), JSON.stringify({
    commit: pins.commit,
    source: 'https://github.com/tsanecki/KaraJoy',
    renderFragment: { length: fragment.length, sha256: pins.renderFragmentSha256 },
  }) + '\n');
  console.log('KaraJoy scene renderer and codecs synchronized.');
}

sync().catch((error) => { console.error(error.message); process.exitCode = 1; });
