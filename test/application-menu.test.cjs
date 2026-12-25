'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {buildTemplate,install}=require('../src/application-menu.cjs');

const allIds=['new','open','save','saveas','exportvideo','undo','redo','aiToggle','effectsToggle','recover','validate','settings'];
const state={ready:true,blocked:false,undo:true,redo:false,effects:true};

test('menus have the requested command grouping and Polish/English labels',()=>{
  const pl=buildTemplate('pl',state,()=>{},'linux');
  const en=buildTemplate('en',state,()=>{},'win32');
  assert.deepEqual(pl.map(m=>m.label),['Plik','Edycja','Narzędzia']);
  assert.deepEqual(en.map(m=>m.label),['File','Edit','Tools']);
  assert.deepEqual(pl.map(m=>m.submenu.filter(i=>i.id).map(i=>i.id)),[
    ['new','open','save','saveas','exportvideo'],['undo','redo'],
    ['aiToggle','effectsToggle','recover','validate','settings']
  ]);
  assert.equal(pl[0].submenu.find(i=>i.id==='save').accelerator,'CmdOrCtrl+S');
  assert.equal(pl[1].submenu.find(i=>i.id==='undo').registerAccelerator,false);
  assert.equal(en[1].submenu.find(i=>i.id==='redo').label,'Redo');
  assert.equal(pl[2].submenu.find(i=>i.id==='settings').label,'Ustawienia…');
  assert.equal(en[2].submenu.find(i=>i.id==='settings').label,'Settings…');
  const mac=buildTemplate('pl',state,()=>{},'darwin');
  assert.deepEqual(mac.map(m=>m.label),['KaraJoy Studio','Plik','Edycja','Narzędzia']);
  assert.equal(mac[2].submenu.find(i=>i.id==='undo').registerAccelerator,undefined);
});

test('native menu synchronizes language, history, effects and modal state and rejects untrusted senders',()=>{
  const ipcMain=new EventEmitter();
  let current;
  const sent=[];
  const Menu={
    buildFromTemplate(template){
      const ids=new Map(template.flatMap(m=>m.submenu.filter(i=>i.id).map(i=>[i.id,i])));
      return {template,getMenuItemById:id=>ids.get(id)};
    },
    setApplicationMenu(menu){current=menu;}
  };
  const win=Object.assign(new EventEmitter(),{
    isDestroyed:()=>false,setAutoHideMenuBar(){},setMenuBarVisibility(){},
    webContents:{isDestroyed:()=>false,send:(...args)=>sent.push(args)}
  });
  const trusted=event=>{if(event!=='trusted')throw Error('Forbidden');};
  install({app:{getSystemLocale:()=> 'pl-PL'},Menu,ipcMain,win,trusted});
  assert.equal(current.template.at(-3).label,'Plik');
  assert.equal(current.getMenuItemById('save').enabled,false);
  const payload={language:'en',undo:true,redo:false,effects:true,blocked:false};
  ipcMain.emit('studio:menu-state','untrusted',payload);
  assert.equal(current.template.at(-3).label,'Plik');
  ipcMain.emit('studio:menu-state','trusted',payload);
  assert.equal(current.template.at(-3).label,'File');
  assert.equal(current.getMenuItemById('undo').enabled,true);
  assert.equal(current.getMenuItemById('redo').enabled,false);
  assert.equal(current.getMenuItemById('effectsToggle').checked,true);
  current.getMenuItemById('save').click({});
  assert.deepEqual(sent,[['studio:menu-command','save']]);
  current.getMenuItemById('settings').click({});
  assert.deepEqual(sent.at(-1),['studio:menu-command','settings']);
  current.getMenuItemById('redo').click({});
  assert.equal(sent.length,2);
  ipcMain.emit('studio:menu-state','trusted',{...payload,blocked:true});
  assert.equal(current.getMenuItemById('save').enabled,false);
  current.getMenuItemById('save').click({});
  assert.equal(sent.length,2);
  ipcMain.emit('studio:menu-state','trusted',{...payload,effects:false,redo:true});
  assert.equal(current.getMenuItemById('effectsToggle').checked,false);
  assert.equal(current.getMenuItemById('redo').enabled,true);
  win.emit('closed');
  assert.equal(ipcMain.listenerCount('studio:menu-state'),0);
});

