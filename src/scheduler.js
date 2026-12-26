/** Minute job: delivers scheduled reminders and raises due/overdue notices exactly once each. */
import {datePK, addDays} from './time.js';
import {due} from './domain.js';
import {log} from './events.js';
export class Scheduler {
  constructor({store, commands, business}) { this.s = store; this.commands = commands; this.business = business; }
  start(ms = 60000) { this.timer = setInterval(() => this.tick().catch(() => log('warn', 'scheduler_failed')), ms); this.timer.unref(); }
  stop() { clearInterval(this.timer); }
  async #once(t, doc) { if (await this.s.one('notifications', t, {eventId: doc.eventId})) return false; try { await this.s.insert('notifications', t, {createdAt: new Date().toISOString(), ...doc}); return true; } catch (e) { if (e.code === 11000) return false; throw e; } }
  async tick(now = new Date()) {
    const at = now.toISOString(), today = datePK(now); let sent = 0;
    for (const r of await this.s.system('reminders', {status: 'scheduled', dueAt: {$lte: at}}, {limit: 100})) {
      const t = r.tenantId, amount = (await this.s.list('invoices', t, {customerId: r.customerId})).reduce((n, i) => n + due(i), 0);
      // Claim first, so two running instances cannot deliver the same reminder twice.
      if (!await this.s.update('reminders', t, {id: r.id, status: 'scheduled'}, {status: amount ? 'delivered' : 'skipped', amount, deliveredAt: at, createdAt: at}) || !amount) continue;
      if (await this.#once(t, {eventId: 'reminder:' + r.id, audience: 'customer', customerId: r.customerId, kind: 'reminder.sent', amount})) { sent++; await this.commands.notifyCustomer(t, r.customerId, {kind: 'reminder.sent', eventId: 'reminder:' + r.id}); }
    }
    for (const i of await this.s.system('invoices', {dueDate: {$lte: addDays(today, 1)}, status: {$in: ['unpaid', 'partly paid']}}, {limit: 500})) {
      const t = i.tenantId, late = i.dueDate < today, kind = late ? 'invoice.overdue' : 'invoice.due', base = {kind, number: i.number, amount: due(i), name: i.customerName};
      if (late && await this.#once(t, {...base, eventId: 'overdue-owner:' + i.id, audience: 'owner'})) this.commands.io.to('owner:' + t).emit('notification', {kind});
      const settings = (await this.s.one('businesses', null, {id: t}))?.settings || {}; if (settings.autoReminders === false) continue;
      if (await this.#once(t, {...base, eventId: kind + ':' + i.id, audience: 'customer', customerId: i.customerId})) { sent++; await this.commands.notifyCustomer(t, i.customerId, {kind, eventId: kind + ':' + i.id}); }
    }
    return sent;
  }
}
