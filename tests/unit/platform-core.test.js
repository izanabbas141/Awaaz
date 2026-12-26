import test from 'node:test';
import assert from 'node:assert/strict';
import {Bus, topics} from '../../src/events.js';
import {Limiter} from '../../src/limiter.js';
import {datePK, range, instantPK} from '../../src/time.js';
import {ConsoleOTP, otpDelivery} from '../../src/sms.js';
test('Karachi business day and period boundaries', () => {
  assert.equal(datePK('2026-12-25T18:59:59Z'), '2026-12-25'); assert.equal(datePK('2026-12-25T19:00:00Z'), '2026-12-26'); assert.equal(instantPK('2026-12-26', '09:00'), '2026-12-26T04:00:00.000Z'); const now = new Date('2027-03-31T06:00:00Z'), pick = p => { const r = range(p, undefined, undefined, now); return [r.from, r.to, r.prevFrom, r.prevTo]; };
  assert.deepEqual(pick('today'), ['2027-03-31', '2027-03-31', '2027-03-30', '2027-03-30']); assert.deepEqual(pick('month'), ['2027-03-01', '2027-03-31', '2027-02-01', '2027-02-28']); assert.deepEqual(pick('lastMonth'), ['2027-02-01', '2027-02-28', '2027-01-01', '2027-01-31']); assert.throws(() => range('custom', '2027-02-01', '2027-01-01'), /RANGE_INVALID/);
});
test('failed consumer retries with backoff, then goes to the dead-letter topic once', async () => {
  const bus = new Bus(true), dead = []; let tries = 0; bus.subscribe('t', 'broken', async () => { tries++; throw Error('x'); }); bus.subscribe(topics.dead, 'dead', async e => { dead.push(e); }); await bus.publish('t', 'tenant', {}, 'req-1'); await bus.queue; await bus.queue; assert.equal(tries, 3); assert.equal(dead.length, 1); assert.deepEqual([dead[0].tenantId, dead[0].requestId, dead[0].payload.failedTopic, dead[0].payload.group], ['tenant', 'req-1', 't', 'broken']); await assert.rejects(bus.publish('t', '', {}), /TENANT_REQUIRED/); await bus.close();
});
test('a consumer that recovers is not dead-lettered', async () => { const bus = new Bus(true), dead = []; let tries = 0; bus.subscribe('t', 'g', async () => { if (++tries < 3) throw Error('x'); }); bus.subscribe(topics.dead, 'dead', async e => { dead.push(e); }); await bus.publish('t', 'a', {}); await bus.queue; assert.equal(tries, 3); assert.equal(dead.length, 0); await bus.close(); });
test('rate limits hold with Redis, without Redis and when Redis fails', async () => {
  const m = new Map(), redis = {incr: async k => { m.set(k, (m.get(k) || 0) + 1); return m.get(k); }, expire: async () => {}}, broken = {incr: async () => { throw Error('down'); }, expire: async () => {}}; for (const cache of [redis, undefined, broken]) { const l = new Limiter(cache); await l.hit('a', 2, 60); await l.hit('a', 2, 60); await assert.rejects(l.hit('a', 2, 60), /RATE_LIMITED/); await l.hit('b', 2, 60); }
});
test('development OTP output masks the phone and is refused in production', () => {
  const lines = [], old = console.log, env = process.env.NODE_ENV, provider = process.env.OTP_PROVIDER; console.log = s => lines.push(s); try { void new ConsoleOTP().send('03001234567', '123456'); } finally { console.log = old; } assert.ok(!lines[0].includes('03001234567')); process.env.NODE_ENV = 'production'; delete process.env.OTP_PROVIDER; try { const d = otpDelivery(); return assert.rejects(async () => d.send('03001234567', '123456')); } catch (e) { assert.match(e.message, /OTP|SMS/); } finally { if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; if (provider !== undefined) process.env.OTP_PROVIDER = provider; }
});
