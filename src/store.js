/**
 * Tenant-scoped persistence. Every business-owned collection is guarded: a missing or
 * mismatched tenant fails closed. MongoDB is authoritative; the in-memory variant exists
 * for automated tests and `npm run demo` only and runs the same queries through mingo.
 */
import {MongoClient} from 'mongodb';
import {randomUUID} from 'node:crypto';

const scoped = new Set(['customers', 'invoices', 'payments', 'stock', 'reminders', 'commands', 'notifications', 'events', 'processed',
  'suppliers', 'purchases', 'supplierPayments', 'expenses', 'discounts', 'inventoryMovements', 'auditLogs', 'shares', 'counters']);
const UNIQUE = [
  ['customers', {tenantId: 1, phone: 1}], ['invoices', {tenantId: 1, number: 1}], ['stock', {tenantId: 1, name: 1}],
  ['processed', {tenantId: 1, eventId: 1, group: 1}], ['sessions', {id: 1}], ['otps', {phone: 1}], ['commands', {tenantId: 1, id: 1}],
  ['events', {tenantId: 1, eventId: 1}], ['notifications', {tenantId: 1, eventId: 1}],
  ['suppliers', {tenantId: 1, key: 1}], ['purchases', {tenantId: 1, number: 1}], ['expenses', {tenantId: 1, number: 1}], ['counters', {tenantId: 1, name: 1}], ['shares', {hash: 1}],
  ['businesses', {phone: 1, seq: 1}], ['phoneLogins', {phone: 1}]
];
const INDEXES = [
  ['invoices', {tenantId: 1, createdAt: -1}], ['invoices', {tenantId: 1, customerId: 1}], ['invoices', {tenantId: 1, day: 1}], ['customers', {phone: 1}],
  ['notifications', {tenantId: 1, customerId: 1, createdAt: -1}], ['payments', {tenantId: 1, customerId: 1}], ['payments', {tenantId: 1, day: 1}],
  ['reminders', {tenantId: 1, customerId: 1}], ['reminders', {status: 1, dueAt: 1}], ['commands', {tenantId: 1, createdAt: -1}], ['commands', {eventsPublished: 1}],
  ['stock', {tenantId: 1, key: 1}], ['expenses', {tenantId: 1, day: 1}], ['purchases', {tenantId: 1, supplierId: 1}], ['inventoryMovements', {tenantId: 1, productId: 1, createdAt: -1}],
  ['auditLogs', {tenantId: 1, createdAt: -1}], ['discounts', {tenantId: 1, createdAt: -1}], ['businesses', {ownerPhone: 1}], ['sessions', {family: 1}]
];
const clone = x => structuredClone(x);

