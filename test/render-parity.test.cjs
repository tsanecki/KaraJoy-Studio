const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const K = require('../src/kj.cjs');
const P = require('../src/upstream/kj.cjs');
const I = require('../src/upstream/import.cjs');
const Z = require('../src/upstream/zip.cjs');
const { demo } = require('../examples/generate.cjs');

const source = (name) => fs.readFileSync(path.join(__dirname, '../src/upstream', name), 'utf8');
const player = process.env.KARAJOY_PLAYER_ROOT;
const playerSource = (name) => player ? fs.readFileSync(path.join(player, 'src', name), 'utf8') : source(name);
const modules = ['timeline.js', 'text-effects.js', 'text-particles.js', 'cdg.js', 'pagination.js',
  'sprite.js', 'lyric-guides.js', 'media-effects.js', 'milkdrop.js', 'milkdrop-render.js'];
function sceneRenderer() {
  if (!player) return source('render-functions.txt');
  const text = playerSource('renderer.js');
  return text.slice(text.indexOf('function text('), text.indexOf('function fmt('));
}

function canvas() {
  const calls = [], stack = [];
  const ctx = {
    globalAlpha: 1, font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
    measureText(text) { return { width: text.length * 20 }; },
    save() { stack.push({ ...this }); },
    restore() { assert.ok(stack.length); Object.assign(this, stack.pop()); },
    fillText(text, ...point) { calls.push(['fillText', text, this.fillStyle, this.globalAlpha, this.font, ...point]); },
    strokeText(text, ...point) { calls.push(['strokeText', text, this.strokeStyle, this.globalAlpha, ...point]); },
    drawImage(image, ...args) {
      calls.push(['drawImage', image.src ?? image.calls.slice(), this.globalAlpha, ...args]);
    },
    fill(rule) { calls.push(['fill', rule, this.fillStyle, this.globalAlpha]); },
  };
  for (const name of ['resetTransform', 'clearRect', 'fillRect', 'strokeRect', 'translate', 'rotate', 'scale',
    'rect', 'clip', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'ellipse', 'arc', 'bezierCurveTo', 'stroke']) {
    ctx[name] = (...args) => {
      assert.ok(args.every(Number.isFinite), name + ' ' + args);
      calls.push([name, ...args]);
    };
  }
  return { width: 1280, height: 720, getContext: () => ctx, ctx, calls, stack };
}

function contexts() {
  class Image {
    complete = true;
    naturalWidth = 640;
    naturalHeight = 360;
  }
  const sandbox = { Image, HTMLVideoElement: class {}, document: { createElement: () => canvas() } };
  const studio = vm.createContext({ ...sandbox });
  vm.runInContext(source('browser.js'), studio);
  const reference = vm.createContext({ ...sandbox });
  vm.runInContext(modules.map(playerSource).join('\n;\n') +
    '\n;let canvas,ctx,song; const media=new Map();let lyricPreferences=LyricGuides.normalize();' +
    'const visualAudio=MilkDrop.silence(); const status=(s)=>{throw Error(s);};\n' +
    sceneRenderer() + '\nglobalThis.drawReference=(c,p,t,preferences,images)=>{' +
    'canvas=c;ctx=c.getContext("2d");song=p;lyricPreferences=LyricGuides.normalize(preferences);' +
    'for (const [id,src] of images||[]) { const image=new Image();image.src=src;media.set("asset:"+id,image); }' +
    'return renderStage(t,false,1);};', reference);
  return {
    studio: studio.PlayerPreview,
    drawReference: reference.drawReference,
  };
}

