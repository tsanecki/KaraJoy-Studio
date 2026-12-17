const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('studio',{new:()=>ipcRenderer.invoke('studio:new'),open:()=>ipcRenderer.invoke('studio:open'),preset:name=>ipcRenderer.invoke('studio:preset',name),asset:k=>ipcRenderer.invoke('studio:asset',k),bytes:p=>ipcRenderer.invoke('studio:bytes',p),exportVideo:(title,bytes)=>ipcRenderer.invoke('studio:exportVideo',title,bytes),save:(m,a)=>ipcRenderer.invoke('studio:save',m,a),validate:m=>ipcRenderer.invoke('studio:validate',m),subtitle:()=>ipcRenderer.invoke('studio:subtitle'),kfn:()=>ipcRenderer.invoke('studio:kfn'),autosave:m=>ipcRenderer.invoke('studio:autosave',m),recover:()=>ipcRenderer.invoke('studio:recover'),hasRecovery:()=>ipcRenderer.invoke('studio:hasRecovery'),clearRecovery:()=>ipcRenderer.invoke('studio:clearRecovery'),aiRun:(m,id,o)=>ipcRenderer.invoke('studio:aiRun',m,id,o),aiCancel:()=>ipcRenderer.invoke('studio:aiCancel'),aiDiscard:()=>ipcRenderer.invoke('studio:aiDiscard'),aiCommit:(m,stems)=>ipcRenderer.invoke('studio:aiCommit',m,stems),onAIProgress:fn=>ipcRenderer.on('studio:aiProgress',(_e,msg)=>fn(msg))});

window.addEventListener('DOMContentLoaded',async()=>{
  const el=id=>document.getElementById(id);
  const {version,enabled}=await ipcRenderer.invoke('studio:version');
  el('studio-version').textContent=version;
  if(!enabled)return;
  const open=el('updates-open'), dialog=el('updates-dialog'), button=el('updates-check');
  const label=el('updates-status'), arm=el('updates-arm');
  const invoke=value=>ipcRenderer.invoke('updates:action',value);
  let initial;
  try {initial=await invoke('status');} catch {return;}
  el('updates-current').textContent='Zainstalowana wersja '+version;
  open.hidden=false;
  open.onclick=()=>dialog.showModal();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  function render({phase,version:next,armed}) {
    const ready=phase==='ready';
    open.classList.toggle('available',ready);
    open.textContent=ready?'● Aktualizacja '+next:'Aktualizacje';
    label.textContent=({
      idle:'Studio raz dziennie sprawdza aktualizacje i pobiera je w tle.',
      checking:'Sprawdzanie aktualizacji…',
      current:'Masz aktualną wersję.',
      downloading:'Pobieranie wersji '+next+'…',
      ready:'Wersja '+next+' jest gotowa do instalacji.'+
        (process.platform==='win32'?' Konfiguracja AI może wymagać połączenia z internetem.':''),
      readonly:'Przenieś AppImage do własnego katalogu z prawem zapisu i uruchom ponownie.',
      failed:'Nie udało się sprawdzić, pobrać lub zweryfikować aktualizacji. Spróbuj ponownie.'
    })[phase];
    button.disabled=ready||phase==='checking'||phase==='downloading';
    el('updates-choice').hidden=!ready;
    arm.checked=armed;
  }
  render(initial);
  ipcRenderer.on('updates:state',(_event,state)=>render(state));
  button.onclick=()=>invoke('check').catch(()=>{label.textContent='Błąd komunikacji. Spróbuj ponownie.';});
  arm.onchange=async()=>{
    arm.disabled=true;
    try{render(await invoke(arm.checked));}
    catch{arm.checked=!arm.checked;label.textContent='Nie udało się zmienić zgody na instalację.';}
    finally{arm.disabled=false;}
  };
});
