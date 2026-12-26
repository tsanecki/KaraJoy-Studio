// Regression tests synchronized from KaraJoy test/kfn-reference.test.cjs (dfa56c33322df9fa88cc44ef4ea16b125e790978).
const test=require('node:test');
const assert=require('node:assert/strict');
const {importKfn, importKfnAsync}=require('../src/upstream/import.cjs');
const K=require('../src/upstream/kj.cjs');
const T=require('../src/upstream/text-effects.js');
const {pack}=require('../src/upstream/zip.cjs');
const Breaks=require('../src/upstream/instrumental-breaks.js');
function fixture(extra=''){
 const ini=`[General]
[Eff1]
ID=1
Font=Verdana*22
IsFill=1
IsFade=1
Trajectory=PlainBottomToTop*1*1*1*1
SelTextEffect=NoEffect*1*1*1*1
${extra}
Text0=a/b/c
Text1=d/e
Sync0=1000,1020,1100,1300,1400
[Eff2]
ID=2
Font=Verdana*22
OffsetY=-180
Preview=0
Fixed=0
LineCount=1
ActiveColor=#80FF00FF
InactiveColor=#FFFFFFFF
Text0=la la
Text1=
Text2=la la
Sync0=2000,2020,16000,16020
[Eff3]
ID=2
Font=Verdana*22
OffsetY=-180
Preview=0
Fixed=0
LineCount=4
ActiveColor=#FFFFFFFF
InactiveColor=#FFFFFFFF
Text0=one
Text1=two
Text2=three
Sync0=17000,19000,19010`;
 const k=importKfn(pack(new Map([['Song.ini',Buffer.from(ini)],['a.mp3',Buffer.from('ID3')]])),'test.kfn');
 return K.decode(K.encode(k)).scene.layers.filter(l=>l.type==='lyrics').map(l=>T.style(l,0));
}
test('uniform KFN scroll survives a neighbour entering and a backward seek',()=>{
 const [l]=fixture();
 assert.equal(l.kfnLayout,'scroll');
 const start=T.kfnRows(l,8000);
 assert.equal(start.length,1);
 const later=T.kfnRows(l,9000);
 assert.equal(later.length,2);
 assert.equal(start[0].y-later[0].y,48);
 assert.equal(T.kfnRows(l,10500)[0].y,-36);
 assert.deepEqual(T.kfnRows(l,8000),start);
 assert.ok(T.kfnRows(l,5600)[0].opacity<1);
 assert.equal(T.kfnRows(l,15600).length,1);
});
test('single backing voice is below centre and releases the instrumental gap',()=>{
 const [,l]=fixture();
 assert.equal(l.y,630);
 assert.equal(T.kfnRows(l,19200).length,1);
 assert.equal(T.kfnRows(l,90000).length,0);
 assert.ok(l.lines[0].end<22000);
 assert.equal(Breaks.compile({layers:[l]}).intervals.length,2);
});
test('one static page stays together until the final fade',()=>{
 const [,,l]=fixture();
 const a=T.kfnRows(l,171000);
 assert.equal(a.length,3);
 assert.deepEqual(T.kfnRows(l,190050).map(x=>x.y),a.map(x=>x.y));
 assert.equal(T.kfnRows(l,192000).length,0);
});
test('KFN file fill differentiates voices and bounds the final syllable',()=>{
 const [main,voice]=fixture(),row=main.lines[0],last=row.segments.at(-1);
 assert.equal(T.kfnHighlight('scroll',row.segments[0],row,9900),0);
 assert.equal(T.kfnHighlight('scroll',row.segments[0],row,10000),1);
 assert.equal(T.kfnHighlight('scroll',last,row,11500),1);
 const v=voice.lines[0];
 assert.equal(T.kfnHighlight('voice',v.segments[0],v,19800),.5);
 assert.equal(T.highlight('wipe',last,11500),.25);
});
test('custom trajectory, animation and pagination keep default rendering',()=>{
 for(const extra of ['Trajectory=PlainBottomToTop*1*2*1*1','NbAnim=1','LineCount=3','Trajectory=Still'])
  assert.equal(fixture(extra)[0].kfnLayout,undefined);
});
const shakePreset=`Trajectory=PlainBottomToTop*1.414214*1*1*1
NbAnim=2
Anim0=1050|ChgSelTextEffect:Trajectory=LittleShake*13.454342*8*8*1
Anim1=1270|ChgSelTextEffect:Trajectory=NoEffect*1*1*1*1`;
test('Studio Trajectory parameter selects a diagonal repeat and NoEffect stops it',()=>{
 const [l]=fixture(shakePreset),r=l.lines[0],p=r.segments.at(-1);
 const at=t=>T.lyricTransform(T.style(l,t),r,p,t);
 const c=T.style(l,11000).activeEffect;
 assert.ok(Math.abs(1000/c.duration-10.5)<.05);
 const t=p.start+c.duration/4;
 assert.ok(at(t).x<-12&&at(t).y>10);
 assert.ok(Math.abs(at(t+c.duration).x-at(t).x)<1e-6);
 assert.equal(at(12700).x,0);
 assert.equal(at(10499).x,0);
 assert.equal(T.lyricTransform(T.style(l,10600),r,r.segments[1],10600).x,0);
 assert.ok(at(t).x<-12); // seek back after NoEffect
});
test('scroll speed is independent of shake and colour events',()=>{
 for(const preset of [shakePreset,shakePreset.split('NbAnim')[0]+'NbAnim=1\nAnim0=1050|ChgColActiveColor:TargetColor=#FF8040FF']){
  const [l]=fixture(preset);
  assert.equal(l.kfnLayout,'scroll');
  assert.ok(Math.abs(T.kfnRows(l,10000)[0].y-T.kfnRows(l,11000)[0].y-67.88)<.01);
 }
});
test('visible repeated tail survives inferred end, without shaking a previous row',()=>{
 const [l]=fixture(shakePreset);
 const a=T.style(l,12200),r=l.lines[0],p={...r.segments.at(-1),end:11600};
 const tail={...r,segments:[p],end:p.end};
 assert.notEqual(T.lyricTransform(a,tail,p,12200).x,0);
 const old={start:10000,end:11000};
 assert.equal(T.lyricTransform(a,{start:10000,segments:[old]},old,10600).x,0);
});
test('two-line backing voice keeps completed lines and changes whole pages',()=>{
 const ini=`[General]
[Eff1]
ID=2
Font=Verdana*22
OffsetY=-180
Preview=0
Fixed=0
LineCount=2
IsFill=1
ActiveColor=#80FF00FF
InactiveColor=#FFFFFFFF
Text0=aa bb
Text1=cc dd
Text2=ee ff
Text3=gg hh
Text4=ii jj
Sync0=1000,1100,1500,1600,1800,1900,2100,2200,4000,4100`;
 function layer(config){
  const k=importKfn(pack(new Map([['Song.ini',Buffer.from(config)],['a.mp3',Buffer.from('ID3')]])),'pair.kfn');
  return T.style(K.decode(K.encode(k)).scene.layers.find(l=>l.type==='lyrics'),0);
 }
 const l=layer(ini);
 assert.equal(l.kfnLayout,'voicePair');
 const page=t=>T.kfnRows(l,t);
 assert.deepEqual(page(9400).map(x=>x.row.start),[10000,15000]);
 assert.deepEqual(page(15800).map(x=>x.y+l.y),[597,663]);
 assert.equal(T.kfnHighlight('voicePair',l.lines[0].segments[1],l.lines[0],15800),1);
 assert.ok(page(16800).every(x=>x.opacity<1));
 assert.deepEqual(page(17300).map(x=>x.row.start),[18000,21000]);
 assert.equal(page(30000).length,0);
 assert.equal(page(40000)[0].y,0);
 assert.equal(page(15800)[0].row,l.lines[0]);
 for(const flag of ['Preview','Fixed'])assert.equal(layer(ini.replace(flag+'=0',flag+'=1')).kfnLayout,undefined);
 assert.equal(layer(ini.replace('IsFill=1','IsFill=0')).kfnLayout,undefined);
});


