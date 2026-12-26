import test from 'node:test';import assert from 'node:assert/strict';import {setup,login,headers,command} from '../helpers.js';
test('OTP, confirmation, all 9 actions, customer and duplicate confirmation',async()=>{let i=await setup();try{
 const {http}=i;let t=await login(http,'03009990001');assert.equal((await http.get('/api/dashboard')).status,401);
 let r=await http.post('/api/auth/refresh').send({refresh:t.refresh});assert.equal(r.status,200);assert.equal((await http.post('/api/auth/refresh').send({refresh:t.refresh})).status,401);
 assert.equal((await command(i,t,'Add customer Ahmed phone 03001234567')).status,'done');
 let p=await command(i,t,'Send invoice 12000 to Ahmed for sewing machine',false);assert.equal(p.status,'ready');assert.equal((await http.get('/api/invoices').set(headers(t))).body.length,0);
 let decided=await http.post('/api/commands/'+p.id+'/decision').set(headers(t)).send({decision:'confirm'});assert.equal(decided.status,202);await i.bus.queue;await i.bus.queue;
 assert.equal((await http.post('/api/commands/'+p.id+'/decision').set(headers(t)).send({decision:'confirm'})).status,409);
 assert.equal((await http.get('/api/invoices').set(headers(t))).body[0].total,12000);
 for(const x of ['Ahmed paid 2000','Add 50 packets of tea at 400 each','Remind Ahmed','Give Ahmed 500 off his last bill','How much did I sell today?','Who still owes me money?','Who is my best customer this month?']){let c=await command(i,t,x);assert.equal(c.status,'done',JSON.stringify(c));}
 let inv=(await http.get('/api/invoices').set(headers(t))).body[0];assert.equal(inv.status,'partly paid');assert.equal(inv.total,11500);assert.equal(inv.paid,2000);
 let c=await login(http,'03001234567','customer');assert.equal((await http.get('/api/invoices').set(headers(c))).status,403);let customer=(await http.get('/api/customer').set(headers(c))).body[0];assert.equal(customer.invoices.length,1);assert.equal(customer.payments.length,1);assert.equal(customer.reminders.length,1);assert(customer.notifications.length>=4);
 let cancel=await command(i,t,'Send invoice 500 to Ahmed for pen',false);await http.post('/api/commands/'+cancel.id+'/decision').set(headers(t)).send({decision:'cancel'});assert.equal((await http.get('/api/invoices').set(headers(t))).body.length,1);
 let unknown=await command(i,t,'Send invoice 500 to Sana for pen');assert.equal(unknown.status,'clarification');assert.equal((await http.post('/api/commands/'+unknown.id+'/decision').set(headers(t)).send({decision:'confirm'})).status,409);
 let d=await http.get('/api/dashboard').set(headers(t));let d2=await http.get('/api/dashboard').set(headers(t));assert.equal(d2.body.cache,'hit');assert.equal(d.body.dues,9500);
 }finally{await i.close()}});
