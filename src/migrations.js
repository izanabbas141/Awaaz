/** Additive, idempotent migrations. No V4 field is renamed, retyped or deleted. */
import {datePK} from './time.js';
import {nameKey} from './lang/fold.js';
import {randomUUID} from 'node:crypto';
export const migrations = [
  ['5.0.0-day-fields', async db => {
    for (const c of ['payments', 'reminders']) for await (const d of db.collection(c).find({day: {$exists: false}, createdAt: {$exists: true}})) await db.collection(c).updateOne({_id: d._id}, {$set: {day: datePK(d.createdAt)}});
  }],
  ['5.0.0-reminder-status', db => db.collection('reminders').updateMany({status: {$exists: false}}, {$set: {status: 'delivered', channel: 'in-app', source: 'manual'}})],
  ['5.0.0-stock-keys', async db => { for await (const d of db.collection('stock').find({key: {$exists: false}})) await db.collection('stock').updateOne({_id: d._id}, {$set: {key: nameKey(d.name)}}); }],
  ['5.0.0-notification-audience', db => db.collection('notifications').updateMany({audience: {$exists: false}}, {$set: {audience: 'customer'}})],
  // Discounts existed in V4 only inside completed commands; list them without inventing anything.
  ['5.0.0-discount-history', async db => {
    for await (const c of db.collection('commands').find({status: 'done', 'outputs.type': 'invoice.discount'})) for (const [i, o] of c.outputs.entries()) {
      if (o.type !== 'invoice.discount') continue; const source = c.id + ':' + i, inv = await db.collection('invoices').findOne({tenantId: c.tenantId, number: o.number}); if (!inv) continue;
      const at = c.completedAt || c.createdAt; await db.collection('discounts').updateOne({tenantId: c.tenantId, source}, {$setOnInsert: {id: randomUUID(), customerId: inv.customerId, customerName: inv.customerName, number: o.number, amount: o.amount, percent: null, day: datePK(at), createdAt: at}}, {upsert: true});
    }
  }],
  ['5.0.0-validators', async db => {
    const int = {bsonType: ['int', 'long', 'double'], multipleOf: 1}, money = {...int, minimum: 0};
    const rules = {
      invoices: {required: ['tenantId', 'number', 'customerId', 'total', 'paid'], properties: {tenantId: {bsonType: 'string'}, total: money, paid: money, discount: money}},
      payments: {required: ['tenantId', 'customerId', 'amount'], properties: {tenantId: {bsonType: 'string'}, amount: int}},
      customers: {required: ['tenantId', 'name', 'phone'], properties: {tenantId: {bsonType: 'string'}, phone: {bsonType: 'string', pattern: '^03[0-9]{9}$'}}},
      expenses: {required: ['tenantId', 'number', 'amount', 'category'], properties: {amount: money}}
    };
    const present = new Set((await db.listCollections({}, {nameOnly: true}).toArray()).map(c => c.name));
    // "moderate" leaves pre-existing documents that do not match untouched and writable.
    for (const [c, r] of Object.entries(rules)) { if (!present.has(c)) await db.createCollection(c); await db.command({collMod: c, validator: {$jsonSchema: {bsonType: 'object', ...r}}, validationLevel: 'moderate', validationAction: 'error'}); }
  }]
];
export async function pending(db) { const done = new Set((await db.collection('migrations').find().toArray()).map(m => m.id)); return migrations.filter(([id]) => !done.has(id)); }
export async function migrate(db, log = () => {}) {
  const todo = await pending(db); for (const [id, run] of todo) { await run(db); await db.collection('migrations').updateOne({id}, {$set: {id, at: new Date()}}, {upsert: true}); log(id); }
  return todo.map(([id]) => id);
}
