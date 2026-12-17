const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../src/upstream'),names=['timeline.js','text-effects.js','text-particles.js','cdg.js','pagination.js','sprite.js','lyric-guides.js','instrumental-breaks.js','media-effects.js','milkdrop.js','milkdrop-render.js'];
const part=fs.readFileSync(path.join(root,'render-functions.txt'),'utf8'),adapter=fs.readFileSync(path.join(__dirname,'renderer-adapter.txt'),'utf8');
const code=names.map(n=>fs.readFileSync(path.join(root,n),'utf8')).join('\n;\n')+'\n;\n'+adapter.replace('/* PLAYER_RENDER_FUNCTIONS */',()=>part);new vm.Script(code,{filename:'browser.js'});fs.writeFileSync(path.join(root,'browser.js'),code);console.log('Renderer built.');