test('header contains no toolbar, settings button or hidden command buttons',()=>{
  const html=readFileSync(require.resolve('../src/index.html'),'utf8');
  assert.match(html,/<header>[\s\S]*?<\/header>/);
  assert.ok(!html.includes('class="toolbar"'));
  for(const id of [...allIds,'settings-open'])assert.ok(!html.includes('id="'+id+'"'),id);
  assert.ok(html.includes('id="settings-dialog"'));
  assert.ok(html.includes('src="native-menu-ui.js"'));
});

test('preload passes menu commands and state through the existing context bridge',()=>{
  const ipcRenderer=new EventEmitter();
  const messages=[];
  let api;
  Object.assign(ipcRenderer,{send:(channel,data)=>messages.push([channel,data])});
  runInNewContext(readFileSync(require.resolve('../src/preload.cjs'),'utf8'),{
    require:id=>{assert.equal(id,'electron');return {ipcRenderer,contextBridge:{exposeInMainWorld(name,value){assert.equal(name,'studio');api=value;}}};},
    document:{documentElement:{lang:'pl'}},window:new EventTarget(),process:{argv:[]}
  });
  const commands=[];
  api.onMenuCommand(id=>commands.push(id));
  ipcRenderer.emit('studio:menu-command',{},'settings');
  assert.deepEqual(commands,['settings']);
  const data={language:'en',undo:true,redo:false,effects:false,blocked:false};
  api.publishMenuState(data);
  assert.deepEqual(messages,[['studio:menu-state',data]]);
});

test('renderer executes menu commands directly and synchronizes state without buttons',()=>{
  const states=[],calls=[],edits=[];
  const dialog={open:false},effects={hidden:true};
  const doc=new EventTarget();
  Object.assign(doc,{
    documentElement:{lang:'pl'},activeElement:null,
    querySelector:s=>s==='dialog[open]'&&dialog.open?dialog:null,
    querySelectorAll:()=>[dialog],
    getElementById:id=>id==='effectpanel'?effects:null,
    execCommand:id=>edits.push(id)
  });
  const observers=[];
  class Observer{constructor(fn){observers.push(fn);}observe(){}}
  const window=new EventTarget();
  const undo=[],redo=[];
  const studioCommands=Object.fromEntries(allIds.map(id=>[id,()=>calls.push(id)]));
  let dispatch;
  const api={onMenuCommand:fn=>{dispatch=fn;},publishMenuState:data=>states.push(JSON.parse(JSON.stringify(data)))};
  runInNewContext(readFileSync(require.resolve('../src/native-menu-ui.js'),'utf8'),{
    api,document:doc,window,MutationObserver:Observer,queueMicrotask,
    undo,redo,tap:null,studioCommands,runStudioCommand:id=>studioCommands[id]()
  });
  assert.equal(states.at(-1).language,'pl');
  dispatch('settings');
  dispatch('invalid');
  assert.deepEqual(calls,['settings']);
  undo.push('before');
  effects.hidden=false;
  doc.documentElement.lang='en';
  observers[0]();
  assert.deepEqual(states.at(-1),{language:'en',undo:true,redo:false,effects:true,blocked:false});
  dispatch('undo');
  assert.deepEqual(calls,['settings','undo']);
  doc.activeElement={tagName:'INPUT',type:'text'};
  doc.dispatchEvent(new Event('focusin'));
  dispatch('redo');
  assert.deepEqual(edits,['redo']);
  dialog.open=true;
  observers[0]();
  assert.equal(states.at(-1).blocked,true);
  dispatch('new');
  assert.deepEqual(calls,['settings','undo']);
});
