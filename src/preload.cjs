const {contextBridge,ipcRenderer}=require('electron');
const systemLocale = process.argv.find(arg => arg.startsWith('--studio-locale='))?.split('=')[1];
const language = () => document.documentElement.lang;
contextBridge.exposeInMainWorld('studio',{systemLocale,new:()=>ipcRenderer.invoke('studio:new',language()),open:()=>ipcRenderer.invoke('studio:open',language()),preset:name=>ipcRenderer.invoke('studio:preset',name),asset:k=>ipcRenderer.invoke('studio:asset',k,language()),bytes:p=>ipcRenderer.invoke('studio:bytes',p),exportVideo:(title,bytes)=>ipcRenderer.invoke('studio:exportVideo',title,bytes,language()),save:(m,a)=>ipcRenderer.invoke('studio:save',m,a,language()),validate:m=>ipcRenderer.invoke('studio:validate',m),subtitle:()=>ipcRenderer.invoke('studio:subtitle',language()),kfn:()=>ipcRenderer.invoke('studio:kfn'),autosave:m=>ipcRenderer.invoke('studio:autosave',m),recover:()=>ipcRenderer.invoke('studio:recover'),hasRecovery:()=>ipcRenderer.invoke('studio:hasRecovery'),clearRecovery:()=>ipcRenderer.invoke('studio:clearRecovery'),aiRun:(m,id,o)=>ipcRenderer.invoke('studio:aiRun',m,id,o),aiCancel:()=>ipcRenderer.invoke('studio:aiCancel'),aiDiscard:()=>ipcRenderer.invoke('studio:aiDiscard'),aiCommit:(m,stems)=>ipcRenderer.invoke('studio:aiCommit',m,stems),onAIProgress:fn=>ipcRenderer.on('studio:aiProgress',(_e,msg)=>fn(msg)),onMenuCommand:fn=>ipcRenderer.on('studio:menu-command',(_e,id)=>fn(id)),publishMenuState:state=>ipcRenderer.send('studio:menu-state',state)});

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
  const translate = (pl, en) => language() === 'en' ? en : pl;
  open.hidden=false;
  open.onclick=()=>dialog.showModal();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  let current;
  window.addEventListener('studio-language', () => render(current));
  function render(state) {
    current = state;
    const {phase, version:next, armed} = state;
    el('updates-current').textContent=translate('Zainstalowana wersja ', 'Installed version ')+version;
    const ready=phase==='ready';
    open.classList.toggle('available',ready);
    open.textContent=ready?translate('● Aktualizacja ', '● Update ')+next:translate('Aktualizacje', 'Updates');
    label.textContent=({
      idle:translate('Studio raz dziennie sprawdza aktualizacje i pobiera je w tle.', 'Studio checks for updates daily and downloads them in the background.'),
      checking:translate('Sprawdzanie aktualizacji…', 'Checking for updates…'),
      current:translate('Masz aktualną wersję.', 'You are up to date.'),
      downloading:translate('Pobieranie wersji ', 'Downloading version ')+next+'…',
      ready:translate('Wersja ', 'Version ')+next+translate(' jest gotowa do instalacji.', ' is ready to install.')+
        (process.platform==='win32'?translate(' Konfiguracja AI może wymagać połączenia z internetem.', ' AI setup may require an internet connection.'):''),
      readonly:translate('Przenieś AppImage do własnego katalogu z prawem zapisu i uruchom ponownie.', 'Move the AppImage to a writable folder and restart.'),
      failed:translate('Nie udało się sprawdzić, pobrać lub zweryfikować aktualizacji. Spróbuj ponownie.', 'Could not check, download or verify the update. Try again.')
    })[phase];
    button.disabled=ready||phase==='checking'||phase==='downloading';
    el('updates-choice').hidden=!ready;
    arm.checked=armed;
  }
  render(initial);
  ipcRenderer.on('updates:state',(_event,state)=>render(state));
  button.onclick=()=>invoke('check').catch(()=>{label.textContent=translate('Błąd komunikacji. Spróbuj ponownie.', 'Communication error. Try again.');});
  arm.onchange=async()=>{
    arm.disabled=true;
    try{render(await invoke(arm.checked));}
    catch{arm.checked=!arm.checked;label.textContent=translate('Nie udało się zmienić zgody na instalację.', 'Could not change the installation preference.');}
    finally{arm.disabled=false;}
  };
});