export class Store {
  constructor({demo = true, mongoUrl = process.env.MONGO_URL, database = process.env.MONGO_DB || 'awaaz'} = {}) {
    this.demo = demo; this.mongoUrl = mongoUrl; this.database = database; this.data = {}; this.txQueue = Promise.resolve();
  }
  async connect() {
    if (this.demo) { this.mingo ??= await import('mingo'); return; }
    if (this.db) return;
    if (!this.mongoUrl) throw Error('MONGO_URL_REQUIRED');
    this.client = new MongoClient(this.mongoUrl, {serverSelectionTimeoutMS: 5000, maxPoolSize: 10, appName: 'awaaz-v5'});
    try {
      await this.client.connect();
      const hello = await this.client.db('admin').command({hello: 1});
      if (!hello.setName && hello.msg !== 'isdbgrid') throw Error('MONGO_REPLICA_SET_REQUIRED: use a replica set for transactional command execution');
      this.db = this.client.db(this.database);
      await this.indexes();
    } catch (e) { await this.client.close(); this.db = null; throw e; }
  }
  async indexes() {
    // V4 allowed one business per phone. V5 keeps that row valid and allows extra ones by sequence.
    const old = await this.db.collection('businesses').indexes().catch(() => []);
    if (old.some(i => i.name === 'phone_1' && i.unique)) await this.db.collection('businesses').dropIndex('phone_1');
    for (const [c, keys] of UNIQUE) await this.db.collection(c).createIndex(keys, {unique: true});
    for (const [c, keys] of INDEXES) await this.db.collection(c).createIndex(keys);
    await this.db.collection('commands').createIndex({tenantId: 1, clientKey: 1}, {unique: true, partialFilterExpression: {clientKey: {$type: 'string'}}});
    await this.db.collection('otps').createIndex({expiresAt: 1}, {expireAfterSeconds: 0});
    await this.db.collection('sessions').createIndex({expiresAt: 1}, {expireAfterSeconds: 0});
  }
  async healthy() { if (this.demo) return true; try { return Boolean((await this.client.db('admin').command({hello: 1}, {timeoutMS: 2500})).isWritablePrimary); } catch { return false; } }
  guard(c, tenantId, q = {}) {
    if (!scoped.has(c)) return q;
    if (!tenantId) throw Error('TENANT_REQUIRED');
    if ('tenantId' in q && q.tenantId !== tenantId) throw Error('TENANT_MISMATCH');
    return {...q, tenantId};
  }
  #cursor(c, q, {sort, skip, limit, fields} = {}, session) {
    const projection = {_id: 0, ...fields};
    let cur = this.demo ? new this.mingo.Query(q).find(this.data[c] || [], projection) : this.db.collection(c).find(q, {session, projection});
    if (sort) cur = cur.sort(sort); if (skip) cur = cur.skip(skip); if (limit) cur = cur.limit(limit);
    return cur;
  }
  /** Fifth argument may carry {sort, skip, limit, fields}. */
  async list(c, t, q = {}, session, options) {
    const cur = this.#cursor(c, this.guard(c, t, q), options, session);
    return this.demo ? clone(cur.all()) : cur.toArray();
  }
  async count(c, t, q = {}) { q = this.guard(c, t, q); return this.demo ? new this.mingo.Query(q).find(this.data[c] || []).all().length : this.db.collection(c).countDocuments(q); }
  async one(c, t, q = {}, session) { return (await this.list(c, t, q, session, {limit: 1}))[0] || null; }
  async aggregate(c, t, pipeline, session) {
    const match = {$match: this.guard(c, t, {})}, stages = scoped.has(c) ? [match, ...pipeline] : pipeline;
    return this.demo ? clone(new this.mingo.Aggregator(stages, {collectionResolver: n => this.data[n] || []}).run(this.data[c] || [])) : this.db.collection(c).aggregate(stages, {session}).toArray();
  }
  async insert(c, t, doc, session) {
    doc = {id: randomUUID(), ...this.guard(c, t, doc)};
    if (this.demo) (this.data[c] ??= []).push(clone(doc)); else await this.db.collection(c).insertOne({...doc}, {session});
    return doc;
  }
  /** Conditional update: returns false when the guard no longer matches (optimistic concurrency). */
  async update(c, t, q, patch, session, inc) {
    q = this.guard(c, t, q); if ('tenantId' in patch) throw Error('TENANT_IMMUTABLE');
    if (this.demo) {
      const d = new this.mingo.Query(q).find(this.data[c] || []).all()[0]; if (!d) return false;
      const row = this.data[c].find(x => x.id === d.id && (x.id !== undefined || x.phone === d.phone)); Object.assign(row, clone(patch));
      for (const [k, n] of Object.entries(inc || {})) row[k] = (row[k] || 0) + n; return true;
    }
    return (await this.db.collection(c).updateOne(q, {...(Object.keys(patch).length ? {$set: patch} : {}), ...(inc ? {$inc: inc} : {})}, {session})).matchedCount > 0;
  }
  async updateMany(c, t, q, patch) {
    q = this.guard(c, t, q);
    if (this.demo) { const m = new this.mingo.Query(q); for (const d of this.data[c] || []) if (m.test(d)) Object.assign(d, clone(patch)); return; }
    await this.db.collection(c).updateMany(q, {$set: patch});
  }
  async remove(c, t, q) {
    q = this.guard(c, t, q);
    if (this.demo) { const m = new this.mingo.Query(q); this.data[c] = (this.data[c] || []).filter(x => !m.test(x)); } else await this.db.collection(c).deleteMany(q);
  }
  /** Gap-tolerant, collision-free document sequence per business. */
  async next(t, name, session) {
    if (this.demo) { const row = (this.data.counters ??= []).find(x => x.tenantId === t && x.name === name); if (row) return ++row.value; this.data.counters.push({id: randomUUID(), tenantId: t, name, value: 1}); return 1; }
    const r = await this.db.collection('counters').findOneAndUpdate({tenantId: t, name}, {$inc: {value: 1}, $setOnInsert: {id: randomUUID()}}, {upsert: true, returnDocument: 'after', session});
    return r.value;
  }
  // Cross-tenant lookup allowed only because the predicate is the caller's own verified mobile number.
  async memberships(verifiedPhone) {
    if (!/^03\d{9}$/.test(verifiedPhone)) throw Error('AUTH_REQUIRED');
    return this.demo ? clone((this.data.customers || []).filter(x => x.phone === verifiedPhone)) : this.db.collection('customers').find({phone: verifiedPhone}, {projection: {_id: 0}}).toArray();
  }
  async ownedBusinesses(verifiedPhone) {
    if (!/^03\d{9}$/.test(verifiedPhone)) throw Error('AUTH_REQUIRED');
    return (await this.list('businesses', null, {phone: verifiedPhone})).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  }
  /** System jobs (outbox, scheduler). Never reachable from a request parameter. */
  async system(c, q, options) { const cur = this.#cursor(c, q, options); return this.demo ? clone(cur.all()) : cur.toArray(); }
  async transaction(fn) {
    if (this.demo) {
      const previous = this.txQueue; let release; this.txQueue = new Promise(r => { release = r; }); await previous;
      const old = clone(this.data); try { return await fn(undefined); } catch (e) { this.data = old; throw e; } finally { release(); }
    }
    const session = this.client.startSession();
    try { return await session.withTransaction(() => fn(session), {readConcern: {level: 'snapshot'}, writeConcern: {w: 'majority'}}); } finally { await session.endSession(); }
  }
  async close() { await this.client?.close(); }
}
