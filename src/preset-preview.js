// Adapt the original Studio Canvas renderer without modifying the pinned player sources.
const StudioPresets=(()=>{
  let engine;
  function reset(){
    engine?.load({scene:{layers:[]}});
    engine=null;
  }
  function capture(analyser){engine?.capture(analyser);}
  function parse(text){
    const data=MilkDrop.parsePreset(text);
    const name=/^\/\/ KJ-Butterchurn-1 ([^\r\n]{1,256})\r?$/m.exec(text)?.[1];
    if(name && Object.hasOwn(KaraPresets,name))data.bundledName=name;
    return data;
  }
  function create(presets,report){
    const base=MilkDropRender.create(presets);
    if(![...presets.values()].some(p=>p.bundledName))return base;
    engine??=createSongVisuals(report);
    const slot=Symbol('Studio');
    const small=document.createElement('canvas');
    small.width=480;small.height=270;
    return {
      render(state,t,a,playing){
        const p=presets.get(state.presetAsset);
        if(p?.bundledName && engine){
          const image=engine.frame(slot,p.bundledName+':'+state.waveMode,()=>butterPreset(p,state.waveMode),t);
          if(image)return image;
        }
        return base.render(state,t,a,playing);
      },
      filtered(frame,s){
        if(!s.grayscale && s.tint.toUpperCase()==='#FFFFFF')return frame;
        small.getContext('2d').drawImage(frame,0,0,480,270);
        return base.filtered(small,s);
      }
    };
  }
  return {parse,create,capture,reset};
})();
globalThis.StudioPresetAdapter=StudioPresets;
