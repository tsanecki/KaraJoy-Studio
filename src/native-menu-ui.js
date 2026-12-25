'use strict';
// Renderer-side bridge. No toolbar or hidden command buttons are needed.
(()=>{
  if(!api?.onMenuCommand||!api?.publishMenuState)return;

  const modalOpen=()=>!!document.querySelector('dialog[open]');
  const textFocused=()=>{
    const active=document.activeElement;
    if(!active)return false;
    return active.isContentEditable || active.tagName==='TEXTAREA' ||
      (active.tagName==='INPUT' && !['button','checkbox','radio','range','color','file','hidden','submit','reset','image'].includes(active.type));
  };
  let previous='';
  function publish(){
    const state={
      language:document.documentElement.lang==='en'?'en':'pl',
      undo:(!tap&&undo.length>0)||textFocused(),
      redo:(!tap&&redo.length>0)||textFocused(),
      effects:!document.getElementById('effectpanel').hidden,
      blocked:modalOpen()
    };
    const next=JSON.stringify(state);
    if(next!==previous){previous=next;api.publishMenuState(state);}
  }
  api.onMenuCommand(id=>{
    if(modalOpen()||!Object.hasOwn(studioCommands,id))return;
    if((id==='undo'||id==='redo')&&textFocused()){
      document.execCommand(id);
    }else{
      runStudioCommand(id);
    }
    publish();
  });
  const observer=new MutationObserver(publish);
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  observer.observe(document.getElementById('effectpanel'),{attributes:true,attributeFilter:['hidden']});
  for(const dialog of document.querySelectorAll('dialog'))observer.observe(dialog,{attributes:true,attributeFilter:['open']});
  window.addEventListener('studio-language',publish);
  window.addEventListener('studio-history',publish);
  document.addEventListener('focusin',publish);
  document.addEventListener('focusout',()=>queueMicrotask(publish));
  publish();
})();
