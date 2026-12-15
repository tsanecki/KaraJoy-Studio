const {test}=require('node:test'),assert=require('node:assert/strict'),T=require('../src/tools.js');
test('syllable splitting preserves exact letters, punctuation and whitespace',()=>{for(const t of ['Śpiewaj razem z nami!','  muzyka, śpiew  ','Niech żyje karaoke','zażółć gęślą jaźń'])assert.equal(T.splitText(t).join(''),t);assert.deepEqual(T.splitText('Ka|ra|oke'),['Ka','ra','oke']);assert.deepEqual(T.syllables('muzyka'),['mu','zy','ka']);});
test('LRC supports multiple time tags, offset and inferred endings',()=>{const r=T.parseLrc('[offset:100]\n[00:02.00][00:06.00]Hej\n[00:04.25]Muzyka');assert.deepEqual(r.map(x=>[x.start,x.end]),[[2100,4350],[4350,6100],[6100,8100]]);assert.equal(r[1].segments.map(x=>x.text).join(''),'Muzyka');});
test('SRT parses milliseconds, multiline text, and strips formatting',()=>{const r=T.parseSrt('1\r\n00:00:01,100 --> 00:00:03,500\r\n<i>Hej</i>\r\nrazem\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,100\r\nDalej');assert.equal(r.length,2);assert.equal(r[0].start,1100);assert.equal(r[0].end,3500);assert.equal(r[0].segments.map(x=>x.text).join(''),'Hej razem');});
test('drag/resize, snap and nonnegative time',()=>{assert.deepEqual(T.interval(100,300,-180,'move',10),[0,200]);assert.deepEqual(T.interval(100,300,75,'move',50),[200,400]);assert.deepEqual(T.interval(100,300,400,'left',1),[300,300]);assert.deepEqual(T.interval(100,300,-400,'right',1),[100,100]);});
test('subtitle segment times remain within row boundaries',()=>{for(const r of [...T.parseLrc('[00:00.01]bardzo krótki wiersz\n[00:00.02]hej'),...T.parseSrt('1\n00:00:00,000 --> 00:00:00,001\nMuzyka')])for(const p of r.segments)assert.ok(r.start<=p.start&&p.start<=p.end&&p.end<=r.end);});

test('English lyric syllables: common exceptions and spelling rules',()=>{
 const words={beautiful:['beau','ti','ful'],together:['to','geth','er'],forever:['for','ev','er'],tonight:['to','night'],hello:['hel','lo'],amazing:['a','ma','zing'],music:['mu','sic'],love:['love'],make:['make'],little:['lit','tle'],apple:['ap','ple'],people:['peo','ple'],world:['world'],running:['run','ning'],singing:['sing','ing'],wanted:['want','ed'],kissed:['kissed'],kisses:['kiss','es'],sunshine:['sun','shine'],quiet:['qui','et'],created:['cre','a','ted'],happiness:['hap','pi','ness'],stopped:['stopped'],rhythm:['rhythm'],queen:['queen'],fire:['fire'],"didn't":['did',"n't"],"we're":["we're"],BEAUTIFUL:['BEAU','TI','FUL']};
 for(const [w,expected] of Object.entries(words))assert.deepEqual(T.englishSyllables(w),expected,w);
});
test('English segmentation preserves whitespace, punctuation, casing and contractions',()=>{
 for(const s of ["  Don't stop believin’, we're together!  ","LOVE — it’s a beautiful day!",'Rock-and-roll, 123!',"I’ll sing, you’ll dance.",'\tHello\tworld!',"Didn’t you know?",'Beyoncé, déjà vu.','…'])assert.equal(T.splitText(s,'syllables-en').join(''),s);
 assert.deepEqual(T.splitText('Beau|ti|ful!','syllables-en'),['Beau','ti','ful!']);
 assert.deepEqual(T.splitText('Hello world','words'),['Hello ','world']);
 assert.deepEqual(T.splitText('muzyka'),['mu','zy','ka']);
});
test('English mode is propagated to timed rows and both subtitle formats',()=>{
 const text='Beautiful world!';const expected=['Beau','ti','ful ','world!'];
 for(const r of [T.row(text,1000,3000,'syllables-en'),T.parseLrc('[00:01.00]'+text,'syllables-en')[0],T.parseSrt('1\n00:00:01,000 --> 00:00:03,000\n'+text,'syllables-en')[0]]){
  assert.deepEqual(r.segments.map(p=>p.text),expected);assert.equal(r.start,1000);assert.equal(r.end,3000);
  assert.equal(r.segments[0].start,1000);assert.equal(r.segments.at(-1).end,3000);assert.ok(r.segments.every(p=>p.end>=p.start));
 }
 assert.equal(T.parseLrc('[00:01.00]Beautiful world!','words')[0].segments.length,2);
});
