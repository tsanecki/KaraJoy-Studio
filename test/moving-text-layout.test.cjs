const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../src/upstream/text-effects.js'),P=require('../src/upstream/pagination.js');
const row=(start,end)=>({start,end,segments:[]});
const layer={lookAhead:1500,hold:200,fadeIn:400,fadeOut:200,lines:[row(65990,67740),row(67740,69210)]};
function offsetAt(t,r){const active=P.layout(layer,t);return T.movingRowOffsets(active,layer,t)[active.findIndex(a=>a.row===r)];}
test('moving rows do not jump when a new row becomes visible',()=>{
 const t=66240,r=layer.lines[0];assert.equal(offsetAt(t-1,r),0);assert.equal(offsetAt(t,r),0);
 assert.ok(Math.abs(offsetAt(t+1,r))<.002);assert.equal(offsetAt(t+400,r),-.5);
});
test('remaining moving row does not jump when earlier row disappears',()=>{
 const t=67940,r=layer.lines[1];assert.ok(Math.abs(offsetAt(t-1,r))<.003);assert.equal(offsetAt(t,r),0);assert.equal(offsetAt(t+1,r),0);
});
test('moving layout is deterministic when seeking and finite for zero fade windows',()=>{
 const t=66440,r=layer.lines[0],a=offsetAt(t,r);offsetAt(68000,layer.lines[1]);assert.equal(offsetAt(t,r),a);
 const l={lookAhead:0,hold:0,lines:[row(0,100),row(100,200)]};assert.ok(T.movingRowOffsets(P.layout(l,100),l,100).every(Number.isFinite));
});
