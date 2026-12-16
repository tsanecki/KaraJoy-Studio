const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const K=require('../src/kj.cjs'),P=require('../src/upstream/kj.cjs'),I=require('../src/upstream/import.cjs'),Z=require('../src/upstream/zip.cjs');
const source=name=>fs.readFileSync(path.join(__dirname,'../src/upstream',name),'utf8');

function canvas(){
 const calls=[],stack=[];
 const ctx={globalAlpha:1,font:'',fillStyle:'',strokeStyle:'',lineWidth:1,
  measureText(s){return {width:s.length*20};},
  save(){stack.push({...this});},
  restore(){assert.ok(stack.length);Object.assign(this,stack.pop());},
  fillText(s,...p){calls.push(['fillText',s,this.fillStyle,this.globalAlpha,this.font,...p]);},
  strokeText(s,...p){calls.push(['strokeText',s,this.strokeStyle,this.globalAlpha,...p]);}};
 for(const n of ['fillRect','translate','rotate','scale','rect','clip','beginPath'])ctx[n]=(...args)=>{
  assert.ok(args.every(Number.isFinite),n+' '+args);
  calls.push([n,...args]);
 };
 return {width:1280,height:720,getContext:()=>ctx,ctx,calls,stack};
}
function project(layout){
 const common='Font=Verdana*22\nActiveColor=#80FF00FF\nInactiveColor=#FFFFFFFF\nIsFill=1\nIsFade=1';
 const config={
  diagonal:'ID=1\nFont=Times New Roman*790\nTrajectory=BottomRightToTopLeft*1*1*1*1\nSelTextEffect=ZoomOutAndIn*2*1*1*1\nIsFill=0',
  scroll:'ID=1\nTrajectory=PlainBottomToTop*1*1*1*1\nSelTextEffect=NoEffect*1*1*1*1',
  voice:'ID=2\nFixed=0\nPreview=0\nLineCount=1',
  voicePair:'ID=2\nFixed=0\nPreview=0\nLineCount=2',
  caption:'ID=2\nFixed=0\nPreview=0\nLineCount=4'
 }[layout];
 const ini='[General]\n[Eff1]\n'+common+'\n'+config+
  (layout==='caption'?'\nActiveColor=#FFFFFFFF':'')+
  '\nText0=aa/bb\nText1=cc/dd\nText2=ee/ff\nSync0=1000,1100,1500,1600,1800,1900';
 const imported=P.decode(P.encode(I.importKfn(Z.pack(new Map([['Song.ini',Buffer.from(ini)],['a.mp3',Buffer.from('ID3')]])),'test.kfn')));
 const round=P.decode(K.encode(K.decode(P.encode(imported))));
 assert.deepEqual(round.scene,imported.scene);
 assert.deepEqual(round.manifest,imported.manifest);
 assert.equal(round.scene.layers.find(l=>l.type==='lyrics').kfnLayout,layout);
 return round;
}

test('Studio bundle calls the same drawing functions as player for KFN and native KJ, including backward seek',()=>{
 const box=vm.createContext({});
 vm.runInContext(source('browser.js'),box);
 // Run the extracted player functions independently of the Studio adapter.
 vm.runInContext('let canvas,ctx,song; const media=new Map(),lyricPreferences=LyricGuides.normalize();const visualAudio=MilkDrop.silence(); const status=()=>{};\n'+
  source('render-functions.txt')+'\nglobalThis.drawReference=(c,p,t)=>{canvas=c;ctx=c.getContext("2d");song=p;return render(t,false,1);};',box);
 const native=project('scroll');native.manifest.extensions.source.format='KJ';
 for(const p of [native,...['scroll','voice','voicePair','caption','diagonal'].map(project)]){
  const c=canvas(),r=canvas();
  const first=new Map();let drawn=0;
  for(const t of [0,8500,10000,10500,16000,18000,20000,28000,10000,8500]){
   c.calls.length=r.calls.length=0;
   box.PlayerPreview.draw(c,p,t,false,1,null);
   box.drawReference(r,p,t);
   assert.deepEqual(c.calls,r.calls,p.scene.layers[0].kfnLayout+' @ '+t);
   assert.equal(c.stack.length,0);assert.equal(r.stack.length,0);
   const fills=c.calls.filter(x=>x[0]==='fillText');drawn+=fills.length;
   if(p.scene.layers[0].kfnLayout==='diagonal'){
    assert.ok(fills.every(x=>x[4].startsWith('italic bold')));
    assert.ok(!c.calls.some(x=>x[0]==='clip'),'full-color glyph overhang must not be clipped');
   }
   if(first.has(t))assert.deepEqual(c.calls,first.get(t),'seek must not change lyric drawing');
   else first.set(t,structuredClone(c.calls));
  }
  assert.ok(drawn>0,'must actually render lyrics');
 }
});

test('patched player text function is used verbatim, but Studio retains its original render tail',()=>{
 const pins=require('../scripts/player-text-pins.json'),{createHash}=require('node:crypto'),s=source('render-functions.txt'),i=s.indexOf('function videoFrame('),hash=x=>createHash('sha256').update(x).digest('hex');
 assert.equal(hash(s.slice(0,i)),pins.textFragmentSha256);
 assert.equal(hash(s.slice(i)),pins.baseRenderTailSha256);
 if(process.env.KARAJOY_PLAYER_ROOT){
  const r=fs.readFileSync(path.join(process.env.KARAJOY_PLAYER_ROOT,'src/renderer.js'),'utf8');
  assert.equal(s.slice(0,i),r.slice(r.indexOf('function text('),r.indexOf('function videoFrame(')));
 }
});