function project(layout) {
  const common = 'Font=Verdana*22\nActiveColor=#80FF00FF\nInactiveColor=#FFFFFFFF\nIsFill=1\nIsFade=1';
  const config = {
    diagonal: 'ID=1\nFont=Times New Roman*790\nTrajectory=BottomRightToTopLeft*1*1*1*1\nSelTextEffect=ZoomOutAndIn*2*1*1*1\nIsFill=0',
    scroll: 'ID=1\nTrajectory=PlainBottomToTop*1*1*1*1\nSelTextEffect=NoEffect*1*1*1*1',
    voice: 'ID=2\nFixed=0\nPreview=0\nLineCount=1',
    voicePair: 'ID=2\nFixed=0\nPreview=0\nLineCount=2',
    voicePairSeparated: 'ID=2\nFixed=0\nPreview=0\nLineCount=4\nOffsetY=-230',
    caption: 'ID=2\nFixed=0\nPreview=0\nLineCount=4\nActiveColor=#FFFFFFFF',
  }[layout];
  const lyrics = layout === 'voicePairSeparated'
    ? 'Text0=aa/bb\nText1=cc/dd\nText2=\nText3=ee/ff\nText4=gg/hh\nSync0=1000,1100,1500,1600,1800,1900,2100,2200'
    : 'Text0=aa/bb\nText1=cc/dd\nText2=ee/ff\nSync0=1000,1100,1500,1600,1800,1900';
  const ini = '[General]\n[Eff1]\n' + common + '\n' + config + '\n' + lyrics;
  const sourceKfn = Z.pack(new Map([['Song.ini', Buffer.from(ini)], ['a.mp3', Buffer.from('ID3')]]));
  const imported = P.decode(P.encode(I.importKfn(sourceKfn, 'test.kfn')));
  if (player) {
    const playerImporter = require(path.resolve(player, 'src/import.cjs'));
    const playerCodec = require(path.resolve(player, 'src/kj.cjs'));
    const direct = playerCodec.decode(playerCodec.encode(playerImporter.importKfn(sourceKfn, 'test.kfn')));
    assert.deepEqual(imported.scene, direct.scene);
    assert.deepEqual(imported.manifest.requiredFeatures, direct.manifest.requiredFeatures);
  }
  const round = P.decode(K.encode(K.decode(P.encode(imported))));
  assert.deepEqual(round.scene, imported.scene);
  assert.deepEqual(round.manifest, imported.manifest);
  assert.equal(round.scene.layers.find((l) => l.type === 'lyrics').kfnLayout, layout);
  return round;
}

test('Studio and player render native KJ and KFN layouts alike, including backward seek', () => {
  const { studio, drawReference } = contexts();
  const native = project('scroll');
  native.manifest.extensions.source.format = 'KJ';
  for (const p of [native, ...['scroll', 'voice', 'voicePair', 'voicePairSeparated', 'caption', 'diagonal'].map(project)]) {
    const c = canvas(), r = canvas(), first = new Map();
    let drawn = 0;
    for (const t of [0, 8500, 10000, 10500, 16000, 18000, 20000, 22000, 28000, 10000, 8500]) {
      c.calls.length = r.calls.length = 0;
      studio.draw(c, p, t, false, 1, null);
      drawReference(r, p, t);
      assert.deepEqual(c.calls, r.calls, p.scene.layers[0].kfnLayout + ' @ ' + t);
      assert.equal(c.stack.length, 0);
      assert.equal(r.stack.length, 0);
      const fills = c.calls.filter((call) => call[0] === 'fillText');
      drawn += fills.length;
      if (p.scene.layers[0].kfnLayout === 'diagonal') {
        assert.ok(fills.every((call) => call[4].startsWith('italic bold')));
        assert.ok(!c.calls.some((call) => call[0] === 'clip'), 'full-color glyph overhang must not be clipped');
      }
      if (first.has(t)) assert.deepEqual(c.calls, first.get(t), 'seek must not change lyric drawing');
      else first.set(t, structuredClone(c.calls));
    }
    assert.ok(drawn > 0, 'must actually render lyrics');
  }
});