test("split instrumental captions clear before the next vocal preview", async () => {
  const P = require("../src/upstream/pagination.js");
  const ini = `[General]
[Eff1]
ID=1
Text0=verse
Sync0=3480
[Eff2]
ID=2
LineCount=1
Fixed=0
Preview=0
ActiveColor=#FFFFFFFF
InactiveColor=#FFFFFFFF
Text0=Ti/tle
Text1=
Text2=Instr/umental
Text3=
Text4=Instr/umental
Text5=
Text6=credits
Sync0=125,314,2016,3295,7995,8437,15754`;
  const k = await importKfnAsync(pack(new Map([
    ["Song.ini", Buffer.from(ini)],
    ["a.mp3", Buffer.from("ID3")],
  ])), "labels.kfn");
  const [voice, labels] = K.decode(K.encode(k)).scene.layers.filter(
    (l) => l.type === "lyrics",
  );
  assert.equal(labels.lines[0].end, 20160);
  assert.equal(P.layout(labels, 32900).length, 1);
  assert.equal(P.layout(voice, 33300).length, 1);
  assert.equal(P.layout(labels, 33300).length, 0);
  assert.equal(P.layout(labels, 84000).length, 1);
  assert.equal(P.layout(labels, 84660).length, 0);
  assert.equal(P.layout(labels, 30000).length, 1);
});
