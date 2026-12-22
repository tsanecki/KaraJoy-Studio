(function(root){'use strict';
// Polish syllabification heuristic, not a pronunciation dictionary. Preserve exact text.
const vowel=c=>/[aąeęioóuy]/i.test(c||'');
function syllables(word){const nuclei=[];for(let i=0;i<word.length;i++)if(vowel(word[i])&&!(word[i].toLowerCase()==='i'&&vowel(word[i+1])&&i>0&&!vowel(word[i-1])))nuclei.push(i);if(nuclei.length<2)return [word];let start=0,out=[];for(let n=1;n<nuclei.length;n++){const a=nuclei[n-1],b=nuclei[n];let split=b; if(b>a+1){split=b-1;const prefix=word.slice(a+1,b).toLowerCase();for(const d of ['dzi','dź','dż','ch','cz','sz','rz','dz','ci','si','zi','ni'])if(prefix.endsWith(d)){split=b-d.length;break;}if(word[split]?.toLowerCase()==='i'&&split>a+1)split--; }out.push(word.slice(start,split));start=split;}out.push(word.slice(start));return out.filter(Boolean);}
// English spelling-based approximation. Explicit exceptions cover common lyric words.
// Entries are spelling boundaries, not phonemes; original case and punctuation survive.
const enExceptions=new Map([
 'a|gain','a|lone','a|way','a|live','a|wake','a|cross','a|bout','a|bove','a|round',
 'al|ways','al|most','al|ready','an|oth|er','an|y','an|y|one','an|y|thing','an|y|where',
 'beau|ti|ful','be|lieve','be|cause','be|fore','be|hind','be|gin','be|long','be|tween','be|yond',
 'broth|er','chil|dren','choc|o|late','com|ing','could','would','should','though','through','thought','bought',
 'daugh|ter','danc|ing','dream|ing','did|n’t','did|nt','does|nt','does','done','driv|ing','dy|ing',
 'en|ough','ev|ery','ev|ery|one','ev|ery|thing','ev|ery|where','ev|en','eye','eyes',
 'fam|i|ly','fa|ther','feel|ing','fire','flow|er','for|ev|er','for|get','for|giv|ing','friend','friends',
 'giv|ing','go|ing','gone','heav|en','heart','hearts','high|er','hold|ing','hon|ey','hour','hours',
 'i|mag|ine','in|to','is|land','is|lands','jour|ney','knowl|edge','laugh|ing','learn|ing','leave','leav|ing',
 'let|ting','list|en','lit|tle','live','lives','liv|ing','lov|ing','loved','lov|er','lov|ers',
 'mak|ing','may|be','mem|o|ry','mem|o|ries','moth|er','moun|tain','mu|sic','my|self','ne|ver',
 'noth|ing','no|one','o|cean','one','once','on|ly','oth|er','oth|ers','our','ours','peo|ple',
 'pic|ture','pie','peace','place','qui|et','qui|et|ly','read|y','re|al','re|al|ly','re|mem|ber',
 'rhythm','rhythms','riv|er','run|ning','say|ing','sec|ond','sev|en','shad|ow','shad|ows','shoul|der',
 'sing|ing','sing|er','sis|ter','some|one','some|thing','some|where','sor|ry','soul','spe|cial','stay|ing',
 'strong|er','sud|den|ly','sweet|heart','tak|ing','talk|ing','tears','to|geth|er','to|day','to|mor|row',
 'to|night','trou|ble','tru|ly','try|ing','un|der','un|til','wait|ing','walk|ing','want|ed','watch|ing',
 'wa|ter','wea|ther','whis|per','whole','win|dow','with|out','wom|an','wom|en','won|der','won|der|ful',
 'world','would|nt','writ|ing','yes|ter|day','your|self','yours','you','youth',
 'ques|tion','na|tion','sta|tion','mo|tion','e|mo|tion','pa|tience','pa|tient','mo|ment','min|ute',
 'air|plane','sun|shine','moon|light','star|light','mid|night','day|light','rain|bow','life|time',
 'good|bye','good|night','home|town','heart|beat','heart|break','dream|er','hope|less','hope|ful',
 'smil|ing','smiled','cried','cry|ing','tried','played','play|ing','wish|es','kiss|es','chang|es',
 'cre|a|ted','cre|a|tor','cre|a|tion','i|de|a','i|de|as','po|em','po|et','po|e|try','re|act','re|al|i|ty','di|et','di|a|mond','li|on','gi|ant','vi|o|lin','vi|o|let','ra|di|o','au|di|o','pi|a|no','flu|id','du|et','need|ed','start|ed','end|ed','wait|ed','danc|es','voic|es','clos|es','ros|es','goes','says'
].map(s=>[s.replace(/[|’']/g,''),s.replace(/[’']/g,'').split('|').map(p=>p.length)]));
function englishSyllables(word){
 // Strip apostrophes only for analysis, mapping spelling boundaries to the original.
 const chars=[],positions=[];for(let i=0;i<word.length;i++)if(word[i]!=="'"&&word[i]!=='’'){chars.push(word[i].toLowerCase());positions.push(i);}
 const w=chars.join('');if(!/^[a-z]+$/.test(w))return [word];
 const cut=boundaries=>{let start=0;const out=[];for(const b of boundaries){const at=positions[b];if(at>start){out.push(word.slice(start,at));start=at;}}out.push(word.slice(start));return out.filter(Boolean);};
 const known=enExceptions.get(w);if(known){let at=0;return cut(known.slice(0,-1).map(n=>at+=n));}
 // Vowel teams count as one nucleus; initial y and u after q are consonantal.
 const isV=i=>i>=0&&i<w.length&&(/[aeiou]/.test(w[i])&&!(w[i]==='u'&&w[i-1]==='q')||w[i]==='y'&&i>0);
 const nuclei=[];for(let i=0;i<w.length;){if(!isV(i)){i++;continue;}const a=i++;while(isV(i))i++;nuclei.push([a,i]);}
 if(nuclei.length<2)return [word];
 // Final silent e, with syllabic consonant+le and pronounced -ed/-es exceptions.
 const last=nuclei.at(-1), before=w.slice(0,last[0]);
 if(w.endsWith('le')&&w.length>3&&!isV(w.length-3)&&last[0]===w.length-1){/* keep syllabic -le */}
 else if(last[1]-last[0]===1&&w[last[0]]==='e'){
  const tail=w.slice(last[0]+1);
  if(tail===''||tail==='d'&&!/[td]$/.test(before)||tail==='s'&&!/(?:[sxz]|ch|sh|dg|c|g)$/.test(before))nuclei.pop();
 }
 const onset=new Set(['bl','br','cl','cr','dr','fl','fr','gl','gr','pl','pr','sl','sm','sn','sp','st','sw','tr','tw','sk','sc','sh','ch','th','ph','wh','qu','sch','scr','spl','spr','str','thr','shr','squ']);
 const boundaries=[];for(let i=1;i<nuclei.length;i++){
  const a=nuclei[i-1][1],b=nuclei[i][0],cluster=w.slice(a,b);let start=b;
  if(cluster.length){start=b-1;for(let n=Math.min(3,cluster.length);n>=2;n--)if(onset.has(cluster.slice(-n))){start=b-n;break;}}
  if(i===nuclei.length-1&&w.endsWith('le')&&cluster.endsWith('l')&&cluster.length>1)start=b-2;
  if(i===nuclei.length-1&&w.endsWith('ing')&&cluster.endsWith('ng'))start=b;
  boundaries.push(Math.max(a,start));
 }
 return cut(boundaries);
}
function splitText(line, mode='syllables', joinSingleLetters=false) {
  if (line.includes('|')) return line.split('|').filter(Boolean);
  if (mode === 'words') return line.match(/\s*\S+\s*/gu) || [];

  const parts = [];
  const en = mode === 'syllables-en';
  const tokens = en ? /\p{L}+(?:['’]\p{L}+)*|[^\p{L}]+/gu : /\p{L}+|[^\p{L}]+/gu;
  let joinNext = false;
  for (const match of line.matchAll(tokens)) {
    const token = match[0];
    if (!/^\p{L}/u.test(token)) {
      if (parts.length) parts[parts.length - 1] += token;
      else parts.push(token);
      // Preserve the exact space, but never join across punctuation or a line break.
      joinNext = joinNext && /^[^\S\r\n\u2028\u2029]+$/u.test(token);
      continue;
    }
    const pieces = en ? englishSyllables(token) : syllables(token);
    if (joinNext) parts[parts.length - 1] += pieces.shift();
    parts.push(...pieces);
    // Check the whole word, not its final syllable (e.g. the "a" in "idea").
    joinNext = joinSingleLetters && /^\p{L}$/u.test(token);
  }
  return parts;
}
function row(text,start,end,mode='syllables'){const parts=splitText(text,mode);return {start,end,segments:parts.map((text,i)=>({text,start:Math.round(start+(end-start)*i/parts.length),end:Math.round(start+(end-start)*(i+1)/parts.length)}))};}
function stamp(s){const p=s.replace(',','.').split(':').map(Number);return Math.round(p.reduce((a,b)=>a*60+b,0)*1000);}
function parseLrc(raw,mode='syllables'){let entries=[],offset=0;for(const line of raw.replace(/^\uFEFF/,'').split(/\r?\n/)){const off=line.match(/^\[offset:([+-]?\d+)\]/i);if(off){offset=Number(off[1]);continue;}const times=[...line.matchAll(/\[(\d{1,3}:\d{2}(?:\.\d{1,3})?)\]/g)];const text=line.replace(/\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]/g,'');if(text.trim())for(const t of times)entries.push({start:stamp(t[1]),text});}entries=entries.map(x=>({...x,start:Math.max(0,x.start+offset)})).sort((a,b)=>a.start-b.start);return entries.map((x,i)=>row(x.text,x.start,Math.max(x.start,entries[i+1]?.start??x.start+2000),mode));}
function parseSrt(raw,mode='syllables'){const rows=[];for(const block of raw.replace(/^\uFEFF/,'').replace(/\r/g,'').trim().split(/\n\s*\n/)){const lines=block.split('\n'),i=lines.findIndex(x=>x.includes('-->'));if(i<0)continue;const m=lines[i].match(/(\d+:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d+:\d{2}:\d{2}[,.]\d{3})/);if(!m)continue;const a=stamp(m[1]),b=stamp(m[2]),text=lines.slice(i+1).join(' ').replace(/<[^>]*>/g,'');if(b>=a&&text.trim())rows.push(row(text,a,b,mode));}return rows.sort((a,b)=>a.start-b.start);}
function interval(start,end,delta,kind,snap=1){const round=x=>Math.round(x/snap)*snap; if(kind==='left')return [Math.max(0,Math.min(end,round(start+delta))),end];if(kind==='right')return [start,Math.max(start,round(end+delta))];const a=Math.max(0,round(start+delta));return [a,a+end-start];}
const styles={Classic:{fill:'#ffffff',highlight:'#ffe25a',outline:'#000000',fontSize:64,outlineWidth:4},Neon:{fill:'#dbeafe',highlight:'#f472db',outline:'#6d28d9',fontSize:68,outlineWidth:6},Minimal:{fill:'#dddddd',highlight:'#ffffff',outline:'#222222',fontSize:58,outlineWidth:2},Rock:{fill:'#ffffff',highlight:'#ef4444',outline:'#000000',fontSize:72,outlineWidth:5},Duet:{fill:'#ffffff',highlight:'#67e8f9',outline:'#172554',fontSize:60,outlineWidth:4}};
const api={syllables,englishSyllables,splitText,row,parseLrc,parseSrt,interval,styles};if(typeof module!=='undefined')module.exports=api;else root.StudioTools=api;})(globalThis);
