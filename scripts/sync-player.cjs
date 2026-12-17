// Synchronize text rendering from the pinned player, retaining Studio's background and guides.
// Usage: node scripts/sync-player.cjs [path/to/KaraJoy]
const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto'),vm=require('node:vm');
const hashes=require('./player-sha.json'),pins=require('./player-text-pins.json');
const root=path.join(__dirname,'../src/upstream'),local=process.argv[2];
const modules=['timeline.js','text-effects.js','text-particles.js','cdg.js','pagination.js','sprite.js','lyric-guides.js','instrumental-breaks.js','media-effects.js','milkdrop.js','milkdrop-render.js'];
const nodeFiles=['kj.cjs','zip.cjs','import.cjs','video.cjs','kfn-effects.cjs','kfn-media.cjs','kfn-metadata.cjs','kfn-milkdrop.cjs','kfn-sprites.cjs'];
const sha256=s=>createHash('sha256').update(s).digest('hex');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
async function read(name,commit,expected,{retained=false,fragmentOnly=false}={}){
 let b;
 if(local){
  b=await fs.readFile(retained?path.join(root,name):path.join(local,'src',name));
  if(blob(b)!==expected)b=Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n'));
 }else{
  const r=await fetch(`https://raw.githubusercontent.com/tsanecki/KaraJoy/${commit}/src/${name}`,{signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(`${name}: HTTP ${r.status}`);
  b=Buffer.from(await r.arrayBuffer());
 }
 if(blob(b)!==expected&&!(local&&fragmentOnly))throw Error(`${name}: hash mismatch; use revision ${commit}`);
 return b.toString('utf8');
}
function splitRenderer(r){
 const a=r.indexOf('function text('),b=r.indexOf('function videoFrame(',a),c=r.indexOf('function fmt(',b);
 if(a<0||b<a||c<b||!r.slice(b,c).includes('function render('))throw Error('Nieznana struktura renderera.');
 return [r.slice(a,b),r.slice(b,c)];
}
// Exclude the three background-import changes; preserve Studio's original behavior.
function textOnlyImporter(s){
 const replacements=[
  [";k.scene.background='#000000';k.manifest.extensions.kfnMetadata",";k.manifest.extensions.kfnMetadata"],
  ["if(!filename&&!switches&&!bgColor){if(s.get('id')==='51'&&s.has('color')){const fill=color(s.get('color'),'#000000');add(n,{id:'solid'+solidCount++,type:'solid',x:640,y:360,width:1280,height:720,fill});}continue;}","if(!filename&&!switches&&!bgColor)continue;"],
  ["(s.get('id')==='51'||s.get('libimage')||s.get('videofile')||Media.events(s).some(e=>e.cmd==='ChgBgImg'))","(s.get('libimage')||s.get('videofile')||Media.events(s).some(e=>e.cmd==='ChgBgImg'))"]
 ];
 for(const [from,to] of replacements){
  if(s.split(from).length!==2)throw Error('Nieznany kod importera KFN: '+from);
  s=s.replace(from,to);
 }
 if(blob(Buffer.from(s))!==hashes['import.cjs'])throw Error('import.cjs: derived hash mismatch');
 return s;
}
(async()=>{
 const pairs=await Promise.all([...modules,...nodeFiles].map(async n=>{
  const retained=pins.retainedModules.includes(n);
  const c=await read(n,retained?pins.baseCommit:pins.textCommit,n==='import.cjs'?pins.sourceImportBlob:hashes[n],{retained});
  return [n,n==='import.cjs'?textOnlyImporter(c):c];
 }));
 const map=new Map(pairs);
 const r=await read('renderer.js',pins.textCommit,hashes['renderer.js'],{fragmentOnly:true});
 // A local player may already include later background fixes. Verify its text function only.
 const [text]=splitRenderer(r);
 if(sha256(text)!==pins.textFragmentSha256)throw Error('renderer.js: text fragment mismatch');
 let tail;
 if(local){
  const existing=await fs.readFile(path.join(root,'render-functions.txt'),'utf8');
  tail=existing.slice(existing.indexOf('function videoFrame('));
 }else{
  const base=await read('renderer.js',pins.baseCommit,pins.baseRendererBlob);
  [,tail]=splitRenderer(base);
 }
 if(sha256(tail)!==pins.baseRenderTailSha256)throw Error('Studio renderer tail mismatch; restore pinned render-functions.txt');
 const fragment=text+tail,adapter=await fs.readFile(path.join(__dirname,'renderer-adapter.txt'),'utf8');
 const code=modules.map(n=>map.get(n)).join('\n;\n')+'\n;\n'+adapter.replace('/* PLAYER_RENDER_FUNCTIONS */',()=>fragment);
 new vm.Script(code,{filename:'browser.js'});
 await fs.mkdir(root,{recursive:true});
 for(const [n,c] of pairs)await fs.writeFile(path.join(root,n),c);
 await fs.writeFile(path.join(root,'render-functions.txt'),fragment);
 await fs.writeFile(path.join(root,'browser.js'),code);
 await fs.writeFile(path.join(root,'revision.json'),JSON.stringify({commit:pins.textCommit,baseCommit:pins.baseCommit,source:'https://github.com/tsanecki/KaraJoy',renderFragment:{length:fragment.length,sha256:sha256(fragment)},textFragmentSha256:sha256(text),baseRenderTailSha256:sha256(tail),note:'Text function from current player; original Studio media/background rendering and guides retained. KFN importer excludes player background changes.'})+'\n');
 console.log('KaraJoy text core installed.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
