import test from 'node:test';
import assert from 'node:assert/strict';
import {pipeline,demoSamples,reviewRecognition,groundedActions} from '../../src/ai.js';
import {parseKnown,parseNumber,parsePhone} from '../../src/lang/rules-v4.js';
import {readFile} from 'node:fs/promises';
const languages=['ur','pa','ps','sd','skr'];
const actionTypes=['customer.add','invoice.create','payment.record','stock.update','reminder.send','report.sales','report.dues','invoice.discount','report.best','invoice.discount+report.sales'];
test('50 localized non-demo commands take the real direct path with exact slots, never an LLM call',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Unexpected model invocation')};
 try{
 for(const language of languages)for(const [index,s] of demoSamples.entries()){
  const p=await pipeline({text:s.text[language],language,demo:false});
  assert.equal(p.method,'rules',language+' '+s.id);
  assert.equal(p.actions.map(a=>a.type).join('+'),actionTypes[index],language+' '+s.id);
  assert.ok(p.english);assert.ok(Number.isFinite(p.timings.totalMs));
  const a=p.actions[0];
  if(s.id==='customer')assert.deepEqual(a,{type:'customer.add',name:'احمد',phone:'03001234567'});
  if(s.id==='invoice'){assert.equal(a.customer,'احمد');assert.equal(a.items[0].quantity,1);assert.equal(a.items[0].price,12000);assert.ok(s.text[language].includes(a.items[0].name));}
  if(s.id==='payment')assert.deepEqual(a,{type:'payment.record',customer:'احمد',amount:2000});
  if(s.id==='stock'){assert.equal(a.quantity,50);assert.equal(a.price,400);assert.ok(s.text[language].includes(a.name));}
  if(s.id==='reminder')assert.equal(a.customer,'احمد');
  if(['discount','multi'].includes(s.id))assert.equal(a.amount,500);
 }
 }finally{globalThis.fetch=original}
});
test('Punjabi/Saraiki Shahmukhi, Devanagari and Gurmukhi commands preserve literal names and digits',async()=>{
 const cases=[
 ['pa','علی نوں گاہک بناؤ، اوہدا فون نمبر 03001234567 اے۔',{type:'customer.add',name:'علی',phone:'03001234567'}],
 ['pa','علی نوں گاہک بناؤ تے اوہدا فون نمبر اے zero three zero zero one two three four five six seven',{type:'customer.add',name:'علی',phone:'03001234567'}],
 ['pa','अली नू गाहक बनाओ उन्दा फोन नम्बर ०३००१२३४५६७',{type:'customer.add',name:'अली',phone:'03001234567'}],
 ['pa','ਅਲੀ ਨੂੰ ਗਾਹਕ ਬਣਾਓ ਉਹਦਾ ਫੋਨ ਨੰਬਰ ੦੩੦੦੧੨੩੪੫੬੭',{type:'customer.add',name:'ਅਲੀ',phone:'03001234567'}],
 ['skr','بشیر کوں گاہک بݨاؤ، فون نمبر ۰۳۰۰۱۲۳۴۵۶۷',{type:'customer.add',name:'بشیر',phone:'03001234567'}],
 ['pa','अली नू पंज हजार रुपये दा कुर्सी दा बिल भेजो',{type:'invoice.create',customer:'अली',items:[{name:'कुर्सी',quantity:1,price:5000}]}],
 ['pa','ਅਲੀ ਨੇ ਇੱਕ ਹਜ਼ਾਰ ਰੁਪਏ ਦੇ ਦਿੱਤੇ ਨੇ',{type:'payment.record',customer:'ਅਲੀ',amount:1000}],
 ['pa','اج کنی وکری ہوئی اے؟',{type:'report.sales'}],
 ['pa','अज्ज किन्नी विक्री होई ऐ',{type:'report.sales'}],
 ['pa','ਅੱਜ ਕਿੰਨੀ ਵਿਕਰੀ ਹੋਈ ਹੈ',{type:'report.sales'}],
 ['ps','علي پېرودونکی اضافه کړه، شمېره zero three zero zero one two three four five six seven',{type:'customer.add',name:'علي',phone:'03001234567'}],
 ['ps','احمد پنځه زره روپۍ ورکړې',{type:'payment.record',customer:'احمد',amount:5000}],
 ['sd','احمد هڪ هزار روپيا ادا ڪيا',{type:'payment.record',customer:'احمد',amount:1000}],
 ['skr','احمد ہک ہزار روپے ݙتے',{type:'payment.record',customer:'احمد',amount:1000}]
 ];
 for(const [lang,text,expected] of cases){const p=await pipeline({text,language:lang,demo:false});assert.deepEqual(p.actions,[expected],text);}
});
test('explicit last amount corrections take precedence in all five language fixtures',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../../ai/evaluation-manifest.json',import.meta.url),'utf8'));
 for(const r of manifest.filter(r=>r.id==='repair')){
  const p=await pipeline({text:r.reference,language:r.language,demo:false});assert.equal(p.method,'rules');
  assert.equal(p.actions[0].items[0].price,800,r.language);
 }
});
test('number guard rejects incomplete, ambiguous, extra and negative digits; accepts mixed phone speech',()=>{
 for(const p of ['0300123456','030012345678','03001234567ac','zero three zero zero one two three four five six','zero three garbage'])assert.equal(parsePhone(p),null,p);
 for(const p of ['0300-1234567','۰۳۰۰۱۲۳۴۵۶۷','०३००१२३४५६७','੦੩੦੦੧੨੩੪੫੬੭','0, 3, 0, 0, 1, 2, 3, 4, 5, 6, 7','zero three zero zero one two three four five six seven','+923001234567'])assert.equal(parsePhone(p),'03001234567',p);
 for(const n of ['-500','5.5','one two','500 600','five hundred hundred','abc'])assert.equal(parseNumber(n),null,n);
 for(const [n,v] of [['پنځه زره',5000],['ہک ہزار',1000],['هڪ هزار',1000],['پنج سو',500],['one thousand two hundred and thirty one',1231],['ਪੰਜ ਹਜ਼ਾਰ',5000],['पंज हजार',5000]])assert.equal(parseNumber(n),v,n);
 assert.equal(parseKnown('اج دی وکری دسو تے موسم دا حال دسو','pa'),null);
 assert.equal(parseKnown('अली नू गाहक बनाओ फोन नम्बर 03001234567ac','pa'),null);
 assert.equal(parseKnown('احمد ته بل جوړ کړه','ps'),null);
});
test('LLM fallback is one localized model request, validates exact phone and amounts',async()=>{
 const original=globalThis.fetch;let requests=0,answer={english:'Add a customer',actions:[{type:'customer.add',name:'رضا',phone:'03001234567'}],error:null};
 globalThis.fetch=async(_url,opts)=>{requests++;const body=JSON.parse(opts.body);assert.match(body.prompt,/پښتو/);assert.match(body.prompt,/پېرودونکی/);return {ok:true,json:async()=>({response:JSON.stringify(answer)})};};
 try{
 const transcript='رضا زموږ له دکان سره راکړه لري، د اړیکې لپاره 03001234567';
 const result=await pipeline({text:transcript,language:'ps',demo:false});
 assert.equal(result.method,'llm');assert.equal(requests,1);assert.equal(result.actions[0].phone,'03001234567');
 answer.actions[0].phone='03001234568';
 await assert.rejects(()=>pipeline({text:transcript,language:'ps',demo:false}),/UNSUPPORTED_OR_MISSING/);
 assert.equal(requests,2);
 assert.equal(groundedActions('احمد ته پنځه زره روپۍ ورکړې',[{type:'payment.record',customer:'احمد',amount:500}]),false);
 assert.equal(groundedActions('احمد ته پنځه زره روپۍ ورکړې',[{type:'payment.record',customer:'احمد',amount:5000}]),true);
 }finally{globalThis.fetch=original;}
});
test('all language speech-over-transport fixtures keep transcript and review without fabricating real ASR evidence',async()=>{
 for(const language of languages){
  const p=await pipeline({path:'synthetic-fixture-does-not-exist.wav',language,demo:false,recognizer:async()=>reviewRecognition({text:demoSamples[5].text[language],confidence:0.28,model:'small',processingMs:200})});
  assert.equal(p.actions[0].type,'report.sales');assert.equal(p.needsReview,true);assert.equal(p.asrModel,'small');assert.ok(Number.isFinite(p.timings.asrMs));
 }
 assert.equal(reviewRecognition({text:'अली नू गाहक बनाओ',confidence:.99}).needsReview,true);
});
test('regional route carried through pipeline; a proxy never masquerades as dedicated',async()=>{
 const p=await pipeline({path:'fixture.wav',language:'skr',demo:false,recognizer:async()=>reviewRecognition({text:demoSamples[5].text.skr,confidence:.95,model:'small',modelRoute:'proxy-fallback',processingMs:100})});
 assert.equal(p.asrRoute,'proxy-fallback');assert.equal(p.needsReview,true);assert.equal(p.actions[0].type,'report.sales');
 assert.equal(reviewRecognition({text:demoSamples[5].text.skr,confidence:.95,modelRoute:'dedicated'}).needsReview,false);
});
