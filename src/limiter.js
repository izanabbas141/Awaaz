/** Fixed-window counters in Redis, with an in-process fallback so limits never disappear. */
export class Limiter {
  constructor(cache) { this.cache = cache; this.local = new Map(); }
  async hit(key, limit, seconds) {
    const k = 'awaaz:v5:rl:' + key; let n;
    try { if (this.cache?.incr && this.cache.expire) { n = await this.cache.incr(k); if (n === 1) await this.cache.expire(k, seconds); } } catch { n = undefined; }
    if (n === undefined) { const now = Date.now(); let row = this.local.get(k); if (!row || row.until < now) this.local.set(k, row = {n: 0, until: now + seconds * 1000}); n = ++row.n; if (this.local.size > 5000) for (const [q, v] of this.local) if (v.until < now) this.local.delete(q); }
    if (n > limit) throw Error('RATE_LIMITED');
  }
}
