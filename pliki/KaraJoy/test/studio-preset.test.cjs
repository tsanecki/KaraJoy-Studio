const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const MilkDrop=require('../src/milkdrop.js');
const read=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
const env=vm.createContext({MilkDrop},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(read('butterchurn/presets.js')+'\n'+read('song-visuals.js')+'\nthis.catalog=KaraPresets',env);
function decode(name){
  return MilkDrop.parsePreset('[preset00]\r\n// KJ-Butterchurn-1 '+name+'\r\n// KJ-Preset-JSON garbage\r\nzoom=1.008',{butterchurn:true});
}
test('Studio presets map to installed factories without evaluating embedded source',()=>{
  for(const name of Object.keys(env.catalog)){
    const p=decode(name);
    assert.equal(p.bundledName,name);
    const resolved=env.butterPreset(p),expected=env.catalog[name]();
    assert.deepEqual(resolved.baseVals,expected.baseVals);
    assert.equal(resolved.frame_eqs.toString(),expected.frame_eqs.toString());
    assert.equal(env.butterPreset(p,2).baseVals.wave_mode,2);
  }
});
test('Unknown or inherited preset names use the numeric fallback',()=>{
  for(const name of ['missing','__proto__','constructor','toString']){
    assert.equal(env.butterPreset(decode(name)).baseVals.zoom,1.008);
  }
});
