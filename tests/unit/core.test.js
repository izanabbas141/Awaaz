import test from 'node:test';import assert from 'node:assert/strict';
import {actionsSchema} from '../../src/catalogue.js';import {pipeline,demoSamples} from '../../src/ai.js';import {Store} from '../../src/store.js';
test('strict schema rejects unknown action, negative amount and extra fields',()=>{for(const a of [{type:'delete.all'},{type:'payment.record',customer:'A',amount:-1},{type:'report.sales',tenantId:'other'}])assert.equal(actionsSchema.safeParse([a]).success,false)});
test('strict schema accepts known actions',()=>assert.equal(actionsSchema.safeParse([{type:'stock.update',name:'tea',quantity:50,price:400}]).success,true));
test('all 50 localized text fixtures parse in demo',async()=>{for(const l of ['ur','pa','ps','sd','skr'])for(const x of demoSamples){let p=await pipeline({text:x.text[l],language:l,demo:true});assert(p.actions.length>0);}});
test('correction and multiple actions',async()=>{let p=await pipeline({text:'Send invoice 5000 to Ahmed for machine, no make it 6000',language:'ur',demo:true});assert.equal(p.actions[0].items[0].price,6000);let m=await pipeline({text:'Give Ahmed 500 off his last bill and how much did I sell today?',language:'ur',demo:true});assert.equal(m.actions.length,2)});
test('unsupported or incomplete command fails',async()=>assert.rejects(()=>pipeline({text:'delete everything',language:'ur',demo:true})));
test('tenant guard fails closed and rejects mismatched key',async()=>{let s=new Store();await assert.rejects(()=>s.list('invoices',null),/TENANT_REQUIRED/);await assert.rejects(()=>s.list('invoices','a',{tenantId:'b'}),/TENANT_MISMATCH/);});
test('live Urdu rule parser handles all nine actions, numeric speech, Unicode digits and multi action',async()=>{
 const cases=[
 ['علی کو گاہک بنائیں، فون نمبر ۰۳۰۰۱۲۳۴۵۶۸۔','customer.add','phone','03001234568'],
 ['علی کو پانچ ہزار روپے کا کرسی کا بل بھیجیں۔','invoice.create','items',[{name:'کرسی',quantity:1,price:5000}]],
 ['علی نے ایک ہزار روپے ادا کر دیے ہیں۔','payment.record','amount',1000],
 ['چائے کے پچاس پیکٹ چار سو روپے فی پیکٹ شامل کریں۔','stock.update','quantity',50],
 ['علی کو بقایا رقم کی یاد دہانی بھیجیں۔','reminder.send','customer','علی'],
 ['علی کے بل میں پانچ سو روپے رعایت دیں۔','invoice.discount','amount',500],
 ['آج کتنی فروخت ہوئی ہے؟','report.sales'],
 ['کس کے پیسے باقی ہیں؟','report.dues'],
 ['اس ماہ میرا بہترین گاہک کون ہے؟','report.best']
 ];
 for(const [text,type,field,value] of cases){const p=await pipeline({text,language:'ur',demo:false});assert.equal(p.method,'rules');assert.equal(p.actions[0].type,type);if(field)assert.deepEqual(p.actions[0][field],value);}
 const p=await pipeline({text:'علی کو پانچ سو روپے رعایت دیں اور آج کی فروخت بتائیں۔',language:'ur',demo:false});assert.equal(p.actions.length,2);
 const q=await pipeline({text:'علی کو 5,000 روپے کا کرسی کا بل بھیجیں۔',language:'ur',demo:false});assert.equal(q.actions[0].items[0].price,5000);
});
test('usable low-confidence ASR becomes reviewable, empty speech still fails, unknown text survives failure',async()=>{
 const {reviewRecognition}=await import('../../src/ai.js');
 const r=reviewRecognition({text:'آج کتنی فروخت ہوئی ہے؟',confidence:0.21});
 assert.equal(r.needsReview,true);
 const p=await pipeline({path:'nonexistent-synthetic.wav',language:'ur',demo:false,recognizer:async()=>r});assert.equal(p.actions[0].type,'report.sales');assert.equal(p.needsReview,true);
 assert.throws(()=>reviewRecognition({text:' ',confidence:0.99}),/UNCLEAR_AUDIO/);
 await assert.rejects(()=>pipeline({text:'unsupported command',language:'ur',demo:true}),x=>x.transcription.transcript==='unsupported command');
});
