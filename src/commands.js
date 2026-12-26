/**
 * Command lifecycle: received -> transcribing/understanding -> ready | clarification -> done.
 * Nothing financial is written before the owner confirms; the command document doubles as
 * a transactional outbox, so a Kafka outage can delay events but cannot lose them.
 */
import {unlink} from 'node:fs/promises';
import {z} from 'zod';
import {actionsSchema, isReport} from './catalogue.js';
import {pipeline} from './ai.js';
import {topics, topicFor, log} from './events.js';
import {safeCode, isKnown} from './errors.js';

export const TTL = 15 * 60000;
const EDITABLE = ['ready', 'clarification', 'failed', 'expired'];
export const readyState = r => r.choicesNeeded.length || r.invoiceChoicesNeeded.length ? 'clarification' : 'ready';
const revisionGuard = c => c.revision === undefined ? {} : {revision: c.revision};

export class Commands {
  constructor({store, business, bus, demo, recognizer, io}) {
    Object.assign(this, {s: store, business, bus, demo, recognizer, io}); this.flushing = new Set();
    const audit = async e => { if (!await this.s.one('events', e.tenantId, {eventId: e.id})) await this.s.insert('events', e.tenantId, {eventId: e.id, topic: e.topic, requestId: e.requestId, at: e.at}); };
    for (const topic of Object.values(topics)) bus.subscribe(topic, 'audit-v1', audit);
    bus.subscribe(topics.voice, 'pipeline-v1', e => this.handle(e));
    bus.subscribe(topics.interpreted, 'status-v1', async e => { const c = await this.s.one('commands', e.tenantId, {id: e.payload.commandId}); if (c) this.push(e.tenantId, c); });
    bus.subscribe(topics.confirmed, 'executor-v1', async e => {
      // Recovers commands that an older release confirmed but did not execute.
      const c = await this.s.one('commands', e.tenantId, {id: e.payload.commandId, status: 'confirmed'}); if (!c) return;
      try { await this.complete(e.tenantId, c.id, undefined, e.requestId, true); } catch (x) { if (isKnown(x) && x.message !== 'ALREADY_DECIDED') await this.s.update('commands', e.tenantId, {id: c.id, status: 'confirmed'}, {status: 'failed', error: safeCode(x)}); else if (x.message !== 'ALREADY_DECIDED') throw x; }
    });
    bus.subscribe(topics.domain, 'notification-v1', async e => {
      const t = e.tenantId, d = e.payload; await business.invalidate(t);
      if (await this.s.one('processed', t, {group: 'notification-v1', eventId: e.id})) return;
      // The inbox row was already written in the business transaction; this only re-announces it.
      if (d.customerId) await this.notifyCustomer(t, d.customerId, {kind: d.kind, eventId: d.id});
      await this.s.insert('processed', t, {group: 'notification-v1', eventId: e.id});
    });
  }
  push(t, c) { this.io.to('owner:' + t).emit('command', {id: c.id, status: c.status, ...(c.stage ? {stage: c.stage} : {})}); }
  async notifyCustomer(t, customerId, payload) { const c = await this.s.one('customers', t, {id: customerId}); if (c) this.io.to('phone:' + c.phone).emit('notification', payload); }

  /** Publish committed events; safe to repeat because every event ID is stable. */
  async flush(t, id) {
    if (!this.bus.ready || this.flushing.has(id)) return; this.flushing.add(id);
    try {
      const c = await this.s.one('commands', t, {id, status: 'done'}); if (!c || c.eventsPublished !== false) return; const rid = c.requestId || id;
      await this.bus.publish(topics.confirmed, t, {commandId: id}, rid, id + ':confirmed');
      for (const d of c.domainEvents || []) { await this.bus.publish(topics.domain, t, d, rid, d.id); const extra = topicFor(d.kind); if (extra) await this.bus.publish(extra, t, d, rid, d.id + ':' + extra); }
      await this.s.update('commands', t, {id, status: 'done'}, {eventsPublished: true});
    } catch { log('warn', 'outbox_pending', {commandId: id}); } finally { this.flushing.delete(id); }
  }
  async flushAll() { if (this.bus.ready) for (const c of await this.s.system('commands', {status: 'done', eventsPublished: false}, {limit: 50})) await this.flush(c.tenantId, c.id); }

