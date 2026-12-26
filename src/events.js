/** Kafka transport: idempotent producer, consumer groups, backoff retries, dead-letter topic, reconnection. */
import {Kafka, Partitioners, logLevel} from 'kafkajs';
import {randomUUID} from 'node:crypto';
export const topics = {
  voice: 'voice.command.received', interpreted: 'command.interpreted', confirmed: 'command.confirmed', domain: 'business.domain', dead: 'business.dead-letter',
  customer: 'customer.created', invoice: 'invoice.created', payment: 'payment.recorded', discount: 'discount.applied', inventory: 'inventory.updated', reminder: 'reminder.created', notify: 'notification.requested'
};
/** Domain event kind -> dedicated integration topic (in addition to business.domain). */
export const topicFor = kind => ({'customer.added': topics.customer, 'invoice.created': topics.invoice, 'payment.recorded': topics.payment, 'invoice.discounted': topics.discount, 'stock.updated': topics.inventory, 'stock.low': topics.notify, 'reminder.sent': topics.reminder})[kind];
export const log = (level, event, fields = {}) => console.log(JSON.stringify({time: new Date().toISOString(), level, event, ...fields}));
const wait = ms => new Promise(r => setTimeout(r, ms));

export class Bus {
  constructor(demo, {backoff = 200, reconnectMs = 30000} = {}) { this.demo = demo; this.handlers = []; this.ready = demo; this.consumers = []; this.queue = Promise.resolve(); this.backoff = demo ? Math.min(backoff, 5) : backoff; this.reconnectMs = reconnectMs; this.closed = false; }
  async connect() {
    if (this.demo) return;
    try {
      const kafka = this.kafka = new Kafka({clientId: 'awaaz', brokers: (process.env.KAFKA_BROKERS || '127.0.0.1:29092').split(','), connectionTimeout: 3000, retry: {retries: 2}, logLevel: logLevel.NOTHING});
      const admin = kafka.admin(); await admin.connect();
      const existing = await admin.listTopics(), missing = Object.values(topics).filter(t => !existing.includes(t));
      if (missing.length) await admin.createTopics({topics: missing.map(topic => ({topic, numPartitions: 3, replicationFactor: 1}))});
      await admin.disconnect();
      this.producer = kafka.producer({idempotent: true, maxInFlightRequests: 1, createPartitioner: Partitioners.DefaultPartitioner});
      this.producer.on(this.producer.events.DISCONNECT, () => { if (!this.closed) { this.ready = false; log('warn', 'kafka_disconnected'); this.#retry(); } });
      await this.producer.connect(); this.ready = true; log('info', 'kafka_connected');
    } catch { log('warn', 'kafka_unavailable'); this.ready = false; this.#retry(); }
  }
  #retry() {
    if (this.demo || this.closed || this.timer) return;
    this.timer = setTimeout(async () => { this.timer = null; if (this.closed || this.ready) return; await this.#drop(); await this.connect(); if (this.ready) await this.start(); }, this.reconnectMs); this.timer.unref();
  }
  async #drop() { const old = this.consumers; this.consumers = []; await Promise.allSettled([...old.map(c => c.disconnect()), this.producer?.disconnect()]); }
  subscribe(topic, group, fn) { this.handlers.push({topic, group, fn}); }
  async start() {
    if (this.demo || !this.ready) return;
    try {
      for (const group of new Set(this.handlers.map(x => x.group))) {
        const c = this.kafka.consumer({groupId: group, retry: {retries: 8}}); this.consumers.push(c); await c.connect();
        for (const topic of new Set(this.handlers.filter(h => h.group === group).map(h => h.topic))) await c.subscribe({topic, fromBeginning: true});
        await c.run({eachMessage: async ({topic, message, heartbeat}) => {
          let event; try { event = JSON.parse(message.value.toString()); if (!event.tenantId || message.key?.toString() !== event.tenantId) throw Error(); } catch { log('error', 'invalid_event', {topic}); return; }
          const beat = setInterval(() => { void heartbeat().catch(() => {}); }, 4000); beat.unref();
          try { for (const h of this.handlers.filter(h => h.group === group && h.topic === topic)) await this.deliver(h, event); } finally { clearInterval(beat); }
        }});
      }
    } catch { this.ready = false; log('warn', 'kafka_consumer_unavailable'); this.#retry(); }
  }
  /** Three attempts with exponential backoff and jitter, then the dead-letter topic. */
  async deliver(handler, event) {
    for (let n = 0; n < 3; n++) {
      try { await handler.fn(event); return; } catch { log('warn', 'consumer_retry', {requestId: event.requestId, eventId: event.id, group: handler.group, attempt: n + 1}); if (n < 2) await wait(this.backoff * 2 ** n * (1 + Math.random() / 4)); }
    }
    if (event.topic !== topics.dead) await this.publish(topics.dead, event.tenantId, {failedEventId: event.id, failedTopic: event.topic, group: handler.group}, event.requestId);
  }
  async publish(topic, tenantId, payload, requestId, id = randomUUID()) {
    if (!tenantId) throw Error('TENANT_REQUIRED'); if (!this.ready) throw Error('KAFKA_UNAVAILABLE');
    const event = {id, topic, tenantId, requestId, at: new Date().toISOString(), payload};
    if (this.demo) this.queue = this.queue.then(async () => { for (const h of this.handlers.filter(x => x.topic === topic)) await this.deliver(h, event); }).catch(() => log('error', 'demo_bus_error'));
    else try { await this.producer.send({topic, messages: [{key: tenantId, value: JSON.stringify(event), headers: {correlationId: String(requestId || id)}}]}); } catch { this.ready = false; this.#retry(); throw Error('KAFKA_UNAVAILABLE'); }
    return event;
  }
  async close() { this.closed = true; clearTimeout(this.timer); await this.#drop(); }
}
