const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),K=require('../src/kj.cjs'),{demo}=require('../examples/generate.cjs');
const P=require('../src/upstream/kj.cjs');
const Basic=P;
test('pinned player accepts Studio archive and Studio accepts player roundtrip',()=>{const k=demo(),r=Basic.decode(K.encode(k));assert.deepEqual(r.scene,k.scene);r.manifest.title='Studio roundtrip';const out=K.decode(Basic.encode(r));assert.equal(out.manifest.title,'Studio roundtrip');assert.deepEqual(out.scene,k.scene);});
test('Studio saves and reopens the star bubble shape', () => {
  const k = demo();
  const layer = k.scene.layers.find((item) => item.type === 'lyrics');
  k.manifest.version = '1.6';
  k.manifest.requiredFeatures.push('text-particles-v1');
  layer.particles = [{ type: 'bubbles', shape: 'star' }];
  const saved = Basic.decode(K.encode(k));
  const reopened = K.decode(Basic.encode(saved));
  assert.deepEqual(reopened.scene.layers.find((item) => item.id === layer.id).particles, layer.particles);
});
const dir=process.env.KARAJOY_EXAMPLES;
test('all original player KJ examples retain manifest, scene and asset data',{skip:!P||!dir?'Set KARAJOY_EXAMPLES to player examples folder after sync:player':false},()=>{const files=fs.readdirSync(dir).filter(x=>x.endsWith('.kj'));assert.ok(files.length);for(const n of files){const original=P.decode(fs.readFileSync(path.join(dir,n))),out=P.decode(K.encode(K.decode(fs.readFileSync(path.join(dir,n)))));assert.deepEqual(out.manifest,original.manifest,n);assert.deepEqual(out.scene,original.scene,n);for(const [p,b] of original.files)if(!['manifest.json','scene.json'].includes(p))assert.deepEqual(out.files.get(p),b,n+': '+p);}});
const I=require('../src/upstream/import.cjs'),Z=require('../src/upstream/zip.cjs'),{tone}=require('../examples/generate.cjs');
test('KFN ZIP importer preserves source and produces a valid editable KJ',async()=>{const ini=Buffer.from('[General]\nTitle=Test KFN\nArtist=Studio\nSource=0,I,tone.wav\n[Eff0]\nID=1\nText0=Ka/ra/oke\nSync0=100,150,200\n');const b=Z.pack(new Map([['Song.ini',ini],['tone.wav',tone()]]));const k=await I.importKfnAsync(b,'test.kfn');assert.equal(k.manifest.title,'Test KFN');assert.deepEqual(k.files.get('source/Song.ini'),ini);const l=k.scene.layers.find(l=>l.type==='lyrics');assert.equal(l.lines[0].segments.map(p=>p.text).join(''),'Karaoke');assert.deepEqual(l.lines[0].segments.map(p=>p.start),[1000,1500,2000]);const a=P.decode(K.encode(k));assert.deepEqual(a.scene,k.scene);});
test('Studio preserves KFN travel and zoom-fade feature flags when saving', () => {
  const ini = [
    '[Eff0]', 'ID=51', 'LibImage=old.png', 'Color=#000000',
    'Anim0=100|ChgBgImg:LibImage=new.png,Effect=ZoomInFade,TransitionTime=2,TransType=Linear',
    '[Eff1]', 'ID=1', 'Font=Arial*24', 'Trajectory=PlainTopToBottom*1*1*1*1',
    'SelTextEffect=MoveBottomLeft*1*1*1*1', 'AspectRatio=1.1', 'OffsetY=5',
    'IsFill=1', 'IsFade=1', 'FrameType=Neon',
    'Text0=Test of this line', 'Text1=Next row', 'Sync0=1000,1180,1340,1500,1700,1800',
  ].join('\n');
  const source = Z.pack(new Map([
    ['Song.ini', Buffer.from(ini)], ['tone.mp3', Buffer.from('ID3')],
    ['old.png', Buffer.from('old')], ['new.png', Buffer.from('new')],
  ]));
  const imported = P.decode(P.encode(I.importKfn(source, 'test.kfn')));
  const studio = K.decode(P.encode(imported));
  const saved = P.decode(K.encode(studio));
  assert.ok(saved.manifest.requiredFeatures.includes('kfn-motion-v2'));
  assert.ok(saved.manifest.requiredFeatures.includes('media-transitions-v2'));
  assert.equal(saved.scene.layers.find((l) => l.type === 'lyrics').kfnLayout, 'fall');
  assert.equal(saved.scene.layers.find((l) => l.type === 'image').mediaEffects.events[0].transition, 'zoom-in-fade');
  assert.deepEqual(saved.scene, imported.scene);
});
test('KJ 1.5 advanced effects pass player validation and survive Studio roundtrip',()=>{const k=demo(),l=k.scene.layers.find(x=>x.type==='lyrics');k.manifest.version='1.5';k.manifest.requiredFeatures.push('text-effects-v1','pagination-v1','media-effects-v1','sprites-v1','milkdrop-v1');l.textEffects={highlightMode:'block',events:[]};l.pagination={lineCount:2,fixed:true,preview:true,events:[]};k.scene.layers[0].mediaEffects={fill:'#223344',events:[]};const img=P.asset(k,'dot.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR7sAAAAASUVORK5CYII=','base64'));k.scene.layers.push({id:'sprite',type:'sprite',asset:img,start:0,end:5000,x:100,y:100,width:50,height:50});const preset=P.asset(k,'demo.milk',Buffer.from('[preset00]\nfDecay=0.9\n'));k.scene.layers.unshift({id:'milk',type:'visualization',x:640,y:360,width:1280,height:720,visualization:{engine:'milkdrop-subset-v1',presetAsset:preset,blend:'source-over',zoom:1,aspect:1,offsetX:0,offsetY:0,grayscale:0,opacity:1,waveMode:-1,tint:'#FFFFFF',events:[]}});P.validate(k);const r=P.decode(K.encode(K.decode(P.encode(k))));assert.deepEqual(r.scene,k.scene);assert.deepEqual(r.manifest,k.manifest);});
test('bundled sources and renderer match the pinned player', () => {
  const { createHash } = require('node:crypto');
  const hashes = require('../scripts/player-sha.json');
  const pins = require('../scripts/player-text-pins.json');
  const revision = require('../src/upstream/revision.json');
  const player = process.env.KARAJOY_PLAYER_ROOT;
  const source = (name) => fs.readFileSync(path.join(__dirname, '../src/upstream', name), 'utf8');
  for (const [name, hash] of Object.entries(hashes)) {
    const bytes = fs.readFileSync(path.join(__dirname, '../src', pins.visualModules[name] || 'upstream/' + name));
    assert.equal(createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex'), hash, name);
    if (player) assert.deepEqual(bytes, fs.readFileSync(path.join(player, 'src', name)), name);
  }
  const fragment = source('render-functions.txt');
  assert.equal(revision.commit, pins.commit);
  assert.equal(fragment.length, revision.renderFragment.length);
  assert.equal(createHash('sha256').update(fragment).digest('hex'), pins.renderFragmentSha256);
  assert.equal(revision.renderFragment.sha256, pins.renderFragmentSha256);
  const names = ['timeline.js', 'text-effects.js', 'text-particles.js', 'cdg.js', 'pagination.js',
    'sprite.js', 'lyric-guides.js', 'instrumental-breaks.js', 'media-effects.js', 'milkdrop.js', 'milkdrop-render.js'];
  const adapter = fs.readFileSync(path.join(__dirname, '../scripts/renderer-adapter.txt'), 'utf8');
  const bundle = names.map(source).join('\n;\n') + '\n;\n' +
    adapter.replace('/* PLAYER_RENDER_FUNCTIONS */', () => fragment);
  assert.equal(source('browser.js'), bundle);
  assert.doesNotMatch(bundle, /AutomaticTextParticles|automaticParticles/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8'), /automatic-text-particles|automaticParticles/);
});
