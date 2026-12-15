const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('studio',{new:()=>ipcRenderer.invoke('studio:new'),open:()=>ipcRenderer.invoke('studio:open'),asset:k=>ipcRenderer.invoke('studio:asset',k),bytes:p=>ipcRenderer.invoke('studio:bytes',p),save:(m,a)=>ipcRenderer.invoke('studio:save',m,a)});
