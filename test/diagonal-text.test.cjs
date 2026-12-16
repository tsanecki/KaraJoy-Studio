const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const K=require('../src/kj.cjs'),P=require('../src/upstream/kj.cjs'),I=require('../src/upstream/import.cjs'),Z=require('../src/upstream/zip.cjs');
const T=require('../src/upstream/text-effects.js'),F=require('../src/upstream/kfn-effects.cjs');
const layer=k=>k.scene.layers.find(l=>l.type==='lyrics');
function fixture({extra='',font='Times New Roman*790',direction='BottomRightToTopLeft*1*1*1*1',bg='',image=false}={}){
 const ini=`[General]\n${bg}[Eff1]\nID=1\nFont=${font}\nTrajectory=${direction}\nSelTextEffect=ZoomOutAndIn*2*1*1*1\nIsFill=0\nIsFade=1\nOffsetZ=30\nNbAnim=0\nActiveColor=#FF0000FF\nInactiveColor=#FFFFFFFF\n${extra}\nText0=aa/bb\nText1=cc/dd\nText2=ee/ff\nSync0=1000,1030,1300,1330,1700,1750`;
 const entries=new Map([['Song.ini',Buffer.from(ini)],['tone.mp3',Buffer.from('ID3')]]);
 if(image)entries.set('a.png',Buffer.from('fixture'));
 return I.importKfn(Z.pack(entries),'synthetic.kfn');
}
test('new text profile survives Studio edit, save and player validation',()=>{
 const k=K.decode(P.encode(fixture())),l=layer(k);
 assert.equal(l.kfnLayout,'diagonal');assert.deepEqual(l.kfnMotion,{x:32,y:48});
 assert.equal(l.fontSize,42);assert.equal(l.fontWeight,'bold');assert.equal(l.fontStyle,'italic');
 assert.equal(l.lookAhead,5000);assert.equal(l.textEffects.activeEffect.duration,400);assert.equal(l.textEffects.highlightMode,'block');
 l.lines[0].segments[0].text='edited';l.kfnMotion.x=40;
 const out=P.decode(K.encode(k));assert.deepEqual(out.scene,k.scene);assert.deepEqual(out.manifest,k.manifest);
 assert.ok(out.files.has('source/Song.ini'));
});
test('diagonal velocity is continuous and deterministic after seeking',()=>{
 const l=T.style(layer(fixture()),0),row=l.lines[0],a=t=>T.kfnRows(l,t).find(r=>r.row===row);
 assert.equal(a(7500).x-a(8500).x,32);assert.equal(a(7500).y-a(8500).y,48);
 assert.equal(a(10000).x,0);assert.equal(a(10000).y,-16);
 assert.equal(a(5000).opacity,0);assert.ok(a(5300).opacity>0&&a(5300).opacity<1);
 assert.ok(T.kfnRows(l,8500).length>1);
 const first=a(8500);T.kfnRows(l,15000);assert.deepEqual(a(8500),first);
});
test('directions, speed, packed font and fallback layouts match player',()=>{
 const dirs={BottomRightToTopLeft:[32,48],BottomLeftToTopRight:[-32,48],TopRightToBottomLeft:[-32,-48],TopLeftToBottomRight:[32,-48]};
 for(const [name,[x,y]] of Object.entries(dirs)){
  const l=layer(fixture({direction:name+'*2*1*1*1'}));assert.deepEqual(l.kfnMotion,{x:x*2,y:y*2});assert.equal(l.lookAhead,2500);
 }
 for(const extra of ['Preview=1','Fixed=0','LineCount=3','NbAnim=1\nAnim0=150|ChgTrajectory:TargetTrajectory=Still'])assert.notEqual(layer(fixture({extra})).kfnLayout,'diagonal');
 for(const direction of ['BottomRightToTopLeft*1*2*1*1','BottomRightToTopLeft*100*1*1*1','Still'])assert.notEqual(layer(fixture({direction})).kfnLayout,'diagonal');
 assert.equal(layer(fixture({font:'Times New Roman*22'})).fontSize,42);
 assert.equal(layer(fixture({font:'Times New Roman*22'})).fontWeight,'normal');
 assert.equal(layer(fixture({font:'Times New Roman*534'})).fontStyle,'italic');
});
test('zoom speed changes duration, not curve shape',()=>{
 const f=F.compile('ZoomOutAndIn*2*1*1*1','activeEffect'),original=F.compile('ZoomOutAndIn','activeEffect');
 assert.equal(f.duration,original.duration/2);assert.deepEqual(f.points,original.points);
 const p={start:10000,end:12000};
 assert.equal(T.segmentTransform(f,p,9999).scale,1);assert.ok(T.segmentTransform(f,p,10300).scale>1);assert.equal(T.segmentTransform(f,p,10400).opacity,0);
});
test('both codecs reject invalid new profile data',()=>{
 for(const mutate of [l=>l.kfnMotion.x=Infinity,l=>l.kfnMotion.y=193,l=>l.fontStyle='oblique;evil',l=>delete l.kfnMotion,l=>l.lookAhead=20001]){
  const k=fixture();mutate(layer(k));assert.throws(()=>K.encode(k),/styl tekstu/);assert.throws(()=>P.encode(k),/lyric style/);
 }
});
test('Studio background import is intentionally unchanged',()=>{
 assert.equal(fixture().scene.background,'#10182c');
 const fallback=fixture({bg:'[Eff0]\nID=51\nColor=#123456\n',image:true});
 assert.equal(fallback.scene.background,'#10182c');assert.ok(fallback.scene.layers.some(x=>x.type==='image'&&x.opacity===.65));assert.ok(!fallback.scene.layers.some(x=>x.type==='solid'));
 const image=fixture({bg:'[Eff0]\nID=51\nColor=#123456\nLibImage=a.png\n',image:true});
 assert.equal(image.scene.background,'#123456');assert.ok(image.scene.layers.some(x=>x.type==='image'));
});
test('optional original KFN reference roundtrip',{skip:!process.env.KARAJOY_REFERENCE_KFN},()=>{
 const k=I.importKfn(fs.readFileSync(process.env.KARAJOY_REFERENCE_KFN),'reference.kfn'),l=layer(P.decode(K.encode(k)));
 assert.equal(l.kfnLayout,'diagonal');assert.equal(l.fontStyle,'italic');assert.equal(l.lines.length,44);
 for(const t of [30800,31800,32800,5000,198000,228000,30800])assert.ok(T.kfnRows(T.style(l,t),t).every(a=>[a.x,a.y,a.opacity].every(Number.isFinite)));
});
