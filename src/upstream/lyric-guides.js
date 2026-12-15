(function(root){
'use strict';
const fills=['file','wipe','block','none'],guides=['off','ball','start','both'];
const breakThresholds=[0,5,10,15,20,30];
const defaults=Object.freeze({fill:'file',guide:'off',breakMin:10});
function normalize(p){return {fill:fills.includes(p?.fill)?p.fill:defaults.fill,guide:guides.includes(p?.guide)?p.guide:defaults.guide,breakMin:breakThresholds.includes(p?.breakMin)?p.breakMin:defaults.breakMin};}
function mode(p,source){const {fill}=normalize(p);return fill==='file'?(source==='block'?'block':'wipe'):fill;}
// Absolute song time and measured glyph width, no accumulated frame state.
function ball(segment,t,width,size){if(!segment||!Number.isFinite(t)||t<segment.start||t>=segment.end||segment.end<=segment.start||!Number.isFinite(width)||width<=0||!segment.text.trim())return null;const p=(t-segment.start)/(segment.end-segment.start);return {x:width*p,y:-size*(.72+.48*4*p*(1-p)),radius:Math.max(3,size*.105)};}
function starting(row,t,lookAhead){const lead=Math.min(3000,Math.max(0,lookAhead??1000));if(!lead||t<row.start-lead||t>=row.start)return null;return Math.max(0,Math.min(1,1-(row.start-t)/lead));}
function activeSegment(row,t){return row.segments.find(p=>p.text.trim()&&p.end>p.start&&t>=p.start&&t<p.end);}
// Only one countdown per vocal layer, and none while that layer is singing.
function nextRow(layout,t,lookAhead){if(layout.some(({row})=>activeSegment(row,t)))return null;return layout.map(x=>x.row).filter(r=>r.segments.some(p=>p.text.trim())&&starting(r,t,lookAhead)!==null).sort((a,b)=>a.start-b.start)[0]||null;}
function drawBall(ctx,b){ctx.save();ctx.shadowBlur=0;ctx.shadowOffsetX=ctx.shadowOffsetY=0;ctx.beginPath();ctx.arc(b.x,b.y,b.radius,0,Math.PI*2);ctx.fillStyle='#ffdf55';ctx.fill();ctx.strokeStyle='#101624';ctx.lineWidth=Math.max(1,b.radius*.2);ctx.stroke();ctx.restore();}
function drawStart(ctx,x,width,size,progress){if(width<=0)return;const y=-size*.92,h=Math.max(3,size*.065);ctx.save();ctx.fillStyle='#000000aa';ctx.fillRect(x-1,y-1,width+2,h+2);ctx.fillStyle='#ffffff55';ctx.fillRect(x,y,width,h);ctx.fillStyle='#ffdf55';ctx.fillRect(x,y,width*progress,h);ctx.restore();}
const api={defaults,normalize,mode,ball,starting,activeSegment,nextRow,drawBall,drawStart};if(typeof module!=='undefined')module.exports=api;else root.LyricGuides=api;
})(globalThis);