test('authored particles and lyric guides match the player without playback word effects', () => {
  const { studio, drawReference } = contexts();
  const p = demo();
  const layer = p.scene.layers.find((item) => item.type === 'lyrics');
  const starWord = { text: 'نجوم', start: 1000, end: 2000 };
  const manual = { text: ' Demo', start: 2000, end: 3000 };
  layer.lines = [{ start: 1000, end: 3000, segments: [starWord, manual] }];
  layer.hold = 1600;
  p.scene.layers = [layer];
  const render = (time, preferences) => {
    const c = canvas(), r = canvas();
    studio.setLyricPreferences(preferences);
    studio.draw(c, p, time, false, 1, null);
    drawReference(r, p, time, preferences);
    assert.deepEqual(c.calls, r.calls);
    assert.equal(c.stack.length, 0);
    return c.calls;
  };
  const plain = render(1700, {});
  assert.ok(!plain.some(([method]) => method === 'lineTo'));
  assert.deepEqual(render(1700, { automaticParticles: true }), plain);
  for (const particle of [
    { type: 'bubbles', shape: 'star' }, { type: 'bubbles', shape: 'heart' }, { type: 'bubbles', shape: 'skull' },
    { type: 'drip', color: '#ff4400' }, { type: 'explode' }, { type: 'sparks' }, { type: 'glitter' }, { type: 'confetti' },
  ]) {
    manual.particles = [{ ...particle, trigger: 'start', color: particle.color || '#ff00aa' }];
    const effect = render(2600, {});
    manual.particles = [];
    assert.notDeepEqual(effect, render(2600, {}), particle.shape || particle.type);
  }
  for (const ballStyle of ['classic', 'pac', 'smiley', 'microphone', 'note']) {
    const calls = render(1700, { guide: 'ball', ballStyle, ballHit: 'word-end' });
    assert.ok(calls.some(([method]) => method === 'arc' || method === 'ellipse'), ballStyle);
  }
});

test('Studio renders image transitions with the same scale, position and fade as KaraJoy', async () => {
  const { studio, drawReference } = contexts();
  const urls = new Map([['a', 'data:image/a'], ['b', 'data:image/b']]);
  const p = demo();
  const layer = { id: 'bg', type: 'image', asset: 'a', x: 640, y: 360, width: 1280, height: 720 };
  p.scene.layers = [layer];
  for (const transition of ['crossfade', 'left', 'fade', 'zoom-in', 'zoom-out', 'zoom-in-fade', 'zoom-out-fade']) {
    layer.mediaEffects = { events: [{ property: 'image', value: 'b', t: 1000, duration: 1600, transition }] };
    await studio.prepare(p, urls, (message) => assert.fail(message));
    for (const time of [800, 1400, 2200, 2800, 1400]) {
      const c = canvas(), r = canvas();
      studio.draw(c, p, time, false, 1, null);
      drawReference(r, p, time, {}, urls);
      assert.deepEqual(c.calls, r.calls, transition + ' @ ' + time);
      assert.ok(c.calls.some(([method]) => method === 'drawImage'));
    }
  }
});

test('Studio embeds the complete pinned scene renderer', () => {
  assert.equal(source('render-functions.txt'), sceneRenderer());
});

test('Studio installs embedded fonts before preparing the full scene preview', async () => {
  const editor = fs.readFileSync(path.join(__dirname, '../src/editor.js'), 'utf8');
  const start = editor.indexOf('async function refreshMedia(');
  const end = editor.indexOf('async function waveform(', start);
  const registered = [], prepared = [];
  const app = vm.createContext({
    project: { manifest: { assets: [{ id: 'embedded', path: 'font.woff2', mime: 'font/woff2' }] } },
    assetEpoch: 0, fonts: [], urls: new Map(), trackId: null, peaks: [], Blob,
    URL: { createObjectURL: () => 'blob:embedded', revokeObjectURL() {} },
    FontFace: class {
      constructor(family, url) { this.family = family; this.url = url; }
      async load() { this.loaded = true; }
    },
    document: { fonts: { add: (font) => registered.push(font) } },
    api: { bytes: async () => new Uint8Array([0]) },
    audio: { dataset: {}, removeAttribute() {}, load() {} },
    renderTracks() {}, configureMix() {}, status: (message) => assert.fail(message),
    Player: () => ({ prepare: () => prepared.push(registered.length) }),
  });
  vm.runInContext(editor.slice(start, end), app);
  await app.refreshMedia();
  await app.refreshMedia();
  assert.deepEqual(prepared, [1, 1]);
  assert.equal(registered[0].family, 'kj-embedded');
  assert.equal(registered[0].loaded, true);
});