test('wrong OTP and hashed storage, tenant mismatch, mock validation',async()=>{let i=await setup();try{let o=await i.http.post('/api/auth/request').send({phone:'03008880001'});let row=await i.s.one('otps',null,{phone:'03008880001'});assert.notEqual(row.hash,o.body.demoCode);let wrong=o.body.demoCode==='111111'?'222222':'111111';assert.equal((await i.http.post('/api/auth/verify').send({phone:'03008880001',code:wrong})).status,400);let t=await i.http.post('/api/auth/verify').send({phone:'03008880001',code:o.body.demoCode});assert.equal(t.status,200);assert.equal((await i.http.post('/api/commands/mock').set(headers(t.body)).send({text:'hello',language:'en'})).status,400)}finally{await i.close()}});
test('new customers: recover mismatched names, preserve tenant boundaries, invoice and payment by phone',async()=>{let i=await setup();try{
 const {http}=i;let a=await login(http,'03009991101'),b=await login(http,'03009991102');
 await command(i,a,'Add customer Ahmed phone 03009991103');
 await command(i,a,'Add customer بلاال phone 03009991104');
 await command(i,b,'Add customer Bilal phone 03009991105');
 let c=await command(i,a,'Send invoice 5000 to Bilal for chair',false);
 assert.equal(c.status,'clarification');
 let options=c.choicesNeeded[0].options;
 assert.equal(options.length,2);
 let selected=options.find(x=>x.name==='بلاال');
 let other=(await http.get('/api/customers').set(headers(b))).body[0];
 assert.equal((await http.post('/api/commands/'+c.id+'/choose').set(headers(a)).send({index:0,customerId:other.id})).status,400);
 assert.equal((await http.post('/api/commands/'+c.id+'/choose').set(headers(a)).send({index:0,customerId:selected.id})).status,200);
 assert.equal((await http.post('/api/commands/'+c.id+'/decision').set(headers(a)).send({decision:'confirm'})).status,202);
 await i.bus.queue;await i.bus.queue;await i.bus.queue;
 let invoices=(await http.get('/api/invoices').set(headers(a))).body;
 assert.equal(invoices.length,1);assert.equal(invoices[0].customerId,selected.id);
 assert.equal((await command(i,a,'03009991104 paid 1000')).status,'done');
 let customer=await login(http,'03009991104','customer');
 let records=(await http.get('/api/customer').set(headers(customer))).body[0];
 assert.equal(records.invoices[0].paid,1000);assert.equal(records.payments.length,1);assert(records.notifications.length>=2);
 let ahmed=await login(http,'03009991103','customer');
 assert.equal((await http.get('/api/customer').set(headers(ahmed))).body[0].invoices.length,0);
 }finally{await i.close()}});
test('manual recovery: review, edit, commit, customer totals, invoice selection, notifications, tenant boundaries',async()=>{const i=await setup();try{
 const {http}=i,a=await login(http,'03009992201'),b=await login(http,'03009992202');
 const draft=async(actions)=>{let r=await http.post('/api/commands/manual').set(headers(a)).send({language:'ur',actions});assert.equal(r.status,201,JSON.stringify(r.body));return r.body};
 const commit=async c=>{const r=await http.post('/api/commands/'+c.id+'/decision').set(headers(a)).send({decision:'confirm',revision:c.revision});assert.equal(r.status,202,JSON.stringify(r.body));return r.body;};
 let c=await draft([{type:'customer.add',name:'علی',phone:'03009992203'}]);assert.equal((await http.get('/api/customers').set(headers(a))).body.length,0);await commit(c);
 let fail=await command(i,a,'unsupported gibberish',false);assert.equal(fail.status,'failed');assert.equal(fail.transcript,'unsupported gibberish');
 let r=await http.post('/api/commands/'+fail.id+'/revise').set(headers(a)).send({language:'ur',revision:fail.revision,actions:[{type:'invoice.create',customer:'03009992203',items:[{name:'کرسی',quantity:1,price:5000}]}]});assert.equal(r.status,200);assert.equal(r.body.status,'ready');
 assert.equal((await http.post('/api/commands/'+fail.id+'/decision').set(headers(b)).send({decision:'confirm'})).status,409);await commit(r.body);
 await commit(await draft([{type:'invoice.create',customer:'03009992203',items:[{name:'میز',quantity:1,price:3000}]}]));
 c=await draft([{type:'payment.record',customer:'03009992203',amount:1000}]);assert.equal(c.status,'clarification');assert.equal(c.invoiceChoicesNeeded[0].options.length,2);
 const invoices=(await http.get('/api/invoices').set(headers(a))).body;
 const first=invoices.find(x=>x.total===5000);
 assert.equal((await http.post('/api/commands/'+c.id+'/choose-invoice').set(headers(a)).send({index:0,number:first.number})).status,200);
 c=(await http.get('/api/commands').set(headers(a))).body.find(x=>x.id===c.id);assert.equal(c.status,'ready');await commit(c);
 await commit(await draft([{type:'invoice.discount',customer:'03009992203',amount:500,invoice:first.number}]));
 await commit(await draft([{type:'reminder.send',customer:'03009992203'}]));
 const customer=await login(http,'03009992203','customer');
 const record=(await http.get('/api/customer').set(headers(customer))).body[0];assert.deepEqual(record.totals,{billed:7500,paid:1000,discount:500,due:6500});assert.equal(record.invoices.length,2);assert.equal(record.payments.length,1);assert.equal(record.reminders.length,1);assert.equal(record.notifications.length,5);assert(record.notifications.some(n=>n.kind==='invoice.discounted'&&n.amount===500));
 // Reject excess payment atomically and preserve data.
 c=await draft([{type:'payment.record',customer:'03009992203',amount:99999,invoice:first.number}]);
 assert.equal((await http.post('/api/commands/'+c.id+'/decision').set(headers(a)).send({decision:'confirm',revision:c.revision})).status,400);
 assert.equal((await http.get('/api/customer').set(headers(customer))).body[0].totals.due,6500);
 assert.equal((await http.get('/api/invoices').set(headers(b))).body.length,0);
 }finally{await i.close()}});
