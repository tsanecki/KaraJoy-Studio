'use strict';
(function(root){
const stages=[['prepare','Przygotowanie',''],['separate','Demucs — separacja wokalu','separate'],['transcribe','Whisper — rozpoznawanie tekstu','transcribe'],['forced','MMS — dopasowanie akustyczne','forced'],['rhythm','Analiza rytmu i BPM','rhythm'],['finalize','Weryfikacja wyników','']];
function create(options){return stages.map(([id,label,flag])=>({id,label,state:flag&&!options[flag]?'skipped':'pending',percent:null,message:''}));}
function update(rows,event){if(!event||typeof event!=='object')return rows;return rows.map(r=>{if(r.id!==event.stage||['skipped','done','error','cancelled'].includes(r.state)||!['running','done'].includes(event.state))return r;const pct=event.state==='done'?100:typeof event.percent==='number'&&Number.isFinite(event.percent)?Math.max(r.percent??0,Math.min(99,Math.max(0,event.percent))):null;return {...r,state:event.state,percent:pct,message:String(event.message||'')};});}
function finish(rows,reason){let index=rows.findIndex(r=>r.state==='running');if(index<0)index=rows.findIndex(r=>r.state==='pending');return rows.map((r,i)=>{if(reason==='done'&&['pending','running'].includes(r.state))return {...r,state:'done',percent:100,message:'Zakończono'};if(reason!=='done'&&i===index)return {...r,state:reason,message:reason==='cancelled'?'Anulowano':'Przerwano z błędem'};return r;});}
function summary(rows){const selected=rows.filter(r=>r.state!=='skipped');return {total:selected.length,done:selected.filter(r=>r.state==='done').length};}
const api={create,update,finish,summary};if(typeof module!=='undefined')module.exports=api;else root.AIProgress=api;
})(globalThis);
