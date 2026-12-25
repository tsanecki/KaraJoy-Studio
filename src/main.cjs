const {app,BrowserWindow,dialog,ipcMain}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const K=require('./kj.cjs');
const R=require('./recovery.cjs');
const AI=require('./ai-runner.cjs');
let aiControl=null,aiResult=null;
async function clearAI(){if(aiResult){const d=aiResult.dir;aiResult=null;await fs.rm(d,{recursive:true,force:true}).catch(()=>{});}}
const upstream=()=>require('./upstream/kj.cjs');
const recovery=()=>path.join(app.getPath('userData'),'recovery.kj-draft');
async function atomic(target,b){const tmp=target+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,b,{flag:'wx'});await fs.rename(tmp,target);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}}
function bundle(m){const files=new Map(doc.files),used=new Set(m.manifest.assets.map(a=>a.path));for(const p of added)if(!used.has(p))files.delete(p);return {manifest:m.manifest,scene:m.scene,files};}
function verify(k){K.validate(k);let P;try{P=upstream();}catch(e){if(e.code==='MODULE_NOT_FOUND')return false;throw e;}P.validate(k);return true;}
let win,doc=K.create(),filename=null,added=new Set(),busy=false;
const model=()=>({manifest:doc.manifest,scene:doc.scene,path:filename});
async function boundedRead(p){const s=await fs.stat(p);if(!s.isFile()||s.size>K.MAX)throw Error('Plik przekracza limit 256 MiB lub nie jest plikiem');return fs.readFile(p);}
function handle(name,fn){ipcMain.handle(name,async(e,...args)=>{if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Forbidden');if(busy)throw Error('Inna operacja w toku');busy=true;try{return await fn(...args);}finally{busy=false;}});}
handle('studio:new',async(language)=>{await clearAI();doc=K.create();if(language==='en')doc.manifest.title='New song';filename=null;added=new Set();return model();});
handle('studio:open',async(language)=>{const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:language==='pl'?'Piosenka KaraJoy':'KaraJoy song',extensions:['kj']}]});if(r.canceled)return null;const p=r.filePaths[0],next=K.decode(await boundedRead(p));verify(next);await clearAI();doc=next;filename=p;added=new Set();return model();});
handle('studio:preset',async name=>{
  const presets=require('./preset-assets.cjs');
  if(name!==null)return presets.store(doc,added,name+'.milk',presets.encode(name));
  const result=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'MilkDrop',extensions:['milk']}]});
  if(result.canceled)return null;
  const file=result.filePaths[0];
  if(path.extname(file).toLowerCase()!=='.milk'||(await fs.stat(file)).size>262144)
    throw Error('Wybierz plik .milk do 256 KiB.');
  return presets.store(doc,added,path.basename(file),await boundedRead(file));
});
handle('studio:asset',async(kind,language)=>{const exts=kind==='audio'?['mp3','wav','ogg','oga','opus','flac','m4a','aac']:kind==='image'?['jpg','jpeg','png','gif','webp','bmp']:kind==='video'?['webm','mp4']:null;if(!exts)throw Error('Nieznany typ');const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:language==='pl'?({image:'Obraz',video:'Wideo',audio:'Audio'})[kind]:kind,extensions:exts}]});if(r.canceled)return null;const p=r.filePaths[0];if(!exts.includes(path.extname(p).slice(1).toLowerCase()))throw Error('Niepoprawne rozszerzenie');const bytes=await boundedRead(p);const a=K.makeAsset(p,bytes);const total=[...doc.files.values()].reduce((s,b)=>s+b.length,0)+bytes.length;if(total>K.MAX)throw Error('Przekroczono limit zasobów KJ (256 MiB)');doc.files.set(a.path,bytes);added.add(a.path);return a;});
handle('studio:bytes',async(p)=>{if(typeof p!=='string'||!p.startsWith('assets/')||!doc.files.has(p))throw Error('Brak zasobu');return new Uint8Array(doc.files.get(p));});
handle('studio:save',async(m,saveAs,language)=>{if(!m||!m.manifest||!m.scene)throw Error('Brak projektu');let target=filename;if(saveAs||!target){const r=await dialog.showSaveDialog(win,{defaultPath:target||(language==='en'?'song.kj':'piosenka.kj'),filters:[{name:language==='pl'?'Piosenka KaraJoy':'KaraJoy song',extensions:['kj']}]});if(r.canceled)return null;target=r.filePath;if(!target.toLowerCase().endsWith('.kj'))target+='.kj';}const files=new Map(doc.files),used=new Set(m.manifest.assets.map(a=>a.path));for(const p of added)if(!used.has(p))files.delete(p);const candidate={manifest:m.manifest,scene:m.scene,files};verify(candidate);const b=K.encode(candidate);const tmp=target+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,b,{flag:'wx'});await fs.rename(tmp,target);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}filename=target;doc.manifest=m.manifest;doc.scene=m.scene;return {path:target};});
handle('studio:validate',m=>{const k=bundle(m);const player=verify(k);K.encode(k);return {player};});
handle('studio:subtitle',async(language)=>{const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:language==='en'?'Subtitles':'Napisy',extensions:['lrc','srt']}]});if(r.canceled)return null;const p=r.filePaths[0],b=await boundedRead(p);if(b.length>4*1024*1024)throw Error('Napisy przekraczają 4 MiB');return {kind:path.extname(p).slice(1).toLowerCase(),text:b.toString('utf8')};});
handle('studio:kfn',async()=>{let I;try{I=require('./upstream/import.cjs');}catch(e){throw Error('Najpierw uruchom npm run sync:player (moduł KFN).');}const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'KaraFun',extensions:['kfn']}]});if(r.canceled)return null;const p=r.filePaths[0],k=await I.importKfnAsync(await boundedRead(p),path.basename(p));verify(k);await clearAI();doc=k;filename=null;added=new Set();return model();});
handle('studio:autosave',async m=>{await atomic(recovery(),R.encode(bundle(m),filename));return true;});
handle('studio:recover',async()=>{let b;try{b=await boundedRead(recovery());}catch(e){if(e.code==='ENOENT')return null;throw e;}const k=R.decode(b);await clearAI();doc=k.doc;filename=k.path;added=new Set();return model();});
handle('studio:hasRecovery',async()=>{try{await fs.access(recovery());return true;}catch{return false;}});
handle('studio:clearRecovery',()=>fs.rm(recovery(),{force:true}));
handle('studio:aiRun',async(m,assetId,opts)=>{await clearAI();const k=bundle(m);K.validate(k,{draft:true});const a=k.manifest.assets.find(a=>a.id===assetId&&a.mime.startsWith('audio/'));if(!a||!k.manifest.audio.some(t=>t.asset===assetId))throw Error('Wybierz ścieżkę audio');const control={cancelled:false,child:null};aiControl=control;try{const r=await AI.execute(k.files.get(a.path),path.extname(a.path).slice(1),opts,msg=>{if(win&&!win.isDestroyed())win.webContents.send('studio:aiProgress',msg);},control);aiResult=r;return {...r.result,stems:r.stems.map(({name,role,size})=>({name,role,size}))};}finally{aiControl=null;}});
ipcMain.handle('studio:aiCancel',e=>{if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Forbidden');if(aiControl){aiControl.cancelled=true;AI.killTree(aiControl.child);}return true;});
handle('studio:aiDiscard',async()=>{await clearAI();return true;});
handle('studio:aiCommit',async(m,includeStems)=>{if(!aiResult)throw Error('Brak wyniku AI');const k=bundle(m);K.validate(k,{draft:true});const staged=[];let total=[...k.files.values()].reduce((s,b)=>s+b.length,0);if(includeStems===true)for(const s of aiResult.stems){const bytes=await boundedRead(s.path);total+=bytes.length;if(total>K.MAX-1024*1024)throw Error('Ścieżki przekroczyłyby limit KJ 256 MiB');const a=K.makeAsset(s.name,bytes);staged.push({a,bytes,role:s.role});}for(const {a,bytes,role} of staged){doc.files.set(a.path,bytes);added.add(a.path);}await clearAI();return staged.map(({a,role})=>({asset:a,track:{asset:a.id,name:a.name,role,gain:1}}));});
app.on('before-quit',()=>{if(aiControl){aiControl.cancelled=true;AI.killTree(aiControl.child);}if(aiResult)require('node:fs').rmSync(aiResult.dir,{recursive:true,force:true});});
let updatesEnabled = false;
function trustedUpdate(event, owner) {
  if (!owner || owner.isDestroyed() || event.sender !== owner.webContents ||
      event.senderFrame !== owner.webContents.mainFrame) throw Error('Forbidden');
}
ipcMain.handle('studio:version', event => {
  trustedUpdate(event, win);
  return {version:app.getVersion(), enabled:updatesEnabled};
});
// The native icon is packaged with the renderer assets on all platforms.
const iconPath=path.join(__dirname,'assets','icons',process.platform==='win32'?'karajoy-studio.ico':'512x512.png');
app.whenReady().then(()=>{
if(process.platform==='darwin'&&!app.isPackaged)app.dock?.setIcon(iconPath);
win=new BrowserWindow({icon:iconPath,width:1450,height:950,minWidth:900,minHeight:680,backgroundColor:'#141821',title:'KaraJoy Studio',webPreferences:{additionalArguments:['--studio-locale='+app.getSystemLocale()],preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
try {
  updatesEnabled = !!require('./updates.cjs').attach(win,app,ipcMain,trustedUpdate);
} catch(error) { console.warn('Aktualizacje Studio niedostępne',error.message); }
// Electron does not reliably display renderer confirm() during beforeunload.
// A native, parented dialog owns the decision; preventDefault here permits unload.
win.webContents.on('will-prevent-unload', event => {
  const en = app.getLocale().startsWith('en');
  const choice = dialog.showMessageBoxSync(win, {
    type: 'question',
    title: 'KaraJoy Studio',
    message: en ? 'The project has unsaved changes. Close without saving?' : 'Projekt zawiera niezapisane zmiany. Zamknąć bez zapisywania?',
    buttons: en ? ['Cancel', 'Close without saving'] : ['Anuluj', 'Zamknij bez zapisywania'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  if (choice === 1) event.preventDefault();
});
require('./application-menu.cjs').install({app,Menu:require('electron').Menu,ipcMain,win,trusted:trustedUpdate});
win.loadFile(path.join(__dirname,'index.html'));});
app.on('window-all-closed',()=>app.quit());

handle('studio:exportVideo',async(title,data,language)=>{if(!(data instanceof ArrayBuffer)||data.byteLength===0||data.byteLength>512*1024*1024)throw Error('Niepoprawne dane video');const name=String(title||(language==='en'?'song':'piosenka')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,120);const r=await dialog.showSaveDialog(win,{defaultPath:name+'.webm',filters:[{name:language==='pl'?'Wideo WebM':'WebM video',extensions:['webm']}]});if(r.canceled)return null;const target=r.filePath.toLowerCase().endsWith('.webm')?r.filePath:r.filePath+'.webm';await atomic(target,Buffer.from(data));return target;});
