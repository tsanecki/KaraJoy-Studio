const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const studio=require('../src/kj.cjs'),player=require('../src/upstream/kj.cjs');
const assets=require('../src/preset-assets.cjs'),layers=require('../src/preset-layer.js');
const catalog=require('../src/butterchurn/catalog.json');
const {demo}=require('../examples/generate.cjs');
const names=Object.keys(catalog);
const source=f=>fs.readFileSync(path.join(__dirname,'../src',f),'utf8');
test('100 presets match the renderer, embed a complete JSON copy and a numeric fallback',()=>{
  const context=vm.createContext({MilkDrop:require('../src/upstream/milkdrop.js')},{codeGeneration:{strings:false,wasm:false}});
  vm.runInContext(source('butterchurn/presets.js')+'\n'+source('preset-preview.js')+'\nthis.names=Object.keys(KaraPresets)',context);
  assert.equal(names.length,100);
  assert.deepEqual(names.sort(),Array.from(context.names).sort());
  for(const name of names){
    const text=assets.encode(name).toString();
    const p=context.StudioPresetAdapter.parse(text);
    assert.equal(p.bundledName,name);
    assert.deepEqual(JSON.parse(text.split('\n')[3].slice('// KJ-Preset-JSON '.length)),catalog[name]);
    assert.equal(p.warnings.length,0);
  }
  assert.throws(()=>assets.encode('__proto__'));
  assert.equal(context.StudioPresetAdapter.parse('[preset00]\n// KJ-Butterchurn-1 constructor\nzoom=1').bundledName,undefined);
});
test('Studio uses the player WebGL path for supported numeric MilkDrop presets', () => {
  const loaded = [], captured = [];
  const gl = { isContextLost: () => false, getExtension: () => null };
  const context = vm.createContext({
    MilkDrop: require('../src/upstream/milkdrop.js'),
    document: { createElement: () => ({
      getContext: (type) => type === 'webgl2' ? gl : { drawImage() {} },
    }) },
    butterchurn: { default: { createVisualizer: () => ({
      loadPreset: (preset) => loaded.push(preset),
      render: ({ audioLevels }) => captured.push(audioLevels.timeByteArray[0]),
    }) } },
  });
  for (const file of ['butterchurn/background.js', 'butterchurn/song-visuals.js',
    'butterchurn/presets.js', 'preset-preview.js'])
    vm.runInContext(source(file), context);
  const adapter = context.StudioPresetAdapter;
  adapter.load({ scene: { layers: [{ type: 'visualization' }] }, manifest: {} }, (message) => assert.fail(message));
  const preset = adapter.parse('[preset00]\nfDecay=0.93\nper_pixel_1=zoom=1.1;');
  assert.equal(preset.warnings.length, 0);
  adapter.capture({ getByteTimeDomainData: (array) => array.fill(140) });
  context.preset = preset;
  assert.ok(vm.runInContext("songVisuals.frame('layer', 'preset', () => butterPreset(preset), 1000)", context));
  assert.equal(typeof loaded[0].pixel_eqs, 'function');
  assert.deepEqual(captured, [140]);
  adapter.reset();
  assert.equal(vm.runInContext('songVisuals', context), null);
});
test('Studio saves KJ 1.5 and reopens after Player round trip with layers behind lyrics',()=>{
  const k=demo(),added=new Set(),a=assets.store(k,added,'test.milk',assets.encode(names[0]));
  const l=layers.apply(k,a,'visual');
  assert.equal(k.manifest.version,'1.5');
  assert.ok(k.scene.layers.indexOf(l)<k.scene.layers.findIndex(x=>x.type==='lyrics'));
  assert.ok(k.manifest.requiredFeatures.includes('milkdrop-v1'));
  const r=studio.decode(player.encode(player.decode(studio.encode(k))));
  assert.deepEqual(r.scene,k.scene);
  assert.deepEqual(r.files.get(a.path),assets.encode(names[0]));
  assert.equal(assets.store(r,new Set(),'same.milk',assets.encode(names[0])).id,a.id);
});
test('Replacement preserves timing, transforms, preset events and other layers',()=>{
  const k=demo(),added=new Set();
  const a=assets.store(k,added,'one.milk',assets.encode(names[0]));
  const b=assets.store(k,added,'two.milk',assets.encode(names[1]));
  const layer=layers.apply(k,a,'v');
  layer.opacity=.7;layer.start=50;layer.end=5000;
  layer.visualization.events.push({property:'preset',t:3000,duration:0,value:a.id});
  layers.apply(k,b,'unused','v');
  assert.equal(layer.visualization.presetAsset,b.id);
  assert.equal(layer.visualization.events[0].value,a.id);
  assert.equal(layer.opacity,.7);
  assert.equal(layer.start,50);
  for(let i=1;i<4;i++)layers.apply(k,a,'v'+i);
  assert.throws(()=>layers.apply(k,a,'too-many'));
  assert.equal(k.manifest.requiredFeatures.filter(x=>x==='milkdrop-v1').length,1);
  player.validate(k);
});
test('Import preserves original .milk bytes, checks size and rejects invalid input',()=>{
  const k=demo(),added=new Set(),raw=Buffer.from('[preset00]\r\nfDecay=0.93\r\n');
  const a=assets.store(k,added,'local.milk',raw);
  layers.apply(k,a,'v');
  assert.deepEqual(player.decode(studio.encode(k)).files.get(a.path),raw);
  assert.throws(()=>assets.store(k,added,'bad.milk',Buffer.alloc(262145)));
  assert.throws(()=>assets.store(k,added,'bad.milk',Buffer.from('x')));
});
