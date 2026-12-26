/** Phone OTP login, short-lived access tokens and rotating refresh tokens with reuse detection. */
import jwt from 'jsonwebtoken';
import {randomInt, randomUUID, createHmac, timingSafeEqual} from 'node:crypto';
import {phone as phoneSchema} from './catalogue.js';
import {ConsoleOTP} from './sms.js';
export {phoneSchema};
const WEEK = 7 * 86400000, GRACE = 20000;

export class Auth {
  constructor(store, {demo, secret, delivery = new ConsoleOTP()}) { this.s = store; this.demo = demo; this.secret = secret; this.delivery = delivery; this.preview = new Map(); }
  hash(x) { return createHmac('sha256', this.secret).update(x).digest('hex'); }
  async request(phone) {
    const prev = await this.s.one('otps', null, {phone});
    if (prev && Date.now() - new Date(prev.createdAt).getTime() < 30000) throw Error('OTP_COOLDOWN');
    const code = String(randomInt(100000, 1000000)); await this.s.remove('otps', null, {phone});
    await this.s.insert('otps', null, {phone, hash: this.hash(phone + code), attempts: 0, createdAt: new Date(), expiresAt: new Date(Date.now() + 300000)});
    try { await this.delivery.send(phone, code); } catch (e) { await this.s.remove('otps', null, {phone}); throw e; }
    if (this.demo) this.preview.set(phone, code);
  }
  async verify(phone, code, role, createOwner = false) {
    const row = await this.s.one('otps', null, {phone});
    if (!row || new Date(row.expiresAt) < Date.now() || row.attempts >= 5) throw Error('OTP_EXPIRED');
    if (!await this.s.update('otps', null, {phone, attempts: row.attempts}, {attempts: row.attempts + 1})) throw Error('OTP_RETRY');
    if (!timingSafeEqual(Buffer.from(row.hash), Buffer.from(this.hash(phone + code)))) throw Error('OTP_INVALID');
    let [business] = await this.s.ownedBusinesses(phone); const memberships = await this.s.memberships(phone);
    // A registered customer who picked "owner" by mistake must not silently get an empty business.
    if (role === 'owner' && !business && memberships.length && !createOwner) throw Error('OWNER_CONFIRM_REQUIRED');
    if (!await this.s.update('otps', null, {phone, attempts: row.attempts + 1}, {attempts: 6})) throw Error('OTP_RETRY');
    await this.s.remove('otps', null, {phone}); this.preview.delete(phone);
    if (role === 'customer' || (!business && memberships.length && role !== 'owner')) { if (!memberships.length) throw Error('CUSTOMER_NOT_FOUND');
      // The shop can now show that this number really belongs to a customer who logged in.
      if (!await this.s.one('phoneLogins', null, {phone})) try { await this.s.insert('phoneLogins', null, {phone, language: null, at: new Date().toISOString()}); } catch (e) { if (e.code !== 11000) throw e; }
      return this.issue({sub: phone, role: 'customer'}); }
    business ??= await this.s.insert('businesses', null, {phone, name: '', language: 'ur', createdAt: new Date().toISOString()});
    return this.issue({sub: business.id, tenantId: business.id, role: 'owner'});
  }
  async issue(identity, family = randomUUID()) {
    const id = randomUUID(), options = {issuer: 'awaaz', algorithm: 'HS256'};
    const access = jwt.sign({...identity, kind: 'access', sid: family}, this.secret, {...options, expiresIn: '15m'});
    const refresh = jwt.sign({...identity, kind: 'refresh', sid: id}, this.secret, {...options, expiresIn: '7d'});
    await this.s.insert('sessions', null, {id, family, hash: this.hash(refresh), createdAt: new Date(), expiresAt: new Date(Date.now() + WEEK), revoked: false});
    return {access, refresh, role: identity.role};
  }
  decode(token, kind = 'access') {
    const v = jwt.verify(token || '', this.secret, {issuer: 'awaaz', algorithms: ['HS256']});
    if (v.kind !== kind || !['owner', 'customer'].includes(v.role) || (v.role === 'owner' && !v.tenantId)) throw Error('AUTH_REQUIRED'); return v;
  }
  async refresh(token) {
    let v; try { v = this.decode(token, 'refresh'); } catch { throw Error('AUTH_REQUIRED'); }
    const session = await this.s.one('sessions', null, {id: v.sid, hash: this.hash(token)});
    if (!session || new Date(session.expiresAt) < Date.now()) throw Error('AUTH_REQUIRED');
    const family = session.family || session.id;
    if (session.revoked) {
      // Two tabs refreshing together is normal; later reuse of a rotated token means it leaked.
      if (!(session.rotatedAt && Date.now() - new Date(session.rotatedAt) < GRACE)) await this.s.updateMany('sessions', null, {family}, {revoked: true, rotatedAt: null});
      throw Error('AUTH_REQUIRED');
    }
    if (!await this.s.update('sessions', null, {id: v.sid, revoked: false}, {revoked: true, rotatedAt: new Date()})) throw Error('AUTH_REQUIRED');
    return this.issue({sub: v.sub, role: v.role, ...(v.tenantId ? {tenantId: v.tenantId} : {})}, family);
  }
  async logout(token) { try { const v = this.decode(token, 'refresh'), row = await this.s.one('sessions', null, {id: v.sid}); if (row) await this.s.updateMany('sessions', null, {family: row.family || row.id}, {revoked: true, rotatedAt: null}); } catch {} }
}
