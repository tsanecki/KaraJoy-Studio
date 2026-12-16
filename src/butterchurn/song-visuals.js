// Adapt the numeric MilkDrop 1 subset. Never evaluate text or shaders from a song.
function butterPreset(p, mode = -1) {
  // The KJ can select a trusted built-in preset. Never execute embedded JS or GLSL.
  if (typeof p?.bundledName==='string' && typeof KaraPresets!=='undefined' && Object.hasOwn(KaraPresets,p.bundledName)) {
    const preset=KaraPresets[p.bundledName]();
    if(mode>=0)preset.baseVals.wave_mode=mode;
    return preset;
  }
  if (!p || p.warnings.length) return null;
  const equation = program => {
    if (program.some(([name])=>['constructor','prototype','megabuf','gmegabuf'].includes(name))) {
      throw Error('Niedozwolona zmienna presetu');
    }
    return vars => MilkDrop.run(program,vars);
  };
  const blank = () => ({baseVals:{enabled:0}});
  const waves = Array.from({length:4},blank);
  for (const w of p.waves) {
    const cost = w.point.reduce((sum,entry)=>sum+entry[1].length,0);
    waves[w.id] = {
      baseVals:{...w.base,enabled:1,samples:Math.max(2,Math.min(w.samples,Math.floor(24000/Math.max(cost,1)))),
        spectrum:+w.spectrum,usedots:+w.dots,thick:+w.thick,additive:+w.additive,scaling:w.scaling},
      init_eqs:equation(w.init),frame_eqs:equation(w.frame),point_eqs:w.point.length?equation(w.point):''
    };
  }
  const shapes = Array.from({length:4},blank);
  for (const shape of p.shapes) {
    shapes[shape.id] = {baseVals:{...shape.values},init_eqs:equation(shape.init),frame_eqs:equation(shape.frame)};
  }
  return {baseVals:{...p.base,...p.extra,wave_mode:mode>=0?mode:p.base.wave_mode},waves,
    shapes,init_eqs:equation(p.init),frame_eqs:equation(p.frame),
    pixel_eqs:p.pixel.length?equation(p.pixel):'',warp:'',comp:''};
}

function createSongVisuals(report) {
  const names = Object.keys(KaraPresets);
  const bytes = new Uint8Array(1024).fill(128);
  const audioLevels = {timeByteArray:bytes,timeByteArrayL:bytes,timeByteArrayR:bytes};
  const engines = new Map();
  const background = Symbol('background');
  let prefs = SongBackground.normalize(), choice = {mode:'none'}, token = '', eligible = false;
  let plasma, embedded = false;
  function stop() { if (plasma && !plasma.paused) plasma.pause(); }
  function release(id) {
    const state = engines.get(id);
    state?.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    engines.delete(id);
  }
  function configure(value,force=false) {
    const next = SongBackground.normalize(value);
    if (!force && next.mode===prefs.mode && next.preset===prefs.preset) return;
    prefs = next;
    choice = eligible ? SongBackground.choose(prefs,token,names) : {mode:'none'};
    if (choice.mode !== 'preset') release(background);
    if (choice.mode !== 'plasma') stop();
  }
  function load(song) {
    stop();
    for (const key of engines.keys()) release(key);
    token = song.base;
    eligible = SongBackground.eligible(song.scene);
    embedded = song.scene.layers.some(l=>l.type==='visualization');
    bytes.fill(128);
    configure(song.background,true);
  }
  function frame(id,key,factory,t) {
    let state = engines.get(id);
    if (state && (state.key!==key || t<state.time || t-state.time>500) && !state.failed) {
      release(id);
      state = null;
    }
    if (state?.failed && state.key===key) return null;
    try {
      if (!state || state.key!==key) {
        const preset = factory();
        if (!preset) {
          engines.set(id,{key,failed:true});
          return null;
        }
        const surface = document.createElement('canvas');
        surface.width=960; surface.height=540;
        const gl = surface.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false});
        state = {key,surface,gl,time:-Infinity};
        engines.set(id,state);
        if (!gl) throw Error('Brak WebGL 2');
        state.visualizer = butterchurn.default.createVisualizer(null,surface,{width:960,height:540,pixelRatio:1,meshWidth:32,meshHeight:24});
        state.visualizer.loadPreset(preset,0);
        // Keep a copy across animation frames. WebGL can discard the drawing buffer.
        state.copy = document.createElement('canvas');
        state.copy.width=960; state.copy.height=540;
        state.ctx=state.copy.getContext('2d');
      }
      if (state.gl.isContextLost()) throw Error('Utracono kontekst WebGL');
      if (t-state.time>=32) {
        state.visualizer.render({audioLevels});
        state.ctx.drawImage(state.surface,0,0);
        state.time=t;
      }
      return state.copy;
    } catch (error) {
      release(id);
      engines.set(id,{key,failed:true});
      report('Butterchurn: '+error.message+(id===background?' • Włączono animację KaraJoy.':' • Włączono klasyczny renderer.'));
      return null;
    }
  }
  function draw(ctx,t) {
    if (choice.mode==='none') return;
    let image = choice.mode==='preset' && frame(background,choice.preset,KaraPresets[choice.preset],t);
    if (!image) {
      if (!plasma) {
        plasma=document.createElement('video');
        plasma.loop=plasma.muted=plasma.playsInline=true;
        plasma.src='assets/plasma.mp4';
        plasma.onerror=()=>report('Nie można odtworzyć animacji KaraJoy.');
      }
      if (plasma.paused && !plasma.error && !plasma.blocked) {
        plasma.play().catch(e=>{if(e.name!=='AbortError'){plasma.blocked=true;report(e.message);}});
      }
      if (plasma.readyState<2) return;
      image=plasma;
    }
    ctx.save();
    ctx.globalAlpha=0.65;
    ctx.drawImage(image,0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.restore();
  }
  function capture(analyser) {
    if (!embedded && choice.mode!=='preset') return;
    if (analyser) analyser.getByteTimeDomainData(bytes);
    else bytes.fill(128);
  }
  function receive(data) {
    configure(data.background);
    const samples = SongBackground.samples(data.samples);
    if (samples) bytes.set(samples);
    else bytes.fill(128);
  }
  function packet(idle) {
    return {background:prefs,samples:!idle && (embedded || choice.mode==='preset') ? Array.from(bytes) : null};
  }
  return {configure,load,draw,stop,frame,capture,receive,packet};
}