  async complete(t, id, revision, requestId, recover = false) {
    let committed;
    await this.s.transaction(async session => {
      const fresh = await this.s.one('commands', t, {id}, session);
      if (!fresh || (recover ? fresh.status !== 'confirmed' : fresh.status !== 'ready')) throw Error('ALREADY_DECIDED');
      if (!recover && fresh.expiresAt < Date.now()) throw Error('COMMAND_EXPIRED');
      if (revision !== undefined && revision !== (fresh.revision || 0)) throw Error('STALE_REVISION');
      if (!await this.s.update('commands', t, {id, status: fresh.status, ...revisionGuard(fresh)}, {status: 'confirmed'}, session)) throw Error('ALREADY_DECIDED');
      actionsSchema.parse(fresh.actions);
      const {outputs, events} = await this.business.execute(t, fresh, session);
      const patch = {status: 'done', outputs, domainEvents: events, eventsPublished: false, requestId: requestId || fresh.requestId || id, completedAt: new Date().toISOString(), error: null};
      await this.s.update('commands', t, {id, status: 'confirmed'}, patch, session); committed = {...fresh, ...patch};
    });
    await this.business.invalidate(t); this.push(t, committed);
    for (const d of committed.domainEvents) if (d.customerId) await this.notifyCustomer(t, d.customerId, {kind: d.kind, eventId: d.id});
    if (this.demo) await this.flush(t, id); else void this.flush(t, id);
    return committed;
  }

  async handle(e) {
    const t = e.tenantId, c = await this.s.one('commands', t, {id: e.payload.commandId}); if (!c || c.status !== 'received') return;
    const stage = async (name, extra = {}) => { await this.s.update('commands', t, {id: c.id, status: 'understanding'}, {stage: name, ...extra}); this.push(t, {id: c.id, status: 'understanding', stage: name}); };
    if (!await this.s.update('commands', t, {id: c.id, status: 'received'}, {status: 'understanding', processingStartedAt: new Date().toISOString()})) return;
    let patch;
    try {
      let result;
      try { result = await pipeline({path: e.payload.path, text: e.payload.text, language: c.language, onStage: stage, allowModel: !this.demo, ...(this.recognizer ? {recognizer: this.recognizer} : {})}); }
      catch (x) {
        // The sentence was understood except for a price that the product list already knows.
        const left = x.partial ? await this.business.fillPrices(t, x.partial, x.missing) : null;
        if (!left || left.length || !actionsSchema.safeParse(x.partial).success) throw x;
        const {partial, missing, ...meta} = x.transcription; result = {...meta, actions: partial, assumed: ['savedPrice'], needsReview: true, method: 'rules'};
      }
      await stage('validating');
      const resolved = await this.business.resolve(t, result.actions); patch = {...result, ...resolved, status: readyState(resolved), expiresAt: Date.now() + TTL, error: null, partial: null, missing: null};
    } catch (x) { patch = {...x.transcription, status: 'failed', error: safeCode(x)}; }
    await this.s.update('commands', t, {id: c.id, status: 'understanding'}, {...patch, stage: null});
    log('info', 'ai_pipeline', {requestId: e.requestId, commandId: c.id, language: c.language, method: patch.method || 'failed', status: patch.status, ...patch.timings, ...(patch.asrModel ? {asrModel: patch.asrModel} : {}), ...(patch.asrRoute ? {asrRoute: patch.asrRoute} : {})});
    if (this.bus.ready) try { await this.bus.publish(topics.interpreted, t, {commandId: c.id}, e.requestId, c.id + ':interpreted'); } catch {}
    // Read-only questions need no confirmation because they change nothing.
    if (patch.status === 'ready' && patch.actions.every(isReport)) { try { await this.complete(t, c.id, undefined, e.requestId); return; } catch (x) { log('warn', 'report_failed', {commandId: c.id, code: safeCode(x)}); } }
    this.push(t, {id: c.id, status: patch.status});
  }

