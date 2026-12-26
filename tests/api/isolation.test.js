import assert from 'node:assert/strict';import {setup,login,headers,command} from '../helpers.js';
const i=await setup();try{
const a=await login(i.http,'03009991001'),b=await login(i.http,'03009991002');
await command(i,a,'Add customer Ahmed phone 03001234567');let c=await command(i,a,'Send invoice 1000 to Ahmed for book',false);
assert.equal((await i.http.get('/api/customers').set(headers(b))).body.length,0);console.log('PASS 1 foreign customers invisible');
assert.equal((await i.http.post('/api/commands/'+c.id+'/decision').set(headers(b)).send({decision:'confirm'})).status,409);console.log('PASS 2 foreign confirm denied');
await i.http.post('/api/commands/'+c.id+'/decision').set(headers(a)).send({decision:'confirm'});await i.bus.queue;await i.bus.queue;
assert.equal((await i.http.get('/api/invoices').set(headers(b)).set('X-Tenant-ID',i.auth.decode(a.access).tenantId)).body.length,0);console.log('PASS 3 spoofed tenant header ignored');
await assert.rejects(()=>i.s.list('invoices',null),/TENANT_REQUIRED/);console.log('PASS 4 missing tenant fails closed');
await assert.rejects(()=>i.s.list('invoices',i.auth.decode(a.access).tenantId,{tenantId:i.auth.decode(b.access).tenantId}),/TENANT_MISMATCH/);console.log('PASS 5 mismatched query denied');
const customer=await login(i.http,'03001234567','customer');assert.equal((await i.http.get('/api/dashboard').set(headers(customer))).status,403);console.log('PASS 6 customer cannot access owner API');
}finally{await i.close()}
