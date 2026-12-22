globalThis.PresetUI=(()=>{
  const dialog=$('presetDialog'), list=$('presetList'), search=$('presetSearch');
  const names=Object.keys(KaraPresets), canvas=$('presetCanvas'), info=$('presetInfo');
  const bytes=new Uint8Array(1024);
  const audioLevels={timeByteArray:bytes,timeByteArrayL:bytes,timeByteArrayR:bytes};
  let target=null,preview=null,timer=0,last=0,active='',failed=false;
  function tick(now){
    if(!dialog.open)return;
    timer=requestAnimationFrame(tick);
    if(now-last<33 || !list.value || failed)return;
    last=now;
    try{
      if(!preview)preview=butterchurn.default.createVisualizer(null,canvas,{width:480,height:270,pixelRatio:1,meshWidth:32,meshHeight:24});
      if(active!==list.value){
        preview.loadPreset(KaraPresets[list.value](),0);
        active=list.value;
      }
      const live=analyser && !audio.paused && !audio.ended;
      if(live)analyser.getByteTimeDomainData(bytes);
      else {
        const beat=0.25+0.75*Math.exp(-(now%500)/150);
        for(let i=0;i<bytes.length;i++)bytes[i]=128+beat*(82*Math.sin(i*.027+now*.01)+24*Math.cos(i*.28));
      }
      preview.render({audioLevels});
      info.textContent=live?uiText('Podgląd reaguje na odtwarzany utwór.'):uiText('Podgląd z rytmem demonstracyjnym.');
      $('presetPlay').textContent=audio.paused?uiText('Odtwórz utwór'):uiText('Pauza');
    }catch(error){
      failed=true;
      info.textContent=uiText('Podgląd WebGL 2 niedostępny. Nadal możesz osadzić preset.');
    }
  }
  function choose(){
    failed=false;
    $('presetApply').disabled=!list.value;
    $('presetName').textContent=list.value||uiText('Nie znaleziono presetów');
    canvas.hidden=!list.value;
    if(!list.value)info.textContent=uiText('Zmień wyszukiwaną frazę.');
  }
  function filter(preferred){
    const query=search.value.trim().toLowerCase();
    list.replaceChildren();
    for(const name of names)if(name.toLowerCase().includes(query))list.add(new Option(name,name));
    list.value=Array.from(list.options).some(o=>o.value===preferred)?preferred:list.options[0]?.value||'';
    $('presetCount').textContent=list.length+' / '+names.length;
    choose();
  }
  function open(layer){
    if(!project || working || drag || stageDrag)return;
    stopTap();
    if(!layer && project.scene.layers.filter(l=>l.type==='visualization').length>=4){
      status(uiText('Maksymalnie 4 wizualizacje. Wybierz istniejącą warstwę, aby zmienić preset.'));
      return;
    }
    target=layer?.id??null;
    const asset=project.manifest.assets.find(a=>a.id===layer?.visualization.presetAsset);
    $('presetHeading').textContent=layer?uiText('Zmień preset początkowy'):uiText('Dodaj wizualizację');
    $('presetApply').textContent=layer?uiText('Zmień preset'):uiText('Dodaj warstwę');
    $('presetPlay').disabled=!trackId;
    search.value='';
    filter(asset?.name?.replace(/\.milk$/i,'')||list.value);
    dialog.showModal();
    search.focus();
    timer=requestAnimationFrame(tick);
  }
  function apply(name){
    if(working || !dialog.open)return;
    const replace=target;
    dialog.close();
    action(async()=>{
      const resource=await api.preset(name);
      if(!resource)return;
      if(!urls.has(resource.id)){
        const data=await api.bytes(resource.path);
        urls.set(resource.id,URL.createObjectURL(new Blob([data],{type:resource.mime})));
      }
      working=false;
      change(()=>{
        const layer=PresetLayer.apply(project,resource,'visualization-'+id().slice(0,8),replace);
        selected=layer.id;
        selection=null;
        multi.clear();
        status(uiText('Osadzono ')+resource.name+uiText(' • Zapisz projekt, aby zachować zmiany.'));
      });
    });
  }
  function inspect(host,layer){
    const asset=project.manifest.assets.find(a=>a.id===layer.visualization.presetAsset);
    const panel=el('div',undefined,'preset-panel');
    panel.append(el('strong',asset?.name||uiText('Brak presetu początkowego')),btn(uiText('Zmień preset…'),()=>open(layer)));
    const blend=el('select');
    blend.add(new Option(uiText('Zwykłe'),'source-over'));
    blend.add(new Option(uiText('Addytywne'),'lighter'));
    blend.value=layer.visualization.blend;
    blend.onchange=()=>change(()=>{layer.visualization.blend=blend.value;});
    const label=el('label',uiText('Mieszanie'));
    label.append(blend);
    panel.append(label);
    if(layer.visualization.events.some(e=>e.property==='preset'))
      panel.append(el('small',uiText('Późniejsze zmiany presetu z osi czasu pozostaną zachowane.')));
    host.append(panel);
  }
  $('addvisual').onclick=()=>open(null);
  $('presetCancel').onclick=()=>dialog.close();
  $('presetPlay').onclick=()=>play();
  $('presetFile').onclick=()=>apply(null);
  $('presetApply').onclick=()=>{if(list.value)apply(list.value);};
  list.onchange=choose;
  list.ondblclick=()=>{if(list.value)apply(list.value);};
  search.oninput=()=>filter(list.value);
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.onclose=()=>cancelAnimationFrame(timer);
  return {inspect};
})();
