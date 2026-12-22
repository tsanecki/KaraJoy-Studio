/* Real-time canvas + Web Audio capture, using Chromium's built-in WebM encoder. */
globalThis.exportStudioVideo=async function({project,player,duration,seek,audio,context,mix,analyser,save,status,uiText = text => text}){
 const mime=['video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus'].find(x=>MediaRecorder.isTypeSupported(x));
 if(!mime)throw Error(uiText('Brak obsługi eksportu WebM.'));
 const dialog=document.createElement('dialog'),label=document.createElement('p'),cancel=document.createElement('button');
 cancel.textContent=uiText('Anuluj eksport');dialog.append(label,cancel);document.body.append(dialog);dialog.showModal();
 const canvas=document.createElement('canvas');canvas.width=project.scene.width;canvas.height=project.scene.height;
 const destination=context.createMediaStreamDestination(),stream=canvas.captureStream(30);
 for(const track of destination.stream.getAudioTracks())stream.addTrack(track);
 let recorder,frame,chunks=[],bytes=0,cancelled=false,failure;
 const abort=()=>{cancelled=true;if(recorder?.state==='recording')recorder.stop();};
 dialog.onkeydown=e=>e.stopPropagation();
 cancel.onclick=abort;dialog.oncancel=e=>{e.preventDefault();abort();};
 const previous={time:audio.currentTime,rate:audio.playbackRate};
 audio.pause();audio.playbackRate=1;mix.connect(destination);
 try{
  await context.resume();
  if(audio.readyState<1)await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{audio.removeEventListener('loadedmetadata',done);reject(Error(uiText('Nie udało się wczytać audio.')));},10000);function done(){clearTimeout(timeout);resolve();}audio.addEventListener('loadedmetadata',done,{once:true});});
  seek(0);
  if(audio.seeking)await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{audio.removeEventListener('seeked',done);reject(Error(uiText('Nie udało się przewinąć audio.')));},10000);function done(){clearTimeout(timeout);resolve();}audio.addEventListener('seeked',done,{once:true});});
  if(cancelled)return;
  player.draw(canvas,project,0,false,1,analyser);
  recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000});
  const stopped=new Promise((resolve,reject)=>{
   recorder.ondataavailable=e=>{if(e.data.size){bytes+=e.data.size;if(bytes>512*1024*1024){failure=Error(uiText('Eksport przekroczył limit 512 MiB.'));recorder.stop();}else chunks.push(e.data);}};
   recorder.onerror=e=>reject(e.error||Error(uiText('Błąd kodowania video.')));
   recorder.onstop=resolve;
  });
  function draw(){try{const t=audio.currentTime*1000;player.draw(canvas,project,t,!audio.paused,1,analyser);label.textContent=uiText('Eksport WebM: ')+Math.min(100,Math.round(t/duration*100))+uiText('% — nie minimalizuj okna.');if(audio.ended||t>=duration){recorder.stop();return;}frame=requestAnimationFrame(draw);}catch(e){failure=e;recorder.stop();}}
  recorder.start(1000);
  try{await audio.play();frame=requestAnimationFrame(draw);await stopped;}finally{if(recorder.state!=='inactive')recorder.stop();}
  if(failure)throw failure;
  if(!cancelled){const data=await new Blob(chunks,{type:mime}).arrayBuffer();const result=await save(project.manifest.title,data);status(result?uiText('Video zapisane: ')+result:uiText('Zapis video anulowany.'));}
  else status(uiText('Eksport anulowany.'));
 }finally{
  cancelAnimationFrame(frame);audio.pause();mix.disconnect(destination);stream.getTracks().forEach(t=>t.stop());chunks=[];audio.playbackRate=previous.rate;seek(previous.time*1000);dialog.remove();
 }
};
