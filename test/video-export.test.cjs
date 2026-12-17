const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('WebM export captures clean scene and mixer audio, saves and restores playback',async()=>{
 let saved=false,stopped=0,connected=0,drawn=0;
 const tracks=[{stop(){stopped++;}}],stream={addTrack(t){tracks.push(t);},getTracks(){return tracks;}};
 const box={Blob,ArrayBuffer,setTimeout,clearTimeout,cancelAnimationFrame(){},requestAnimationFrame(fn){return setTimeout(fn,0);},
 document:{body:{append(){}},createElement(tag){return tag==='canvas'?{captureStream(fps){assert.equal(fps,30);return stream;}}:{append(){},showModal(){},remove(){}};}}};
 box.MediaRecorder=class{static isTypeSupported(){return true;}constructor(s,opts){assert.equal(s,stream);assert.match(opts.mimeType,/webm/);}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['encoded'])});this.onstop();}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../src/video-export.js'),'utf8'),box);
 const audio={currentTime:3,playbackRate:.75,readyState:4,paused:true,ended:false,pause(){this.paused=true;},async play(){this.paused=false;this.currentTime=1;this.ended=true;}};
 await box.exportStudioVideo({project:{manifest:{title:'Demo'},scene:{width:1280,height:720}},player:{draw(c){assert.equal(c.width,1280);drawn++;}},duration:1000,seek(ms){audio.currentTime=ms/1000;},audio,context:{async resume(){},createMediaStreamDestination(){return {stream:{getAudioTracks(){return [{stop(){stopped++;}}];}}};}},mix:{connect(){connected++;},disconnect(){connected--; }},analyser:{},async save(title,data){assert.equal(title,'Demo');assert.ok(data.byteLength>0);saved=true;return 'demo.webm';},status(){}});
 assert.ok(saved);assert.ok(drawn>=2);assert.equal(stopped,2);assert.equal(connected,0);assert.equal(audio.currentTime,3);assert.equal(audio.playbackRate,.75);assert.equal(audio.paused,true);
});