test('manual commits and customer inbox persist even if Kafka/event bus is unavailable',async()=>{const i=await setup();try{
 const a=await login(i.http,'03009993301');
 i.bus.ready=false;
 const commit=async actions=>{const r=await i.http.post('/api/commands/manual').set(headers(a)).send({language:'ur',actions});assert.equal(r.status,201);const d=await i.http.post('/api/commands/'+r.body.id+'/decision').set(headers(a)).send({decision:'confirm',revision:r.body.revision});assert.equal(d.status,202);return r.body.id;};
 await commit([{type:'customer.add',name:'Zara',phone:'03009993302'}]);const id=await commit([{type:'invoice.create',customer:'03009993302',items:[{name:'Book',quantity:2,price:100}]}]);
 const owner=i.auth.decode(a.access).tenantId;assert.equal((await i.s.one('commands',owner,{id})).eventsPublished,false);
 const customer=await login(i.http,'03009993302','customer');const result=(await i.http.get('/api/customer').set(headers(customer))).body[0];assert.equal(result.totals.due,200);assert.equal(result.notifications.length,1);
 }finally{await i.close()}});
test('non-demo text and low-confidence speech use real parsing and confirmation with injected infrastructure',async()=>{
 const {Store}=await import('../../src/store.js');const {Bus}=await import('../../src/events.js');const {reviewRecognition}=await import('../../src/ai.js');
 const codes=new Map();const i=await setup({demo:false,secret:'test-secret-for-non-demo-path-1234567890',store:new Store({demo:true}),redis:{get:async()=>null,set:async()=>{},del:async()=>{}},eventBus:new Bus(true),otpDelivery:{send:async(phone,code)=>codes.set(phone,code)},recognizer:async()=>reviewRecognition({text:'علی کو پانچ ہزار روپے کا کرسی کا بل بھیجیں۔',confidence:0.25})});
 const sign=async(phone,role='owner')=>{assert.equal((await i.http.post('/api/auth/request').send({phone})).status,200);const r=await i.http.post('/api/auth/verify').send({phone,code:codes.get(phone),role});assert.equal(r.status,200);return r.body};
 try{
  const owner=await sign('03009995501');
  const r=await i.http.post('/api/commands/text').set(headers(owner)).send({language:'ur',text:'علی کو گاہک بنائیں، فون نمبر 03009995502۔'});assert.equal(r.status,202);await i.bus.queue;await i.bus.queue;
  assert.equal((await i.http.get('/api/customers').set(headers(owner))).body.length,0);
  let pending=(await i.http.get('/api/commands').set(headers(owner))).body.find(c=>c.id===r.body.id);assert.equal(pending.status,'ready');assert.equal(pending.method,'rules');
  assert.equal((await i.http.post('/api/commands/'+pending.id+'/decision').set(headers(owner)).send({decision:'confirm',revision:pending.revision})).status,202);
  const audio=await i.http.post('/api/commands/audio').set(headers(owner)).field('language','ur').attach('audio',Buffer.from('injected recognizer transport fixture'),{filename:'fixture.webm',contentType:'audio/webm'});assert.equal(audio.status,202);await i.bus.queue;await i.bus.queue;
  pending=(await i.http.get('/api/commands').set(headers(owner))).body.find(c=>c.id===audio.body.id);assert.equal(pending.status,'ready');assert.equal(pending.needsReview,true);assert.equal(pending.confidence,0.25);assert.equal(pending.actions[0].items[0].price,5000);
  assert.equal((await i.http.get('/api/invoices').set(headers(owner))).body.length,0);
  await i.http.post('/api/commands/'+pending.id+'/decision').set(headers(owner)).send({decision:'confirm',revision:pending.revision});
  const customer=await sign('03009995502','customer');const record=(await i.http.get('/api/customer').set(headers(customer))).body[0];assert.equal(record.totals.due,5000);assert.equal(record.notifications.length,1);
 }finally{await i.close();}
});
test('five-language non-demo voice HTTP workflow (injected transcripts): confirmation, ledger and customer inbox',async()=>{
 const {Store}=await import('../../src/store.js');const {Bus}=await import('../../src/events.js');const {reviewRecognition}=await import('../../src/ai.js');
 const codes=new Map(),spoken={
  pa:'علی نوں گاہک بناؤ تے اوہدا فون نمبر اے 03009996602',
  ps:'علی ته د کرسي 5000 روپۍ بل ولېږه',
  sd:'علی هڪ هزار روپيا ادا ڪيا',
  skr:'علی دے بل وچ 500 روپے رعایت ݙیو',
  ur:'علی کو بقایا رقم کی یاد دہانی بھیجیں'
 };
 const i=await setup({demo:false,secret:'test-secret-for-regional-voice-1234567890',store:new Store({demo:true}),redis:{get:async()=>null,set:async()=>{},del:async()=>{}},eventBus:new Bus(true),otpDelivery:{send:async(phone,code)=>codes.set(phone,code)},recognizer:async(_path,language)=>reviewRecognition({text:spoken[language],confidence:0.6})});
 const sign=async(phone,role='owner')=>{assert.equal((await i.http.post('/api/auth/request').send({phone})).status,200);const r=await i.http.post('/api/auth/verify').send({phone,code:codes.get(phone),role});assert.equal(r.status,200);return r.body};
 try{
  const owner=await sign('03009996601');
  const types=['customer.add','invoice.create','payment.record','invoice.discount','reminder.send'];
  for(const [index,language] of ['pa','ps','sd','skr','ur'].entries()){
   const audio=await i.http.post('/api/commands/audio').set(headers(owner)).field('language',language).attach('audio',Buffer.from('INJECTED TRANSCRIPT FIXTURE - NOT REAL AUDIO'),{filename:'fixture.webm',contentType:'audio/webm'});
   assert.equal(audio.status,202);await i.bus.queue;await i.bus.queue;
   const pending=(await i.http.get('/api/commands').set(headers(owner))).body.find(c=>c.id===audio.body.id);
   assert.equal(pending.status,'ready',JSON.stringify(pending));assert.equal(pending.method,'rules');assert.equal(pending.actions[0].type,types[index]);
   if(index===0)assert.equal((await i.http.get('/api/customers').set(headers(owner))).body.length,0);
   if(index===1)assert.equal((await i.http.get('/api/invoices').set(headers(owner))).body.length,0);
   const confirmed=await i.http.post('/api/commands/'+pending.id+'/decision').set(headers(owner)).send({decision:'confirm',revision:pending.revision});assert.equal(confirmed.status,202,JSON.stringify(confirmed.body));
  }
  const customer=await sign('03009996602','customer');
  const record=(await i.http.get('/api/customer').set(headers(customer))).body[0];
  assert.deepEqual(record.totals,{billed:4500,paid:1000,discount:500,due:3500});
  assert.equal(record.notifications.length,4);assert.equal(record.reminders.length,1);
 }finally{await i.close();}
});