  async #existing(t, clientKey) { return clientKey ? this.s.one('commands', t, {clientKey}) : null; }
  async submit(t, requestId, {path, text, language, clientKey}) {
    const same = await this.#existing(t, clientKey); if (same) { if (path) await unlink(path).catch(() => {}); return same; }
    const c = await this.s.insert('commands', t, {language, source: path ? 'voice' : 'text', status: 'received', transcript: text || '', createdAt: new Date().toISOString(), expiresAt: Date.now() + TTL, revision: 0, ...(clientKey ? {clientKey} : {})});
    const payload = {commandId: c.id, ...(path ? {path} : {text})}, event = {tenantId: t, payload, requestId};
    if (this.bus.ready) try {
      await this.bus.publish(topics.voice, t, payload, requestId);
      // If no consumer claims the event in time, this instance processes it; the status guard prevents double work.
      if (!this.demo) setTimeout(() => this.handle(event).catch(() => {}), 4000).unref(); return c;
    } catch {}
    setImmediate(() => this.handle(event).catch(async () => { if (path) await unlink(path).catch(() => {}); await this.s.update('commands', t, {id: c.id, status: 'understanding'}, {status: 'failed', error: 'PROCESSING_FAILED'}).catch(() => {}); this.push(t, {id: c.id, status: 'failed'}); }));
    return c;
  }
  async #manualPatch(t, input, previous) {
    const resolved = await this.business.resolve(t, input.actions);
    return {...resolved, language: input.language, transcript: input.transcript ?? previous?.transcript ?? '', method: 'manual', needsReview: false, assumed: [], partial: null, missing: null, status: readyState(resolved), error: null, expiresAt: Date.now() + TTL, revision: (previous?.revision ?? -1) + 1};
  }
  async manual(t, input) {
    const same = await this.#existing(t, input.clientKey); if (same) return same;
    const c = await this.s.insert('commands', t, {...await this.#manualPatch(t, input), source: 'form', createdAt: new Date().toISOString(), ...(input.clientKey ? {clientKey: input.clientKey} : {})}); this.push(t, c); return c;
  }
  async revise(t, id, input) {
    const c = await this.s.one('commands', t, {id}); if (!c || !EDITABLE.includes(c.status)) throw Error('ALREADY_DECIDED');
    if (input.revision !== undefined && input.revision !== (c.revision || 0)) throw Error('STALE_REVISION');
    const patch = await this.#manualPatch(t, input, c); if (!await this.s.update('commands', t, {id, status: c.status, ...revisionGuard(c)}, patch)) throw Error('STALE_REVISION');
    this.push(t, {id, status: patch.status}); return {...c, ...patch};
  }
  async choose(t, id, pick) {
    const c = await this.s.one('commands', t, {id, status: 'clarification'}); if (!c || c.expiresAt < Date.now()) throw Error('COMMAND_EXPIRED');
    let actions = c.actions, choices = c.choices;
    if (pick.customerId) { if (!c.choicesNeeded.find(x => x.index === pick.index)?.options.some(x => x.id === pick.customerId)) throw Error('INVALID_CHOICE'); choices = {...choices, [pick.index]: pick.customerId}; }
    else { if (!c.invoiceChoicesNeeded?.find(x => x.index === pick.index)?.options.some(x => x.number === pick.number)) throw Error('INVALID_CHOICE'); actions = actions.map((a, i) => i === pick.index ? {...a, invoice: pick.number} : a); }
    const resolved = await this.business.resolve(t, actions, choices), patch = {...resolved, status: readyState(resolved), revision: (c.revision || 0) + 1};
    if (!await this.s.update('commands', t, {id, status: 'clarification', ...revisionGuard(c)}, patch)) throw Error('STALE_REVISION');
    return {...c, ...patch};
  }
  async decide(t, id, {decision, revision}, requestId) {
    const c = await this.s.one('commands', t, {id}); if (!c || !['ready', 'clarification'].includes(c.status) || c.expiresAt < Date.now()) throw Error('COMMAND_EXPIRED');
    if (revision !== undefined && revision !== (c.revision || 0)) throw Error('STALE_REVISION');
    if (decision === 'cancel') { if (!await this.s.update('commands', t, {id, status: c.status, ...revisionGuard(c)}, {status: 'cancelled'})) throw Error('ALREADY_DECIDED'); return {ok: true}; }
    if (c.status !== 'ready') throw Error('CLARIFICATION_REQUIRED');
    try { const r = await this.complete(t, id, revision ?? (c.revision || 0), requestId); return {ok: true, status: r.status, outputs: r.outputs}; }
    catch (x) {
      const code = safeCode(x); if (['ALREADY_DECIDED', 'STALE_REVISION', 'COMMAND_EXPIRED'].includes(code)) throw x;
      // The transaction rolled back completely. Keep the command editable with the reason.
      await this.s.update('commands', t, {id, status: 'ready', ...revisionGuard(c)}, {status: 'failed', error: code, ...(x.detail ? {errorDetail: x.detail} : {})}); this.push(t, {id, status: 'failed'}); throw x;
    }
  }
}
export const isZod = e => e instanceof z.ZodError;
