'use strict';
const K = require('./kj.cjs');
const license = require('node:fs').readFileSync(require('node:path').join(__dirname,'butterchurn/butterchurn-presets.LICENSE.txt'),'utf8');
const catalog = require('./butterchurn/catalog.json');

// Preserve the converted preset as inert data. The renderer resolves its name
// against the installed collection and never evaluates equations from the ZIP.
function encode(name) {
  if(typeof name!=='string' || !Object.hasOwn(catalog,name)) throw Error('Nieznany preset');
  const preset=catalog[name], b=preset.baseVals;
  const lines=['[preset00]','// KJ-Butterchurn-1 '+name,
    '// butterchurn-presets 2.4.7 / Jordan Berg / MIT',
    '// KJ-Preset-JSON '+JSON.stringify(preset),
    ...license.trim().split(/\r?\n/).map(line=>'// '+line),
    'fDecay='+Math.min(.99,Math.max(.75,b.decay??.96)),
    'nWaveMode='+(b.wave_mode??0),'fWaveAlpha=0.85','fWaveScale=1',
    'wave_r='+(b.wave_r??.6),'wave_g='+(b.wave_g??.75),'wave_b='+(b.wave_b??1),
    'zoom=1.008','per_frame_1=rot=sin(time*0.7)*0.012;wave_r=0.6+0.35*sin(time);wave_g=0.65+0.3*cos(time);'];
  const bytes=Buffer.from(lines.join('\n')+'\n');
  if(bytes.length>262144)throw Error('Zbyt duży preset');
  return bytes;
}
function store(doc,added,name,bytes) {
  if(bytes.length>262144)throw Error('Maksymalny rozmiar presetu wynosi 256 KiB.');
  require('./upstream/milkdrop.js').parsePreset(bytes.toString('utf8'));
  const asset=K.makeAsset(name,bytes);
  if(asset.mime!=='application/x-milkdrop')throw Error('Wymagany plik .milk');
  let total=bytes.length;
  for(const [path,b] of doc.files) {
    if(path.endsWith('.milk') && b.equals(bytes)) {
      const known=doc.manifest.assets.find(a=>a.path===path && a.mime===asset.mime);
      if(known)return known;
      if(added.has(path))return {...asset,path,id:path.slice(7,-5)};
    }
    total+=b.length;
  }
  if(total>K.MAX)throw Error('Przekroczono limit zasobów KJ');
  doc.files.set(asset.path,bytes);
  added.add(asset.path);
  return asset;
}
module.exports={encode,store};
