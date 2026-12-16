const PresetLayer=(()=>{
  function apply(project,asset,layerId,replaceId) {
    const {manifest:m,scene:s}=project;
    const target=replaceId==null?null:s.layers.find(l=>l.id===replaceId && l.type==='visualization');
    if(replaceId!=null && !target)throw Error('Wybrana warstwa już nie istnieje.');
    if(!target && (s.layers.length>=256 || s.layers.filter(l=>l.type==='visualization').length>=4))
      throw Error('Osiągnięto limit warstw. Utwór może mieć do 4 wizualizacji.');
    if(asset.mime!=='application/x-milkdrop' || asset.size>262144)throw Error('Niepoprawny zasób MilkDrop');
    const old=m.assets.find(a=>a.id===asset.id || a.path===asset.path);
    if(old && (old.id!==asset.id || old.sha256!==asset.sha256))throw Error('Konflikt zasobów');
    if(!old)m.assets.push(asset);
    if(!m.requiredFeatures.includes('milkdrop-v1'))m.requiredFeatures.push('milkdrop-v1');
    if(Number(m.version.split('.')[1])<5)m.version='1.5';
    const layer=target || {id:layerId,type:'visualization',x:s.width/2,y:s.height/2,
      visualization:{engine:'milkdrop-subset-v1',blend:'source-over',zoom:1,aspect:1,
        offsetX:0,offsetY:0,grayscale:0,opacity:1,tint:'#FFFFFF',waveMode:-1,events:[]}};
    layer.visualization.presetAsset=asset.id;
    if(!layer.name || layer.name.startsWith('MilkDrop · '))layer.name='MilkDrop · '+asset.name.replace(/\.milk$/i,'');
    if(!target){
      // Place the effect above existing backgrounds and behind the first caption.
      const i=s.layers.findIndex(l=>['text','lyrics','sprite','cdg'].includes(l.type));
      s.layers.splice(i<0?s.layers.length:i,0,layer);
    }
    return layer;
  }
  return {apply};
})();
if(typeof module!=='undefined')module.exports=PresetLayer;
